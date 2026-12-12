import NextAuth from "next-auth";
import { authConfig } from "./auth.config";
import { getDemoResponse } from "@/lib/demo-data";
import { NextRequest, NextResponse } from "next/server";
import type { Session } from "next-auth";
import { isLang, LANG_COOKIE, LANG_HEADER, LANG_MAX_AGE, requestLanguage } from '@/lib/language';
import { CREATOR_REFERRAL_COOKIE, CREATOR_REFERRAL_MAX_AGE, creatorReferralCode } from "@/lib/creator-referral-code";

// Keep this JWT-only boundary on Edge. Next16's proxy.ts always runs on Node,
// where instrumentation also prepares the AI runtime before serving a page.
// middleware.ts retains Edge support and avoids that unrelated startup work.
// Do not import @/auth here: the existing authConfig preserves the cookie gates
// without pulling Prisma or provider preparation into navigation.
import { localizedToolRoute } from '@/lib/tool-routes';

const { auth } = NextAuth(authConfig);

const protectedRoutes = [
  "/dashboard", "/generate", "/admin", "/profile", "/ab-test",
  "/team", "/optimize", "/audit", "/achievements", "/thumbnail-preview", "/revenue",
];

type AuthRequest = NextRequest & { auth: Session | null };

export default auth(function middleware(req: AuthRequest) {
  const path = req.nextUrl.pathname;
  const cookie = req.cookies.get(LANG_COOKIE)?.value;
  const requested = path.startsWith('/api/') ? null : req.nextUrl.searchParams.get('lang');
  const lang = localizedToolRoute(path)?.lang ?? (isLang(requested) ? requested : requestLanguage(req.headers, cookie));
  const forwarded = new Headers(req.headers);
  forwarded.set(LANG_HEADER, lang);
  const localize = (response: NextResponse) => {
    if (cookie !== lang && !path.startsWith('/api/')) {
      response.cookies.set(LANG_COOKIE, lang, {
        path: '/', maxAge: LANG_MAX_AGE, sameSite: 'lax', secure: req.nextUrl.protocol === 'https:',
      });
      response.headers.set('Cache-Control', 'private, no-store');
    }
    return response;
  };
  const next = () => localize(NextResponse.next({ request: { headers: forwarded } }));

  const ref = path === '/extension' || path === '/signup'
    ? creatorReferralCode(req.nextUrl.searchParams.get('ref')) : undefined;
  if (ref) {
    const response = next();
    response.cookies.set(CREATOR_REFERRAL_COOKIE, ref, {
      maxAge: CREATOR_REFERRAL_MAX_AGE, path: '/', httpOnly: true, sameSite: 'lax',
      secure: req.nextUrl.protocol === 'https:',
    });
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }

  // Demo mode: cookie ytv_demo=1 returns fake data for video recording
  if (path.startsWith('/api/') && req.cookies.get('ytv_demo')?.value === '1') {
    const demo = getDemoResponse(req);
    if (demo) return demo;
  }

  const isProtected = protectedRoutes.some((r) => path.startsWith(r));
  if (!isProtected) return next();

  if (!req.auth?.user) {
    const login = new URL("/login", req.nextUrl);
    if (path === '/dashboard' && req.nextUrl.searchParams.get('invite') === '1') login.searchParams.set('invite', '1');
    return localize(NextResponse.redirect(login));
  }

  const requiresVerification =
    (req.auth.user as { requiresVerification?: boolean }).requiresVerification ?? false;
  if (requiresVerification && !path.startsWith('/admin')) {
    return localize(NextResponse.redirect(new URL("/verify-email", req.nextUrl)));
  }

  // Admin signed in via Google: session is valid but gated behind TOTP until
  // /verify-totp confirms the code (see auth.ts jwt callback).
  const requiresTotp =
    (req.auth.user as { requiresTotp?: boolean }).requiresTotp ?? false;
  if (requiresTotp && path !== "/verify-totp") {
    return localize(NextResponse.redirect(new URL("/verify-totp", req.nextUrl)));
  }

  return next();
} as Parameters<typeof auth>[0]);

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

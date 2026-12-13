import { firstTouchLanding } from '@/lib/first-touch';
import NextAuth from "next-auth";
import type { NextAuthConfig } from "next-auth";
import { getToken } from "next-auth/jwt";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { authConfig } from "./auth.config";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { getServerLang } from "@/lib/server-lang";
import { ADMIN_EMAIL } from "@/lib/admin-email";
import { consumeAdminTotp } from "@/lib/admin-totp-consumption";
import { rateLimitDb } from "@/lib/rate-limit-db";
import { expectedTotpAccountMatches } from "@/lib/totp-account";
import { AFFILIATES_DORMANT } from "@/lib/features";
import { CREATOR_REFERRAL_COOKIE, creatorReferralCode } from "@/lib/creator-referral-code";
import { verifyGoogleCreatorAccount } from "@/lib/creator-referrals";
import { fixtureAuthRedirect } from "./lib/migration/local-auth-redirect.cjs";

const nativeAuthOptions: NextAuthConfig = {
  ...authConfig,
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID?.trim(),
      clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim(),
    }),
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        totp: { label: "2FA code", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        const email = String(credentials.email).toLowerCase().trim();

        const user = await prisma.user.findUnique({
          where: { email },
        });

        if (!user || !user.password) return null;

        const passwordMatch = await bcrypt.compare(
          credentials.password as string,
          user.password
        );

        if (!passwordMatch) return null;

        // A6 (2026-07-05): the admin account needs a second factor on top of the password.
        // Secret lives in an env var, never in the DB — with a single admin that's simpler
        // and means a read-only DB leak alone can't hand over the second factor. No-op for
        // every other user, and for the admin when the variable is not configured.
        // Absence is configuration, never recovery authority.
        const totpSecret = process.env.ADMIN_TOTP_SECRET;
        if (ADMIN_EMAIL && email === ADMIN_EMAIL && totpSecret) {
          if (typeof user.id !== 'string' || !user.id) return null;
          const totp = typeof credentials.totp === 'string' ? credentials.totp.trim() : '';
          if (!/^\d{6}$/.test(totp)) return null;
          try {
            const allowed = await rateLimitDb(`admin-totp-factor:${user.id}`, 10, 15, true);
            if (allowed !== true || await consumeAdminTotp(user.id, totp, totpSecret) !== true) return null;
          } catch {
            return null;
          }
        }

        // Auto-verify legacy users created before email verification was added (pre-March 2026).
        if (!user.emailVerified) {
          const LEGACY_CUTOFF = new Date('2026-03-01T00:00:00Z');
          if (user.createdAt < LEGACY_CUTOFF) {
            await prisma.user.update({
              where: { id: user.id },
              data: { emailVerified: new Date() },
            });
            return { id: user.id, email: user.email, name: user.name, emailVerified: new Date() };
          }
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          emailVerified: user.emailVerified,
        };
      },
    }),
  ],
  callbacks: {
    // Auth.js derives localhost from NextURL even when AUTH_URL uses 127.0.0.1.
    // Fix the JSON callback URL at its source, only inside the guarded fixture.
    ...(process.env.YTV_MIGRATION_WEB_TEST === '1'
      && (globalThis as typeof globalThis & { __ytvRuntimeGuard?: boolean }).__ytvRuntimeGuard === true
      ? { redirect: fixtureAuthRedirect }
      : {}),
    async signIn({ user, account, profile }) {
      // Google OAuth: create or link user in DB
      if (account?.provider === 'google' && user.email) {
        if (profile?.email_verified !== true) return false;
        const normalizedEmail = user.email.toLowerCase().trim();
        user.email = normalizedEmail;
        const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
        if (existing) {
          // Link Google to existing account — mark as verified
          if (!existing.emailVerified) {
            await verifyGoogleCreatorAccount(prisma, existing.id);
          }
          user.id = existing.id;
        } else {
          // ytv_ref conserva la invitación. ytv_utm y ytv_aff son atribución de campaña.
          let referredBy: string | undefined;
          let referredByCode: string | undefined;
          let signupLandingPage: string | undefined;
          let utmSource: string | undefined;
          let utmMedium: string | undefined;
          let utmCampaign: string | undefined;
          try {
            const cookieStore = await cookies();
            referredBy = creatorReferralCode(cookieStore.get(CREATOR_REFERRAL_COOKIE)?.value);
            const affCookie = AFFILIATES_DORMANT ? undefined : cookieStore.get('ytv_aff');
            if (affCookie?.value) referredByCode = affCookie.value.trim().toLowerCase().slice(0, 40);
            const utmCookie = cookieStore.get('ytv_utm');
            if (utmCookie?.value) {
              let raw = utmCookie.value;
              try { raw = decodeURIComponent(raw); } catch {}
              try {
                const parsed = JSON.parse(raw);
                signupLandingPage = firstTouchLanding(parsed);
                if (typeof parsed.source === 'string') utmSource = parsed.source.slice(0, 100);
                if (typeof parsed.medium === 'string') utmMedium = parsed.medium.slice(0, 100);
                if (typeof parsed.campaign === 'string') utmCampaign = parsed.campaign.slice(0, 100);
              } catch {}
            }
          } catch {}
          const lang = await getServerLang();
          user.id = await prisma.$transaction(async tx => {
            await tx.user.createMany({
              data: {
                email: normalizedEmail,
                lang,
                name: user.name || null,
                referredBy,
                referredByCode,
                referredAt: referredByCode ? new Date() : undefined,
                utmSource,
                utmMedium,
                utmCampaign,
                signupLandingPage,
              },
              skipDuplicates: true,
            });
            const { id } = await tx.user.findUniqueOrThrow({ where: { email: normalizedEmail }, select: { id: true } });
            await verifyGoogleCreatorAccount(tx, id);
            return id;
          });
        }
      }
      return true;
    },
    async jwt({ token, user, trigger, account, session }) {
      if (user) {
        token.id = user.id;
        // Only Auth.js's native initial sign-in/sign-up event can mint this
        // discriminator. Public update data never backfills or rotates it.
        // It restricts a factor grant; it is not recovery/device authority.
        if (trigger === 'signIn' || trigger === 'signUp') {
          token.authSessionRef = crypto.randomUUID();
        }
        // Google users are always email-verified
        if (account?.provider === 'google') {
          token.requiresVerification = false;
        } else {
          const ev = (user as { emailVerified?: Date | null }).emailVerified;
          // Only explicitly null means "new unverified user" — undefined means legacy session
          token.requiresVerification = ev === null;
        }
        const normalizedEmail = user.email?.toLowerCase().trim();
        token.isAdmin = !!ADMIN_EMAIL && normalizedEmail === ADMIN_EMAIL;
        // A6 (restored 25/08 — Google is allowed again, but still gated behind TOTP):
        // the admin's Google sign-in creates a valid session immediately, but proxy.ts
        // blocks every protected route until /verify-totp confirms the 6-digit code.
        // Credentials logins already checked TOTP inline in authorize(), so they never
        // need this second gate.
        token.requiresTotp =
          account?.provider === 'google' && token.isAdmin && !!process.env.ADMIN_TOTP_SECRET;
      }
      // On session update(), re-check emailVerified from DB to unblock verified users
      if (trigger === 'update' && token.requiresVerification && token.id) {
        const fresh = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: { emailVerified: true },
        });
        if (fresh?.emailVerified) {
          token.requiresVerification = false;
        }
      }
      // Auth.js supplies the decoded cookie token and untrusted client update data.
      // A client boolean/receipt is never proof of the second factor. Verify the
      // credential inside the callback that issues this session's new JWT.
      if (trigger === 'update' && token.requiresTotp) {
        const input = session as { totpCode?: unknown } | undefined;
        const code = typeof input?.totpCode === 'string' ? input.totpCode.trim() : '';
        const secret = process.env.ADMIN_TOTP_SECRET;
        const email = token.email?.toLowerCase().trim();
        if (token.isAdmin === true && typeof token.id === 'string' && token.id
          && ADMIN_EMAIL && email === ADMIN_EMAIL && secret && /^\d{6}$/.test(code)
          && expectedTotpAccountMatches(session, { id: token.id, email: token.email, authSessionRef: token.authSessionRef })) {
          try {
            const allowed = await rateLimitDb(`admin-totp-factor:${token.id}`, 10, 15, true);
            if (allowed === true && await consumeAdminTotp(token.id, code, secret) === true) {
              token.requiresTotp = false;
            }
          } catch {
            // A limiter/verifier failure preserves the gate and the native session.
          }
        }
      }
      return token;
    },
    session({ session, token }) {
      if (token?.id) session.user.id = token.id as string;
      (session.user as { authSessionRef?: string }).authSessionRef =
        typeof token.authSessionRef === 'string' && token.authSessionRef ? token.authSessionRef : undefined;
      // Old JWTs don't have requiresVerification → default false (don't block legacy sessions)
      (session.user as { requiresVerification?: boolean }).requiresVerification =
        (token.requiresVerification as boolean | undefined) ?? false;
      (session.user as { isAdmin?: boolean }).isAdmin =
        (token.isAdmin as boolean | undefined) ?? false;
      (session.user as { requiresTotp?: boolean }).requiresTotp =
        (token.requiresTotp as boolean | undefined) ?? false;
      return session;
    },
  },
};
export const { handlers, auth, signIn, signOut } = NextAuth(nativeAuthOptions);

// Reuse the actual options after NextAuth has applied its native environment
// defaults. This is a read-only encrypted cookie check, with no session refresh,
// bearer fallback, minting or JSON-derived authentication/recovery authority.
export async function readNativeSessionCookie(request: Request) {
  if (nativeAuthOptions.adapter || nativeAuthOptions.session?.strategy === 'database')
    throw new Error('Native cookie check requires the configured JWT strategy');
  const secret = nativeAuthOptions.secret;
  if (!secret) throw new Error('Native cookie configuration unavailable');
  const url = new URL(process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? request.url);
  const secureCookie = nativeAuthOptions.useSecureCookies ?? url.protocol === 'https:';
  const cookieName = nativeAuthOptions.cookies?.sessionToken?.name
    ?? (secureCookie ? '__Secure-authjs.session-token' : 'authjs.session-token');
  const headers = new Headers({ cookie: request.headers.get('cookie') ?? '' });
  return getToken({ req: { headers }, secret, secureCookie, cookieName,
    decode: nativeAuthOptions.jwt?.decode, logger: { debug() {}, warn() {}, error() {} } });
}
export const readNativeSignoutCookie = readNativeSessionCookie;

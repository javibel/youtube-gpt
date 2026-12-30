import { isToolPath, localizedToolRoute } from '@/lib/tool-routes';
import { LANG_COOKIE, requestLanguage } from '@/lib/language';
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { rateLimitRequest } from '@/lib/rate-limit-db';
import { auth } from '@/auth';
import { isInternalAccount } from '@/lib/internal-accounts';
import { authorizeExtensionMe, readExtensionMe } from '@/lib/extension-me-native-authorization';
import { extensionInstallAttribution, funnelEnabled, pricingAttribution, readUpgradeEvent, recordUpgradeEvent } from '@/lib/monetization-funnel';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public pages that we track (no auth required)
const PUBLIC_PATHS = [
  '/', '/blog', '/gear', '/login', '/signup', '/pricing', '/extension',
  '/features/seo-score', '/features/keyword-research', '/features/competitor-analysis',
  '/features/ab-testing', '/features/trend-explorer', '/features/ai-generator',
  '/features/revenue-estimator', '/features/learning-hub',
];

// Paths we never track (sensitive / noisy)
const EXCLUDED_PATHS = ['/api/', '/stripe/', '/verify-email', '/reset-password'];

function isTrackable(path: string): boolean {
  if (path.length > 500 || /[<>"'`\s]/.test(path)) return false; // shown as-is in the dashboard
  if (EXCLUDED_PATHS.some(p => path.startsWith(p))) return false;
  if (isToolPath(path) || PUBLIC_PATHS.includes(path)) return true;
  if (path.startsWith('/blog/')) return true;
  if (path.startsWith('/features/')) return true;
  if (path.startsWith('/gear')) return true;
  // Track authenticated pages too (dashboard, generate, etc.)
  if (path.startsWith('/dashboard') || path.startsWith('/generate') ||
      path.startsWith('/seo-score') || path.startsWith('/trends') ||
      path.startsWith('/research') || path.startsWith('/coach') ||
      path.startsWith('/analytics') || path.startsWith('/profile') ||
      path.startsWith('/ab-test') || path.startsWith('/competitors') ||
      path.startsWith('/calendar') || path.startsWith('/retention') ||
      path.startsWith('/predictor') || path.startsWith('/best-time') ||
      path.startsWith('/optimize') || path.startsWith('/thumbnail-preview') ||
      path.startsWith('/revenue') || path.startsWith('/subscribers') ||
      path.startsWith('/audit') || path.startsWith('/team')) return true;
  return false;
}

// Trafico que no es de usuarios reales. Se marca al escribir en vez de intentar
// adivinarlo despues: el dashboard mezclaba las visitas de Javier, del servidor de
// desarrollo y de los smoke tests con las de gente de verdad, y no habia forma de
// separarlas a posteriori.
const BOT_UA = /bot|crawler|spider|crawling|headless|puppeteer|playwright|phantomjs|slurp|bingpreview|curl\/|wget|python-requests|axios\/|node-fetch/i;

// 20/12/2026: retirada. Identificaba navegadores 30 dias sin consentimiento, en contra
// de lo que dice /privacy. Se borra a quien aun la tenga; no volver a ponerla.
const RETIRED_VISITOR_COOKIE = 'ytv_sid';

function isInternalRequest(req: NextRequest, userAgent: string | undefined, email: string | null | undefined): boolean {
  // 1. Servidor de desarrollo: el dev server usa la MISMA base de datos que
  //    produccion, asi que navegar en localhost ensuciaba las analiticas reales.
  const host = (req.headers.get('host') || '').toLowerCase();
  if (!host || host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('[::1]')) return true;
  // Cualquier preview de Vercel tampoco es trafico real.
  if (host.endsWith('.vercel.app')) return true;

  // 2. Bots y navegadores automatizados (incluye nuestro propio smoke-browser).
  if (userAgent && BOT_UA.test(userAgent)) return true;

  // 3. Cuentas propias y de prueba.
  if (isInternalAccount(email)) return true;

  return false;
}

function toolAttribution(value: unknown) {
  if (!value || typeof value !== 'object') return;
  const fields: Record<string, string> = {};
  for (const key of ['source', 'medium', 'campaign', 'content']) {
    const field = (value as Record<string, unknown>)[key];
    if (typeof field === 'string' && field.trim()) fields[key] = field.slice(0, 100);
  }
  return Object.keys(fields).length ? fields : undefined;
}

export async function POST(req: NextRequest) {
  try {
    const { path, referrer, funnel, ...body } = await req.json();

    if (body.event !== undefined) {
      try {
        if (['title_trial_used', 'title_result_shown', 'title_signup_clicked'].includes(body.event)) {
          const landing = path === '/' && body.source === 'landing';
          const analyzer = body.source === 'title-analyzer' && typeof path === 'string'
            && (path === '/title-analyzer' || localizedToolRoute(path)?.slug === 'title-analyzer');
          if (funnelEnabled() && (landing || analyzer) && req.cookies.get('ytv_consent')?.value === 'accepted'
              && typeof body.viewId === 'string' && /^c[a-z0-9]{24}$/.test(body.viewId)
              && await rateLimitRequest(req, 'track-funnel', 60, 1, true)) {
            // Count each stage on the original view, preserving UTM and internal traffic flags.
            await prisma.$executeRaw`UPDATE page_views
              SET funnel_context = COALESCE(funnel_context, '{}'::jsonb) ||
                jsonb_build_object(${body.event}::text, COALESCE((funnel_context ->> ${body.event}::text)::int, 0) + 1)
              WHERE id = ${body.viewId} AND path = ${path}
                AND created_at >= (NOW() AT TIME ZONE 'UTC') - interval '1 hour'`;
          }
          return NextResponse.json({ ok: true });
        }
        if (body.event === 'onboarding_step') {
          const install = extensionInstallAttribution({ source: 'cws_install', ref: body.ref });
          if (funnelEnabled() && install && body.source === 'extension' && typeof body.completed === 'boolean'
              && ['welcome', 'video', 'seo', 'comparator'].includes(body.step)
              && await rateLimitRequest(req, 'track-funnel', 60, 1)) {
            // Atomically enrich the anonymous install, never inflate page views.
            const key = 'onboarding_' + body.step;
            const data = JSON.stringify({ event: body.event, step: body.step, completed: body.completed });
            await prisma.$executeRaw`UPDATE page_views
              SET funnel_context = funnel_context || jsonb_build_object(${key}::text, ${data}::jsonb)
              WHERE id = ${'funnel:cws_install:' + install.ref} AND path = '/extension'
                AND NOT (funnel_context ? ${key})`;
          }
          return NextResponse.json({ ok: true });
        }
        const event = funnelEnabled() ? readUpgradeEvent(body) : null;
        const bearer = req.headers.has('authorization');
        if (!event || bearer !== (event.source === 'extension')) return NextResponse.json({ ok: true });
        if (!await rateLimitRequest(req, 'track-funnel', 60, 1)) return NextResponse.json({ ok: true });
        const extension = bearer ? await authorizeExtensionMe(req) : null;
        const owner = bearer
          ? extension && await readExtensionMe(extension, crypto.randomUUID(), () => {})
            .then(({ userId, email }) => ({ id: userId, email }))
          : (await auth())?.user;
        if (owner?.id && owner.email && !isInternalRequest(req, req.headers.get('user-agent') || undefined, owner.email)) {
          await recordUpgradeEvent(owner.id, event);
        }
      } catch {
        // Tracking can fail independently of the action or navigation.
      }
      return NextResponse.json({ ok: true });
    }

    if (!path || typeof path !== 'string') {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    if (!isTrackable(path)) {
      return NextResponse.json({ ok: true });
    }

    // 2026-07-04 (audit A4): unauthenticated write with no limit — could be used to bloat
    // page_views and pollute the (already low-volume) attribution data. 60/min per IP is far
    // more than real navigation ever produces.
    const allowed = await rateLimitRequest(req, 'track', 60, 1);
    if (!allowed) {
      return NextResponse.json({ ok: true }); // don't leak rate-limit state to the client
    }

    const userAgent = req.headers.get('user-agent') || undefined;
    const country = req.headers.get('x-vercel-ip-country') || undefined;
    const lang = localizedToolRoute(path)?.lang ?? requestLanguage(req.headers, req.cookies.get(LANG_COOKIE)?.value);

    // 13/07: asociar la vista al usuario logueado (si lo hay) para poder
    // reconstruir journeys de retención. Nunca bloquea el tracking anónimo.
    const session = await auth().catch(() => null);
    const userId = session?.user?.id || undefined;

    // El email tiene que salir SI o SI para poder excluir las cuentas propias
    // (peticion de Javier 30/08: "filtrar mis visitas de cualquiera de mis
    // cuentas"). NextAuth normalmente lo trae en la sesion, pero no esta
    // garantizado por el callback, y si faltara las visitas de Javier volverian
    // a contarse como trafico real sin que nadie lo notara. Una consulta
    // indexada mas, y solo para usuarios logueados.
    let email = session?.user?.email ?? null;
    if (userId && !email) {
      email = await prisma.user
        .findUnique({ where: { id: userId }, select: { email: true } })
        .then(u => u?.email ?? null)
        .catch(() => null);
    }

    const internal = isInternalRequest(req, userAgent, email);

    // 29/08/2026: esto era fire-and-forget ("no bloquear la respuesta") y dejo de
    // funcionar. En serverless la instancia se congela en cuanto se devuelve la
    // respuesta, asi que una promesa sin await puede no llegar a ejecutarse nunca.
    // Sintoma: /api/track devolvia 200, el limitador (que SI hace await) escribia su
    // fila, y la visita no se guardaba. ~20h sin registrar una sola visita mientras
    // habia trafico real. Un INSERT tarda milisegundos: no hay nada que ahorrar aqui.
    let viewId: string | undefined;
    try {
      const install = funnelEnabled() && path === '/extension' ? extensionInstallAttribution(funnel) : undefined;
      const context = !funnelEnabled() ? undefined
        : isToolPath(path) ? toolAttribution(funnel)
        : path === '/pricing' ? pricingAttribution(funnel, referrer) : install;
      const view = await prisma.pageView.create({
        select: { id: true },
        data: {
          path,
          referrer: referrer || undefined,
          userAgent,
          country,
          userId,
          internal,
          ...(install ? { id: `funnel:cws_install:${install.ref}` } : {}),
          ...(context ? { funnelContext: { ...context, lang } } : {}),
        },
      });
      if (funnelEnabled() && (path === '/' || path === '/title-analyzer' || localizedToolRoute(path)?.slug === 'title-analyzer')) {
        viewId = view?.id;
      }
    } catch {
      // Una analitica nunca debe romper la navegacion del usuario.
    }

    const res = NextResponse.json({ ok: true, viewId });
    if (req.cookies.has(RETIRED_VISITOR_COOKIE)) res.cookies.delete(RETIRED_VISITOR_COOKIE);
    return res;
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

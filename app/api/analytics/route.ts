import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Analiticas del sitio para el dashboard interno.
//
// 30/08/2026: antes esto contaba TODO en bruto — bots, el servidor de desarrollo
// (que usa la misma BD), los smoke tests y la propia navegacion de Javier iban al
// mismo saco que los usuarios reales, y no habia ningun parametro para separarlos.
// Ahora el trafico propio viene marcado desde /api/track (columna `internal`) y se
// excluye por defecto, ademas de poder segmentar por anonimos/registrados y filtrar
// por ruta o pais. 20/12/2026: sin cookie de visitante no hay visitantes unicos;
// solo paginas vistas y cuentas registradas.

type Row = Record<string, unknown>;

export async function GET(req: NextRequest) {
  const token = req.headers.get('x-dashboard-token') || req.nextUrl.searchParams.get('token');
  if (!token || token !== process.env.DASHBOARD_TOKEN) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const sp = req.nextUrl.searchParams;
  const days = Math.min(365, Math.max(1, parseInt(sp.get('days') || '7', 10) || 7));
  const includeInternal = sp.get('includeInternal') === '1';
  const segment = sp.get('segment') || 'all';         // all | anon | users
  const pathFilter = (sp.get('path') || '').trim();
  const country = (sp.get('country') || '').trim();

  // Un dia concreto (YYYY-MM-DD) en vez de una ventana movil. Es lo que permite
  // analizar "el martes que hubo visitas" en lugar de mirar solo agregados.
  const dateParam = (sp.get('date') || '').trim();
  const singleDay = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : null;

  const since = singleDay
    ? new Date(`${singleDay}T00:00:00.000Z`)
    : new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const until = singleDay ? new Date(since.getTime() + 24 * 60 * 60 * 1000) : null;

  // WHERE compartido por todas las consultas. Parametrizado siempre: `path` y
  // `country` vienen del usuario del dashboard.
  const conds: string[] = ['created_at >= $1'];
  const params: unknown[] = [since];
  if (until) { params.push(until); conds.push(`created_at < $${params.length}`); }
  if (!includeInternal) conds.push('internal = false');
  if (segment === 'anon') conds.push('user_id IS NULL');
  if (segment === 'users') conds.push('user_id IS NOT NULL');
  if (pathFilter) { params.push(`%${pathFilter}%`); conds.push(`path ILIKE $${params.length}`); }
  if (country) { params.push(country.toUpperCase()); conds.push(`country = $${params.length}`); }
  const WHERE = conds.join(' AND ');

  const q = <T = Row>(sql: string) => prisma.$queryRawUnsafe<T[]>(sql, ...params);
  const n = (v: unknown) => Number(v ?? 0);

  const [totals, byPath, byDay, referrers, countries, internalCount] = await Promise.all([
    q(`SELECT COUNT(*)::bigint AS views,
              COUNT(DISTINCT user_id)::bigint AS users,
              COUNT(DISTINCT path)::bigint AS pages
         FROM page_views WHERE ${WHERE}`),

    q(`SELECT path, COUNT(*)::bigint AS views
         FROM page_views WHERE ${WHERE}
        GROUP BY path ORDER BY views DESC LIMIT 20`),

    q(`SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day,
              COUNT(*)::bigint AS views
         FROM page_views WHERE ${WHERE}
        GROUP BY 1 ORDER BY 1`),

    // Agrupado por HOSTNAME, no por URL completa: antes cada URL distinta del mismo
    // sitio contaba aparte y el top de referrers era inservible.
    q(`SELECT COALESCE(substring(referrer from '^https?://([A-Za-z0-9.:-]+)'), '(directo)') AS source,
              COUNT(*)::bigint AS views
         FROM page_views WHERE ${WHERE}
          AND (referrer IS NULL OR referrer NOT ILIKE '%ytubviral.com%')
        GROUP BY 1 ORDER BY views DESC LIMIT 12`),

    q(`SELECT country, COUNT(*)::bigint AS views FROM page_views
        WHERE ${WHERE} AND country IS NOT NULL
        GROUP BY country ORDER BY views DESC LIMIT 12`),

    // Cuanto se esta excluyendo, para que el numero no parezca que "falta".
    prisma.pageView.count({
      where: { createdAt: until ? { gte: since, lt: until } : { gte: since }, internal: true },
    }),
  ]);

  // Al analizar UN dia interesa el detalle: a que horas entro la gente y que hizo
  // cada usuario registrado. Con agregados de 7 dias eso era invisible.
  let byHour: { hour: number; views: number }[] = [];
  let sessions: Record<string, unknown>[] = [];
  let anonymousViews = 0;
  if (singleDay) {
    const [h, ss, anon] = await Promise.all([
      q(`SELECT EXTRACT(HOUR FROM created_at)::int AS hour,
                COUNT(*)::bigint AS views
           FROM page_views WHERE ${WHERE}
          GROUP BY 1 ORDER BY 1`),
      q(`SELECT pv.user_id,
                MIN(pv.created_at) AS started,
                MAX(pv.created_at) AS ended,
                COUNT(*)::bigint AS hits,
                MIN(pv.country) AS country,
                (ARRAY_AGG(pv.path ORDER BY pv.created_at))[1] AS entry,
                (ARRAY_AGG(pv.path ORDER BY pv.created_at DESC))[1] AS exitPath,
                MIN(u.email) AS email
           FROM page_views pv LEFT JOIN users u ON u.id = pv.user_id
          WHERE ${WHERE} AND pv.user_id IS NOT NULL
          GROUP BY pv.user_id ORDER BY started DESC LIMIT 60`),
      q(`SELECT COUNT(*)::bigint AS views FROM page_views WHERE ${WHERE} AND user_id IS NULL`),
    ]);
    // Relleno de las 24 horas para que la grafica no se deforme con huecos.
    const map = new Map(h.map(r => [Number(r.hour), r]));
    byHour = Array.from({ length: 24 }, (_, i) => {
      const r = map.get(i);
      return { hour: i, views: r ? n(r.views) : 0 };
    });
    anonymousViews = n((anon[0] || {}).views);
    sessions = ss.map(r => ({
      started: r.started,
      minutes: Math.round((new Date(r.ended as string).getTime() - new Date(r.started as string).getTime()) / 60000),
      pageviews: n(r.hits),
      entry: r.entry as string,
      exit: r.exitpath ?? r.exitPath,
      country: r.country as string | null,
      email: r.email as string | null,
    }));
  }

  const t = totals[0] || {};
  const views = n(t.views);

  return NextResponse.json({
    period: { days, since: since.toISOString(), date: singleDay, until: until?.toISOString() ?? null },
    byHour,
    sessions,
    anonymousViews,
    filters: { includeInternal, segment, path: pathFilter || null, country: country || null },
    totalViews: views,
    loggedInUsers: n(t.users),
    uniquePages: n(t.pages),
    avgPerDay: singleDay ? views : Math.round((views / days) * 10) / 10,
    internalExcluded: includeInternal ? 0 : internalCount,
    viewsByPath: byPath.map(r => ({ path: r.path as string, views: n(r.views) })),
    viewsByDay: byDay.map(r => ({ day: r.day as string, views: n(r.views) })),
    topReferrers: referrers.map(r => ({ source: r.source as string, views: n(r.views) })),
    topCountries: countries.map(r => ({ country: r.country as string, views: n(r.views) })),
  });
}

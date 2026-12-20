import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Quien esta navegando ahora mismo.
//
// 30/08/2026: no existia nada parecido — solo se podian ver totales agregados por
// dia, asi que era imposible saber si habia alguien en la web en este momento ni
// que estaba mirando. 20/12/2026: sin cookie de visitante, los registrados se agrupan
// por cuenta y de los anonimos solo se listan sus paginas vistas, sin saber cuantas
// personas son. Ventana de `minutes` minutos (5 por defecto).
//
// El trafico propio (dev, bots, cuentas internas) se excluye salvo que se pida:
// con este volumen, un smoke test disparandose haria parecer que hay gente.

type Row = {
  user_id: string | null;
  last_path: string;
  last_seen: Date;
  first_seen: Date;
  hits: bigint;
  country: string | null;
  email: string | null;
  name: string | null;
};

export async function GET(req: NextRequest) {
  const token = req.headers.get('x-dashboard-token') || req.nextUrl.searchParams.get('token');
  if (!token || token !== process.env.DASHBOARD_TOKEN) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const sp = req.nextUrl.searchParams;
  const minutes = Math.min(180, Math.max(1, parseInt(sp.get('minutes') || '5', 10) || 5));
  const includeInternal = sp.get('includeInternal') === '1';
  const since = new Date(Date.now() - minutes * 60 * 1000);

  // Registrados: una fila por cuenta, con su ultima pagina. Anonimos: una por vista.
  const rows = await prisma.$queryRawUnsafe<Row[]>(
    `SELECT v.user_id,
            (ARRAY_AGG(v.path ORDER BY v.created_at DESC))[1] AS last_path,
            (ARRAY_AGG(v.country ORDER BY v.created_at DESC))[1] AS country,
            MIN(v.created_at) AS first_seen,
            MAX(v.created_at) AS last_seen,
            COUNT(*)::bigint AS hits,
            MIN(usr.email) AS email, MIN(usr.name) AS name
       FROM page_views v
       LEFT JOIN users usr ON usr.id = v.user_id
      WHERE v.created_at >= $1
        ${includeInternal ? '' : 'AND v.internal = false'}
      GROUP BY v.user_id, CASE WHEN v.user_id IS NULL THEN v.id END
      ORDER BY last_seen DESC
      LIMIT 100`,
    since,
  );

  const now = Date.now();
  const activity = rows.map(r => ({
    path: r.last_path,
    country: r.country,
    // Anonimo salvo que haya iniciado sesion. No inventamos identidad.
    user: r.email ? { email: r.email, name: r.name } : null,
    pageviews: Number(r.hits),
    secondsAgo: Math.round((now - new Date(r.last_seen).getTime()) / 1000),
    sessionSeconds: Math.round((new Date(r.last_seen).getTime() - new Date(r.first_seen).getTime()) / 1000),
  }));

  return NextResponse.json({
    windowMinutes: minutes,
    loggedIn: rows.filter(r => r.user_id).length,
    anonymousViews: rows.filter(r => !r.user_id).length,
    activity,
  });
}

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { prepareLifecycleOriginal, dispatchLifecycleOriginal, type LifecycleSequence } from '@/lib/lifecycle-email-original';
import { SEQUENCES } from '@/lib/lifecycle-emails';
import { isInternalAccount } from '@/lib/internal-accounts';
import { legacyLang } from '@/lib/language';
import { hasPaidAccess } from '@/lib/plans';

export const maxDuration = 60;

// Cron diario de emails lifecycle (G4). DRY_RUN por defecto: loguea sin enviar.
// Activar envío real: LIFECYCLE_EMAILS_LIVE=true en env (decisión de Javier).
const LIVE = process.env.LIFECYCLE_EMAILS_LIVE === 'true';

function verifyCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get('authorization') === `Bearer ${secret}`;
}

type Lang = 'es' | 'en';
type Candidate = { userId: string; email: string; name: string; lang: Lang; sequence: LifecycleSequence; step: string; tpl: { subject: { es: string; en: string }; build: (n: string, l: Lang, u: string, e?: Record<string, string | number>) => string }; extra?: Record<string, string | number> };

const DAY = 86400_000;
// Each dispatch needs about ten database round trips. Stop starting new ones well
// before maxDuration; whoever is left is still a candidate tomorrow.
const DISPATCH_WINDOW_MS = 40_000;
// The Resend allowance (100/day) is shared with verification and trial emails.
const MAX_PER_RUN = 20;

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const now = Date.now();
  const since = (days: number) => new Date(now - days * DAY);

  // Universo elegible: email verificado, sin opt-out de marketing.
  const users = await prisma.user.findMany({
    where: { emailVerified: { not: null }, marketingOptOut: false },
    select: {
      id: true, email: true, name: true, lang: true, createdAt: true, updatedAt: true,
      subscription: { select: { status: true, stripeCustomerId: true, currentPeriodEnd: true } },
      _count: { select: { generations: true } },
    },
  });

  // Emails ya enviados (idempotencia) + tope 1/día/usuario.
  const logs = await prisma.emailLog.findMany({ select: { userId: true, sequence: true, step: true, sentAt: true } });
  const sentSteps = new Set(logs.map((l) => `${l.userId}:${l.sequence}:${l.step}`));
  const sentToday = new Set(logs.filter((l) => l.sentAt.getTime() > now - DAY).map((l) => l.userId));

  // Última generación por usuario (inactividad), en una sola consulta.
  const lastGen = new Map<string, number>();
  for (const g of await prisma.generation.groupBy({ by: ['userId'], _max: { createdAt: true } })) {
    if (g._max.createdAt) lastGen.set(g.userId, g._max.createdAt.getTime());
  }

  const candidates: Candidate[] = [];

  for (const u of users) {
    if (isInternalAccount(u.email)) continue; // cuentas internas/de prueba
    if (sentToday.has(u.id)) continue; // máx 1 email/día
    const lang = legacyLang(u.lang);
    const name = u.name?.split(' ')[0] || (lang === 'en' ? 'there' : 'crack');
    const ageDays = (now - u.createdAt.getTime()) / DAY;
    const isPaid = hasPaidAccess(u.subscription);
    const genCount = u._count.generations;
    const lastGenAt = lastGen.get(u.id) ?? 0;
    const inactiveDays = lastGenAt ? (now - lastGenAt) / DAY : ageDays;

    const has = (seq: string, step: string) => sentSteps.has(`${u.id}:${seq}:${step}`);
    const push = (sequence: LifecycleSequence, step: string, tpl: Candidate['tpl'], extra?: Record<string, string | number>) =>
      candidates.push({ userId: u.id, email: u.email, name, lang, sequence, step, tpl, extra });

    // ── A · Onboarding (skip-on-action) — solo cuentas recientes (≤21 días).
    //    Evita mandar "bienvenida" a cuentas antiguas en el arranque en frío;
    //    esas caen a reactivación. ───────────────────────────────────────────
    if (!isPaid && ageDays <= 21) {
      if (ageDays >= 0 && !has('onboarding', 'a1')) push('onboarding', 'a1', SEQUENCES.onboarding.a1);
      else if (ageDays >= 1 && genCount === 0 && !has('onboarding', 'a2')) push('onboarding', 'a2', SEQUENCES.onboarding.a2);
      else if (ageDays >= 3 && !has('onboarding', 'a3')) push('onboarding', 'a3', SEQUENCES.onboarding.a3);
      else if (ageDays >= 7 && !has('onboarding', 'a4')) push('onboarding', 'a4', SEQUENCES.onboarding.a4);
      else if (ageDays >= 14 && !has('onboarding', 'a5')) push('onboarding', 'a5', SEQUENCES.onboarding.a5);
    }

    // ── B · Reactivación — onboarding ya cubierto, inactividad real ───────────
    if (!isPaid && genCount > 0) {
      if (inactiveDays >= 30 && !has('react', 'b2')) push('react', 'b2', SEQUENCES.reactivation.b2);
      else if (inactiveDays >= 14 && !has('react', 'b1')) push('react', 'b1', SEQUENCES.reactivation.b1);
    }

    // ── C · Conversión — C1/C3 son por evento (se registran en EmailLog desde
    //    el endpoint de límite y los paywalls). C2 sí es por cron: power user.
    if (!isPaid && genCount >= 16 && ageDays >= 60 && !has('conv', 'c2')) {
      push('conv', 'c2', SEQUENCES.conversion.c2);
    }
  }

  // Solo el candidato de MAYOR prioridad por usuario (orden: conversion > react > onboarding ya implícito por push order inverso — re-priorizar):
  const byUser = new Map<string, Candidate>();
  const prio = (seq: string) => (seq === 'conv' ? 3 : seq === 'react' ? 2 : 1);
  for (const c of candidates) {
    const cur = byUser.get(c.userId);
    if (!cur || prio(c.sequence) > prio(cur.sequence)) byUser.set(c.userId, c);
  }
  // Las cuentas nuevas primero: su ventana de onboarding caduca, la reactivación espera.
  const turn = (seq: string) => (seq === 'onboarding' ? 0 : seq === 'conv' ? 1 : 2);
  const final = [...byUser.values()].sort((a, b) => turn(a.sequence) - turn(b.sequence));

  let sent = 0;
  let unconfirmed = 0;
  let attempted = 0;
  const outcomes: Record<string, number> = {};
  const preview: string[] = [];
  for (const c of final) {
    preview.push(`${c.sequence}/${c.step} → ${c.email} (${c.lang})`);
    if (LIVE && attempted < MAX_PER_RUN && Date.now() - now < DISPATCH_WINDOW_MS) {
      attempted++;
      const original = prepareLifecycleOriginal(c.userId, c.sequence, c.step, c.extra);
      const outcome = original ? await dispatchLifecycleOriginal(original) : 'not-issued';
      outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
      if (outcome === 'provider-accepted') sent++;
      if (outcome === 'unconfirmed') unconfirmed++;
    }
  }

  // Counts only, never addresses. An all-failed run must be visible in the logs.
  const signingKey = (process.env.EMAIL_TOKEN_SECRET || process.env.NEXTAUTH_SECRET || '').trim().length >= 32 ? 'ok' : 'too-short';
  const summary = `[lifecycle] signingKey=${signingKey} candidates=${final.length} attempted=${attempted} outcomes=${JSON.stringify(outcomes)}`;
  if (LIVE && attempted > 0 && sent === 0) console.error(summary);
  else console.log(summary);

  return NextResponse.json({
    mode: LIVE ? 'LIVE' : 'DRY_RUN',
    eligibleUsers: users.length,
    candidates: final.length,
    sent: LIVE ? sent : 0,
    unconfirmed,
    attempted,
    outcomes,
    preview,
  });
}

import type Stripe from 'stripe';
import { prisma } from '@/lib/prisma';
import { stripe } from '@/lib/stripe';
import { sendDomainEmailOriginal } from '@/lib/send-email';

// Consumer-law notices (RDL 1/2007): art. 98.7 contract confirmation on a
// durable medium and art. 97.1.p notice at least 15 days before a renewal.
const DAY = 86_400_000;

type Row = {
  userId: string; plan: string; stripeCustomerId: string | null; stripeSubscriptionId: string | null;
  user: { email: string; lang: string };
};

/** Recurring price after a permanent coupon; undefined when it cannot be stated for certain. */
function recurringPrice(sub: Stripe.Subscription, es: boolean): string | undefined {
  const price = sub.items.data[0]?.price, coupon = sub.discount?.coupon;
  let cents = price?.unit_amount;
  if (cents == null) return;
  if (coupon) {
    if (coupon.duration !== 'forever') return;
    cents = coupon.percent_off ? cents - Math.round(cents * coupon.percent_off / 100) : cents - (coupon.amount_off ?? 0);
  }
  const amount = new Intl.NumberFormat(es ? 'es-ES' : 'en-US', { style: 'currency', currency: sub.currency.toUpperCase() }).format(Math.max(0, cents) / 100);
  return amount + (price.recurring?.interval === 'year' ? (es ? ' al año' : ' per year') : (es ? ' al mes' : ' per month'));
}

const day = (seconds: number, es: boolean) =>
  new Date(seconds * 1000).toLocaleDateString(es ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' });
const planName = (plan: string) => plan === 'business' ? 'Business' : 'Pro';

async function liveSubscription(row: Row) {
  if (!row.stripeSubscriptionId || !/^sub_\w+$/.test(row.stripeSubscriptionId)) return;
  const sub = await stripe.subscriptions.retrieve(row.stripeSubscriptionId);
  if (sub.id !== row.stripeSubscriptionId || sub.customer !== row.stripeCustomerId) return;
  if ((sub.status !== 'active' && sub.status !== 'trialing') || sub.cancel_at_period_end || sub.cancel_at) return;
  return sub;
}

/** Unique durable claim before dispatch. An ambiguous receipt is never replayed. */
async function sendOnce(row: Row, sequence: string, step: string, subject: string, html: string) {
  const claim = { userId: row.userId, sequence, step };
  const created = await prisma.emailLog.createMany({ data: [claim], skipDuplicates: true });
  if (!created.count) return false;
  const outcome = await sendDomainEmailOriginal({ to: row.user.email, subject, html, idempotencyKey: `${sequence}-${step}` });
  if (outcome === 'provider-accepted') return true;
  if (outcome !== 'unconfirmed') await prisma.emailLog.deleteMany({ where: claim });
  throw Error('Subscription notice not confirmed');
}

async function confirmContract(row: Row) {
  const sub = await liveSubscription(row);
  if (!sub) return false;
  const es = row.user.lang === 'es', plan = planName(row.plan), price = recurringPrice(sub, es);
  const trial = sub.status === 'trialing' && sub.trial_end ? day(sub.trial_end, es) : undefined;
  const html = es ? `<p>Este correo confirma tu contrato. Guárdalo.</p>
<p><b>Servicio:</b> YTubViral ${plan}, herramientas para creadores de YouTube en ytubviral.com.<br>
<b>Lo presta:</b> Javier Jimeno Plata, Barcelona, España. hello@ytubviral.com<br>
<b>Fecha:</b> ${day(sub.start_date, es)}${price ? `<br><b>Precio total:</b> ${price}` : ''}</p>
${trial ? `<p><b>Prueba gratuita hasta el ${trial}.</b> Si no añades un método de pago, termina sola y no se cobra nada.</p>` : ''}
<p><b>Renovación:</b> la suscripción de pago se renueva sola hasta que la canceles. Puedes cancelarla cuando quieras desde <a href="https://ytubviral.com/profile">tu perfil</a> y conservas el acceso hasta el final del periodo pagado.</p>
<p><b>Derecho de desistimiento:</b> tienes 14 días naturales desde la contratación para desistir sin dar motivos. Te devolvemos todo lo que hayas pagado, aunque ya hayas usado el servicio. Hazlo en <a href="https://ytubviral.com/withdraw">Desistir del contrato aquí</a> o respondiendo a este correo.</p>
<p><b>Garantía:</b> además, puedes pedir el reembolso íntegro del primer pago durante 30 días.</p>
<p>Condiciones completas: <a href="https://ytubviral.com/terms">ytubviral.com/terms</a></p>`
    : `<p>This email confirms your contract. Please keep it.</p>
<p><b>Service:</b> YTubViral ${plan}, tools for YouTube creators at ytubviral.com.<br>
<b>Provided by:</b> Javier Jimeno Plata, Barcelona, Spain. hello@ytubviral.com<br>
<b>Date:</b> ${day(sub.start_date, es)}${price ? `<br><b>Total price:</b> ${price}` : ''}</p>
${trial ? `<p><b>Free trial until ${trial}.</b> If you do not add a payment method, it ends by itself and nothing is charged.</p>` : ''}
<p><b>Renewal:</b> the paid subscription renews automatically until you cancel it. You can cancel any time from <a href="https://ytubviral.com/profile">your profile</a> and keep access until the end of the paid period.</p>
<p><b>Right of withdrawal:</b> you have 14 calendar days from the purchase to withdraw without giving a reason. We refund everything you paid, even if you have already used the service. Do it at <a href="https://ytubviral.com/withdraw">Withdraw from the contract here</a> or by replying to this email.</p>
<p><b>Guarantee:</b> you can also request a full refund of your first payment within 30 days.</p>
<p>Full terms: <a href="https://ytubviral.com/terms">ytubviral.com/terms</a></p>`;
  return sendOnce(row, 'contract', sub.id, es ? `Confirmación de tu contrato: YTubViral ${plan}` : `Your contract confirmation: YTubViral ${plan}`, html);
}

async function announceRenewal(row: Row) {
  const sub = await liveSubscription(row);
  if (!sub || sub.status !== 'active') return false;
  const end = sub.current_period_end, left = end * 1000 - Date.now();
  if (left < 15 * DAY || left > 21 * DAY) return false;
  const es = row.user.lang === 'es', plan = planName(row.plan), date = day(end, es), price = recurringPrice(sub, es);
  const html = es ? `<p>Tu suscripción a YTubViral ${plan} se renovará el <b>${date}</b>${price ? ` por <b>${price}</b>` : ''}.</p>
<p>Si quieres seguir, no tienes que hacer nada. Si no quieres renovarla, cancélala antes de esa fecha en <a href="https://ytubviral.com/profile">tu perfil</a>. Si no la cancelas, se cobrará el siguiente periodo.</p>`
    : `<p>Your YTubViral ${plan} subscription will renew on <b>${date}</b>${price ? ` for <b>${price}</b>` : ''}.</p>
<p>If you want to continue, you do not need to do anything. If you do not want to renew, cancel before that date in <a href="https://ytubviral.com/profile">your profile</a>. If you do not cancel, the next period will be charged.</p>`;
  return sendOnce(row, 'renewal', `${sub.id}-${end}`, es ? `Tu suscripción se renueva el ${date}` : `Your subscription renews on ${date}`, html);
}

const include = { user: { select: { email: true, lang: true } } } as const;

/** Called right after checkout; the daily run repeats it if it could not be sent. */
export async function confirmContractFor(userId: string) {
  const row = await prisma.subscription.findUnique({ where: { userId }, include });
  return row ? confirmContract(row) : false;
}

export async function runSubscriptionNotices() {
  const rows = await prisma.subscription.findMany({
    where: { status: { in: ['active', 'trialing'] }, stripeSubscriptionId: { startsWith: 'sub_' } }, include,
  });
  const result = { subscriptions: rows.length, contracts: 0, renewals: 0, failed: 0 };
  for (const row of rows) {
    try { if (await confirmContract(row)) result.contracts++; } catch { result.failed++; }
    try { if (await announceRenewal(row)) result.renewals++; } catch { result.failed++; }
  }
  return result;
}

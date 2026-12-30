import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { rateLimitDb } from '@/lib/rate-limit-db';
import { sendDomainEmailOriginal } from '@/lib/send-email';

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const escape = (value: string) => value.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// Online withdrawal (RDL 1/2007, art. 106 bis): durable record, then an
// acknowledgement to the consumer with content, date and time.
export async function POST(request: Request) {
  const userId = (await auth())?.user?.id;
  if (!userId) return reply({ error: 'Unauthorized' }, 401);
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '';
  if (!name || name.length > 120) return reply({ error: 'invalid_input' }, 400);
  if (!await rateLimitDb('withdraw:' + userId, 3, 1440)) return reply({ error: 'already_received' }, 429);
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId }, select: { email: true, lang: true, subscription: { select: { plan: true, stripeSubscriptionId: true } } },
    });
    if (!user) return reply({ error: 'Unauthorized' }, 401);
    const now = new Date(), es = user.lang === 'es';
    const plan = user.subscription?.plan === 'business' ? 'Business' : 'Pro';
    const contract = `YTubViral ${plan}` + (user.subscription?.stripeSubscriptionId ? ` (${user.subscription.stripeSubscriptionId})` : '');
    const at = now.toLocaleString(es ? 'es-ES' : 'en-GB', { dateStyle: 'long', timeStyle: 'medium', timeZone: 'Europe/Madrid' });
    await prisma.extensionEvent.createMany({
      data: [{ id: `withdrawal:${userId}:${now.toISOString().slice(0, 10)}`, userId, action: `withdrawal:web:${plan.toLowerCase()}` }], skipDuplicates: true,
    });
    const facts = `<p>${escape(name)}<br>${escape(user.email)}<br>${escape(contract)}<br>${at} (Madrid)</p>`;
    const [ack] = await Promise.all([
      sendDomainEmailOriginal({ to: user.email, subject: es ? 'Hemos recibido tu desistimiento' : 'We have received your withdrawal',
        html: es ? `<p>Hemos recibido tu declaración: desistes de este contrato.</p>${facts}<p>Si has pagado algo, te lo devolveremos íntegro por el mismo medio de pago en un máximo de 14 días naturales. No tienes que hacer nada más.</p>`
          : `<p>We have received your statement: you are withdrawing from this contract.</p>${facts}<p>If you paid anything, we will refund it in full to the same payment method within 14 calendar days. You do not need to do anything else.</p>` }),
      sendDomainEmailOriginal({ to: process.env.OWNER_EMAIL?.trim() || 'hello@ytubviral.com', subject: 'DESISTIMIENTO recibido: cancelar y devolver',
        html: `<p>Hay que cancelar la suscripción y devolver el importe íntegro antes de 14 días naturales.</p>${facts}` }),
    ]);
    if (ack !== 'provider-accepted') console.error('[withdraw] acknowledgement', ack);
    return reply({ ok: true, at, acknowledged: ack === 'provider-accepted' });
  } catch { return reply({ error: 'withdrawal_unconfirmed' }, 503); }
}

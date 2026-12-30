import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { prepareWebhookVerification, snapshotWebhookOriginal, WebhookSignatureFailure } from '@/lib/webhook-original';
import { reconcileStripeSubscription } from '@/lib/stripe-subscription-reconciliation';
import { WebhookInputError } from '@/lib/stripe-webhook-contract';
import { readWebhookBody, webhookWait, WebhookWaitRetired } from '@/lib/stripe-webhook-intake';
import { recordPaidInvoice } from '@/lib/stripe-payment-funnel';

export const runtime = 'nodejs';
export const maxDuration = 60;

function reply(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}
export async function POST(request: Request) {
  const wait = webhookWait(request.signal);
  let producer: ReturnType<typeof prepareWebhookVerification> | undefined;
  try {
    wait.check();
    // Capture header and configured secret before waiting for the original raw body.
    const signature = request.headers.get('stripe-signature');

    if (!signature || !signature.trim() || signature.length > 4096) throw new WebhookInputError(400, 'Firma inválida');
    producer = prepareWebhookVerification(wait.check);
    const body = await readWebhookBody(request, wait);
    let original: unknown;
    try {
      wait.check();
      original = producer.verify(body, signature);
      wait.check();
    } catch (error) {
      if (!(error instanceof WebhookSignatureFailure)) throw error;
      console.error('Webhook signature verification failed');
      return reply({ error: 'Firma inválida' }, 400);
    }
    // Snapshot the verified SDK result before any downstream await; no authority is inferred here.
    const event = snapshotWebhookOriginal(original) as Stripe.Event;
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await wait.run(() => reconcileStripeSubscription(event, wait.check));
        if (event.type === 'checkout.session.completed' && event.data.object.metadata?.userId) {
          // Best effort: the daily renewals cron repeats it if this one fails.
          const { userId } = event.data.object.metadata;
          await import('@/lib/subscription-notices').then(m => m.confirmContractFor(userId))
            .catch(() => console.error('Contract confirmation deferred'));
        }
        break;

      case 'invoice.payment_succeeded':
        await wait.run(() => recordPaidInvoice(event, wait.check));
        break;

      case 'customer.subscription.trial_will_end': {
        const { notifyTrialEnding } = await import('@/lib/trial-ending');
        await wait.run(() => notifyTrialEnding(event.data.object, wait.check));
        break;
      }
      // Failed invoice and refund events are acknowledged without side
      // effects: subscription status arrives through customer.subscription.*,
      // and a deferred 503 here made Stripe retry for days and wrote denial
      // rows that blocked later checkouts.
      case 'invoice.payment_failed':
      case 'charge.refunded':
        break;
    }
    wait.check();
    return reply({ received: true });
  } catch (error) {
    if (error instanceof WebhookWaitRetired) return reply({ error: 'Espera del webhook finalizada' }, 503);
    if (error instanceof WebhookInputError) return reply({ error: error.message }, error.status);
    console.error('Webhook processing failed');
    // A failed or uncertain wait is not acknowledged. Durable delivery ownership is still pending.
    return reply({ error: 'Error interno procesando el webhook' }, 500);
  } finally { producer?.close(); wait.close(); }
}

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { stripe } from '@/lib/stripe';
import { PAYMENTS_OPEN } from '@/lib/payments';

export async function GET() {
  const userId = (await auth())?.user?.id;
  const redirect = (url: string) => new Response(null, {
    status: 303, headers: { Location: url, 'Cache-Control': 'private, no-store' },
  });
  if (!PAYMENTS_OPEN) return redirect('/pricing#pricing-pro');
  if (!userId) return redirect('/login?trialCard=1');
  const sub = await prisma.subscription.findUnique({ where: { userId } });
  if (!sub?.stripeCustomerId || sub.status !== 'trialing' || sub.plan !== 'pro') return redirect('/pricing');
  const session = await stripe.billingPortal.sessions.create({
    customer: sub.stripeCustomerId, return_url: 'https://ytubviral.com/profile',
    flow_data: { type: 'payment_method_update' },
  });
  return redirect(session.url);
}

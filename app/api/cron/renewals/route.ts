import { runSubscriptionNotices } from '@/lib/subscription-notices';

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`)
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const result = await runSubscriptionNotices();
  if (result.failed) console.error('[renewals]', JSON.stringify(result));
  return Response.json(result, { status: result.failed ? 500 : 200 });
}

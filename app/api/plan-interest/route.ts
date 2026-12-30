import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// One durable row per account and plan: "tell me when I can pay for this".
export async function POST(request: Request) {
  const userId = (await auth())?.user?.id;
  if (!userId) return reply({ error: 'Unauthorized' }, 401);
  const body = await request.json().catch(() => null);
  const plan = body?.plan;
  if (plan !== 'pro' && plan !== 'business') return reply({ error: 'invalid_input' }, 400);
  try {
    await prisma.extensionEvent.createMany({
      data: [{ id: `funnel:plan_interest:${plan}:${userId}`, userId, action: `funnel:plan_interest:web:${plan}` }],
      skipDuplicates: true,
    });
    return reply({ ok: true });
  } catch { return reply({ error: 'interest_unconfirmed' }, 503); }
}

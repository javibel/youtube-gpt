import type { Metadata } from 'next';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import WithdrawForm from './WithdrawForm';

export const metadata: Metadata = { title: 'Desistir del contrato | YTubViral', robots: { index: false } };

export default async function WithdrawPage() {
  const id = (await auth())?.user?.id;
  const user = id ? await prisma.user.findUnique({
    where: { id }, select: { name: true, email: true, subscription: { select: { plan: true } } },
  }) : null;
  return <WithdrawForm account={user ? { name: user.name ?? '', email: user.email, plan: user.subscription?.plan === 'business' ? 'Business' : 'Pro' } : null} />;
}

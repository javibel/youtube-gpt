import type { Metadata } from 'next';
import { getServerLang } from '@/lib/server-lang';
import { localizedMetadata } from '@/lib/i18n/metadata';
import { isValueOfferCampaign } from '@/lib/checkout-contract';
import LoginForm from './LoginForm';

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata('/login', await getServerLang(), 'login', 'landingTitle');
}

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ invite?: string | string[]; utm_source?: string; utm_campaign?: string }>;
}) {
  const query = await searchParams;
  return <LoginForm inviteCreator={query.invite === '1'}
    valueOffer={isValueOfferCampaign(query.utm_source, query.utm_campaign)} />;
}

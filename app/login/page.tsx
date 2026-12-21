import type { Metadata } from 'next';
import { getServerLang } from '@/lib/server-lang';
import { localizedMetadata } from '@/lib/i18n/metadata';
import { isValueOfferMoment, isValueOfferCampaign } from '@/lib/checkout-contract';
import LoginForm from './LoginForm';

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata('/login', await getServerLang(), 'login', 'landingTitle');
}

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ trialCard?: string; invite?: string | string[]; utm_source?: string; utm_campaign?: string; utm_content?: string }>;
}) {
  const query = await searchParams;
  return <LoginForm trialCard={query.trialCard === '1'} inviteCreator={query.invite === '1'}
    moment={isValueOfferMoment(query.utm_content) ? query.utm_content : undefined} valueOffer={isValueOfferCampaign(query.utm_source, query.utm_campaign)} />;
}

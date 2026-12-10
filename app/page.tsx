import type { Metadata } from 'next';
import { getServerLang } from '@/lib/server-lang';
import { localizedMetadata } from '@/lib/i18n/metadata';
import LandingContent from '@/components/LandingContent';

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata('/', await getServerLang(), 'landingTitle', 'heroDescription');
}

export default async function LandingPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'YTubViral',
      url: 'https://ytubviral.com',
      description: 'Free YouTube SEO Score and AI-powered growth toolkit for creators',
      publisher: { '@type': 'Organization', name: 'YTubViral' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'YTubViral',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: 'https://ytubviral.com',
      description: 'Free YouTube SEO Score with instant diagnostics. AI-powered titles, scripts, keyword research, competitor analysis and more. From €9.99/mo.',
      offers: [
        { '@type': 'Offer', price: '0', priceCurrency: 'EUR', name: 'Free' },
        { '@type': 'Offer', price: '9.99', priceCurrency: 'EUR', name: 'Pro' },
        { '@type': 'Offer', price: '29.99', priceCurrency: 'EUR', name: 'Business' },
      ],
    },
  ];

  return <LandingContent jsonLd={jsonLd} />;
}

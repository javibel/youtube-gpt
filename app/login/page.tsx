import type { Metadata } from 'next';
import { getServerLang } from '@/lib/server-lang';
import { localizedMetadata } from '@/lib/i18n/metadata';
import LoginForm from './LoginForm';

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata('/login', await getServerLang(), 'login', 'landingTitle');
}

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ invite?: string | string[] }>;
}) {
  return <LoginForm inviteCreator={(await searchParams).invite === '1'} />;
}

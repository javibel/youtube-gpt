import type { Metadata } from 'next';
import { getServerLang } from '@/lib/server-lang';
import { localizedMetadata } from '@/lib/i18n/metadata';
import { Suspense } from 'react';
import SignupForm from './SignupForm';

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata('/signup', await getServerLang(), 'signup', 'welcomeQuota');
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}

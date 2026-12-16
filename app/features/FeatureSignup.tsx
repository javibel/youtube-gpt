'use client';

import Link from 'next/link';
import { useSelectedLayoutSegment } from 'next/navigation';

export default function FeatureSignup({ lang }: { lang: 'es' | 'en' }) {
  if (useSelectedLayoutSegment() === 'seo-score') return null;
  return (
    <Link href="/signup" className="btn-offset px-4 py-2 text-[13px] font-display">
      {lang === 'en' ? 'Sign up free' : 'Registrarse gratis'}
    </Link>
  );
}

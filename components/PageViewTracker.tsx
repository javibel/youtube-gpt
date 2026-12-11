'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { webFunnelEnabled } from '@/lib/monetization-funnel-client';

export default function PageViewTracker() {
  const pathname = usePathname();
  const lastPath = useRef('');

  useEffect(() => {
    if (pathname === lastPath.current) return;
    const previousPath = lastPath.current;
    lastPath.current = pathname;

    let funnel;
    if (webFunnelEnabled() && (pathname === '/pricing' || pathname === '/extension')) {
      const params = new URLSearchParams(window.location.search);
      if (pathname === '/pricing') {
        funnel = {
          source: params.get('utm_source') ?? (previousPath ? 'web' : undefined),
          medium: params.get('utm_medium'),
          campaign: params.get('utm_campaign'),
          feature: params.get('utm_content'),
          ref: params.get('ytv_funnel'),
        };
      } else if (document.documentElement.getAttribute('data-ytv-ext') === '1' && params.get('utm_source') === 'cws_install') {
        funnel = { source: 'cws_install', ref: params.get('install_ref') };
      }
    }

    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: pathname,
        referrer: document.referrer || undefined,
        ...(funnel ? { funnel } : {}),
      }),
    }).catch(() => {});
  }, [pathname]);

  return null;
}

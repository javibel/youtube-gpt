'use client';

import { useEffect, useRef } from 'react';
import { isToolPath } from '@/lib/tool-routes';
import { usePathname, useSearchParams } from 'next/navigation';
import { trackCurrentView, webFunnelEnabled } from '@/lib/monetization-funnel-client';

export default function PageViewTracker() {
  const pathname = usePathname();
  const params = useSearchParams();
  const lastView = useRef('');
  const lastPath = useRef('');

  useEffect(() => {
    const tool = isToolPath(pathname);
    const attribution = tool ? {
      source: params.get('utm_source'), medium: params.get('utm_medium'),
      campaign: params.get('utm_campaign'), content: params.get('utm_content'),
    } : undefined;
    const view = JSON.stringify([pathname, attribution]);
    if (view === lastView.current) return;
    lastView.current = view;
    const previousPath = lastPath.current;
    lastPath.current = pathname;

    let funnel;
    if (webFunnelEnabled() && attribution && Object.values(attribution).some(Boolean)) {
      funnel = attribution;
    } else if (webFunnelEnabled() && (pathname === '/pricing' || pathname === '/extension')) {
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

    const response = fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: pathname,
        referrer: document.referrer || undefined,
        ...(funnel ? { funnel } : {}),
      }),
    });
    void response.catch(() => {});
    trackCurrentView(response, pathname);
  }, [pathname, params]);

  return null;
}

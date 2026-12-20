'use client';

import { useEffect } from 'react';
import { useSession } from 'next-auth/react';

// Reports the entry page captured by LandingCapture when this tab goes from signed
// out to signed in. Covers Google sign-ups, which never submit the signup form.
// Nothing is sent if the visitor rejected tracking in the cookie banner.
export default function SignupOrigin() {
  const { status } = useSession();

  useEffect(() => {
    try {
      if (status === 'unauthenticated') { sessionStorage.setItem('ytv_signed_out', '1'); return; }
      if (status !== 'authenticated' || sessionStorage.getItem('ytv_signed_out') !== '1') return;
      sessionStorage.removeItem('ytv_signed_out');
      if (document.cookie.split('; ').includes('ytv_consent=rejected')) return;
      const landing = sessionStorage.getItem('ytv_landing');
      if (!landing) return;
      fetch('/api/signup-origin', {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ landing, referrer: sessionStorage.getItem('ytv_referrer') || undefined }),
      }).catch(() => {});
    } catch {
      // Storage unavailable: attribution is best-effort.
    }
  }, [status]);

  return null;
}

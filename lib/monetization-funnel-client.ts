export function webFunnelEnabled() {
  return process.env.NEXT_PUBLIC_MONETIZATION_FUNNEL_ENABLED !== '0';
}

// Hold only the receipt for the current page view, never a visitor or session ID.
let currentView: Promise<string | undefined> | undefined;

export function trackCurrentView(response: Promise<Response>, path: string) {
  const eligible = path === '/' || path.endsWith('/title-analyzer');
  currentView = eligible && webFunnelEnabled()
    ? response.then(async res => res.ok ? (await res.json()).viewId : undefined).catch(() => undefined)
    : undefined;
}

export function titleTrialView() {
  return currentView;
}

export function trackWebUpgrade(event: 'upgrade_shown' | 'upgrade_clicked' | 'checkout_requested' | 'invite_clicked',
  feature: 'generate' | 'video-tips' | 'checkout' | 'invite') {
  try {
    if (!webFunnelEnabled()) return;
    void fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ event, source: 'web', feature }),
    }).catch(() => {});
  } catch {
    // The user's action can proceed even without analytics.
  }
}

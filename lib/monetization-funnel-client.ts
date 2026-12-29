export function webFunnelEnabled() {
  return process.env.NEXT_PUBLIC_MONETIZATION_FUNNEL_ENABLED !== '0';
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

import { hasTrackingConsent } from '@/components/CookieConsent';
import { titleTrialView, webFunnelEnabled } from '@/lib/monetization-funnel-client';

export { rememberTitleTopic } from '@/lib/public-title-topic';

export async function trackTitleTrial(
  event: 'title_trial_used' | 'title_result_shown' | 'title_signup_clicked',
  source: 'landing' | 'title-analyzer',
) {
  try {
    if (!webFunnelEnabled() || !hasTrackingConsent()) return;
    const path = window.location.pathname;
    const viewId = await titleTrialView();
    if (!viewId || !hasTrackingConsent()) return;
    await fetch('/api/track', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ event, path, source, viewId }),
    });
  } catch { /* Analytics must not delay generation or signup. */ }
}

// Where a new account came from, reduced to what is needed to compare channels:
// entry path plus campaign parameters, and only the origin of the external site.
const CAMPAIGN = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];

export function originLanding(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\/(?![/\\])/.test(value)) return;
  try {
    const url = new URL(value, 'https://landing.invalid');
    const params = new URLSearchParams();
    for (const key of CAMPAIGN) {
      const field = url.searchParams.get(key)?.trim();
      if (field) params.set(key, field.slice(0, 80));
    }
    const query = params.toString();
    return (url.pathname.slice(0, 200) + (query ? `?${query}` : '')).slice(0, 500);
  } catch {}
}

export function originReferrer(value: unknown, ownHost: string): string | undefined {
  if (typeof value !== 'string') return;
  try {
    const url = new URL(value);
    if (!['http:', 'https:', 'android-app:'].includes(url.protocol) || !url.hostname) return;
    // The Google account screen is a sign-in step, never the channel.
    if (url.hostname === ownHost || url.hostname === 'accounts.google.com') return;
    return `${url.protocol}//${url.hostname}`.slice(0, 200);
  } catch {}
}

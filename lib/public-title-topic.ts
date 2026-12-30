// Functional handoff only after the visitor chooses signup. One tab, one read.
// Never put this in a URL, cookie, analytics payload or signup request.
const key = 'ytv_title_draft';
const lifetime = 30 * 60 * 1000;

export function rememberTitleTopic(topic: string) {
  try {
    if (topic.length <= 200 && topic.trim().length >= 3) {
      sessionStorage.setItem(key, JSON.stringify({ topic, expires: Date.now() + lifetime }));
    }
  } catch { /* Browser storage is optional. */ }
}

export function takeTitleTopic(): string {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return '';
    sessionStorage.removeItem(key);
    const { topic, expires } = JSON.parse(raw);
    if (typeof topic === 'string' && topic.length <= 200 && topic.trim().length >= 3
        && Number.isSafeInteger(expires) && expires > Date.now() && expires <= Date.now() + lifetime) {
      return topic.trim();
    }
  } catch { /* A missing or malformed draft must never block onboarding. */ }
  return '';
}

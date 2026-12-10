import { asLang, type Lang } from '@/lib/language';
import { checkoutPage, parseCheckoutPlan, type CheckoutPlan } from '@/lib/checkout-contract';

const storageKey = 'ytubviral:signup-checkout';
const lifetime = 24 * 60 * 60_000;

export function rememberSignupCheckout(plan: CheckoutPlan | null, lang: Lang, email?: string) {
  const account = email?.trim().toLowerCase();
  const intent = plan ? JSON.stringify({ plan, lang, email: account, expiresAt: Date.now() + lifetime }) : null;
  try {
    if (intent) sessionStorage.setItem(storageKey, intent);
    else sessionStorage.removeItem(storageKey);
  } catch {}
  if (!account) return;
  // Credential verification can finish in another tab. The saved plan is a
  // navigation preference, and the checkout endpoint still authenticates it.
  try {
    if (intent) localStorage.setItem(storageKey, intent);
    else if (JSON.parse(localStorage.getItem(storageKey) ?? 'null')?.email === account) localStorage.removeItem(storageKey);
  } catch {}
}

export function takeSignupCheckout(email: string): string | null {
  const account = email.trim().toLowerCase();
  function take(storage: Storage, allowUnbound: boolean) {
    const intent = JSON.parse(storage.getItem(storageKey) ?? 'null');
    const plan = parseCheckoutPlan(intent?.plan);
    if (!plan || !Number.isFinite(intent.expiresAt) || intent.expiresAt <= Date.now()) {
      storage.removeItem(storageKey);
      return null;
    }
    if (intent.email !== account && !(allowUnbound && !intent.email)) return null;
    storage.removeItem(storageKey);
    return checkoutPage(plan, asLang(intent.lang));
  }
  let browser: string | null = null, tab: string | null = null;
  try { tab = take(sessionStorage, true); } catch {}
  try { browser = take(localStorage, false); } catch {}
  return tab ?? browser;
}

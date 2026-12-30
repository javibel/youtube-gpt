'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');
const React = require('react');
const jsx = require('react/jsx-runtime');
const { renderToStaticMarkup } = require('react-dom/server');
const { load } = require('./route-harness.cjs');

const pricing = load('lib/pricing.ts');
const contract = load('lib/checkout-contract.ts');
const root = path.resolve(__dirname, '../..');
const compiled = new Map();
const empty = () => null;
const icons = new Proxy({}, { get: () => empty });

function view(file, deps, globals = {}) {
  if (!compiled.has(file)) {
    compiled.set(file, ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
      fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText);
  }
  const exports = {};
  vm.runInNewContext(compiled.get(file), {
    exports, ...globals,
    require(name) {
      assert(Object.hasOwn(deps, name), 'Unexpected UI dependency: ' + name);
      return deps[name];
    },
  }, { filename: file });
  return exports.default;
}

for (const fixture of [
  { lang: 'es', currency: 'eur', seats: 0, monthly: '9,99€', yearly: '99,99€' },
  { lang: 'es', currency: 'eur', seats: 8, monthly: '4,99€', yearly: '49,99€' },
  { lang: 'en', currency: 'usd', seats: 8, monthly: '$4.99', yearly: '$49.99' },
  { lang: 'pt', currency: 'usd', seats: 8, monthly: '$4.99', yearly: '$49.99' },
  { lang: 'hi', currency: 'usd', seats: 8, monthly: '$4.99', yearly: '$49.99', valueOffer: true },
  { lang: 'es', currency: 'eur', seats: 0, monthly: '9,99€', yearly: '99,99€', valueOffer: true, signedOut: true },
]) {
  test('pricing renders availability and the selected checkout: ' + JSON.stringify(fixture), async () => {
    const { seats, lang, currency, monthly, yearly, valueOffer, signedOut } = fixture;
    const Link = ({ href, children }) => React.createElement('a', { href }, children);
    const PricingCheckout = ({ plan, campaign, auto, children }) => React.createElement('button', {
      'data-plan': plan, 'data-campaign': campaign, 'data-auto': auto,
    }, children);
    const deps = {
      'react/jsx-runtime': jsx, 'next/link': Link,
      '@/components/icons': icons, '@/lib/pricing': pricing, '@/lib/checkout-contract': contract,
      '@/components/CurrencyProvider': { useCurrency: () => currency },
      '@/components/PricingCheckout': PricingCheckout,
      '@/lib/payments': { PAYMENTS_OPEN: true }, '@/components/PlanInterestButton': () => null,
      '@/lib/language': load('lib/language.ts'), '@/lib/i18n': load('lib/i18n/index.ts'),
    };
    deps['@/components/PriceTag'] = view('components/PriceTag.tsx', deps);
    const PricingSection = view('components/PricingSection.tsx', deps);
    const PricingPage = view('app/pricing/page.tsx', {
      ...deps, 'next/navigation': { redirect() { throw Error('Unexpected redirect'); } },
      '@/auth': { auth: async () => signedOut ? null : ({ user: { id: 'fixture' } }) },
      '@/lib/plans': { getUserPlan: async () => 'free', canTryPro: async () => true },
      '@/lib/founder-offer': { founderSeatsLeft: async () => seats },
      '@/lib/server-lang': { getServerLang: () => lang },
      '@/components/PricingSection': PricingSection,
      '@/components/PricingComparisonTable': empty, '@/components/PricingFAQ': empty,
      '@/components/LangToggle': empty, '@/lib/i18n/metadata': {},
    });
    const campaign = valueOffer ? { checkout: 'monthly', utm_source: 'extension', utm_campaign: 'value_moment' } : {};
    const html = renderToStaticMarkup(await PricingPage({ searchParams: Promise.resolve({ lang, ...campaign }) }));
    assert(html.includes(monthly) && html.includes(yearly));
    if (signedOut) {
      assert.match(html, /href="\/login\?utm_source=extension&amp;utm_campaign=value_moment&amp;lang=es"/);
    } else {
      assert(html.includes('data-plan="monthly"') && html.includes('data-plan="yearly"'));
    }
    if (valueOffer) {
      assert.match(html, /id="pricing-pro"/);
      if (!signedOut) assert.match(html, /data-plan="monthly" data-campaign="value_moment" data-auto="false"/);
    }
    if (seats > 0) {
      assert(html.includes(load('lib/i18n/index.ts').t(lang, 'founderSeats', { left: seats, total: 20 })));
      assert.match(html, /<del[^>]*>(?:9,99€|\$9\.99)<\/del>/);
      assert.match(html, /<del[^>]*>(?:99,99€|\$99\.99)<\/del>/);
    } else {
      assert(!html.includes('Precio Fundador'));
      assert(!html.includes('<del'));
    }
  });
}

function findButton(node, text) {
  if (!node || typeof node !== 'object') return undefined;
  if (node.type === 'button' && renderToStaticMarkup(node).includes(text)) return node;
  return React.Children.toArray(node.props?.children).map(child => findButton(child, text)).find(Boolean);
}

for (const fixture of [
  { active: true, lang: 'es', currency: 'eur', plan: 'monthly', amount: 'Precio Fundador: 4,99€/mes para siempre' },
  { active: true, lang: 'en', currency: 'usd', plan: 'yearly', amount: 'Founder price: $49.99/yr forever' },
  { active: false, lang: 'es', currency: 'eur', plan: 'monthly', amount: '9,99€/mes' },
  { active: true, lang: 'en', currency: 'usd', plan: 'business_monthly', amount: 'Upgrade to Business' },
]) {
  test('limit modal opens the selected authenticated checkout: ' + fixture.plan + '/' + fixture.active, async () => {
    const { active, lang, currency, plan, amount } = fixture;
    const destination = 'https://checkout.stripe.com/c/pay/cs_live_Synthetic';
    const calls = [];
    const window = { location: { href: '' } };
    const Modal = view('components/LimitReachedModal.tsx', {
      'react/jsx-runtime': jsx,
      react: { useRef: current => ({ current }), useEffect() {}, useState: initial => [initial === 'monthly' ? plan : initial === null ? true : initial, () => {}] },
      '@/components/LangProvider': { useLocale: () => lang }, '@/lib/i18n': load('lib/i18n/index.ts'),
      '@/components/icons': icons, '@/components/Toaster': { toast() {} },
      '@/components/CurrencyProvider': { useCurrency: () => currency },
      '@/lib/pricing': pricing, '@/lib/use-founder-offer': { useFounderOffer: () => active },
      '@/lib/payments': { PAYMENTS_OPEN: true }, '@/lib/monetization-funnel-client': { trackWebUpgrade() {} },
      '@/lib/hosted-checkout-client': { async requestHostedCheckout(...args) { calls.push(args); return destination; } },
    }, { window });
    const tree = Modal({ lang, onClose() {} });
    const label = plan.startsWith('business') ? 'Upgrade to Business' : lang === 'es' ? 'Prueba Pro' : 'Try Pro';
    const button = findButton(tree, label);
    assert(renderToStaticMarkup(button).includes(amount));
    if (!active || plan.startsWith('business')) assert(!renderToStaticMarkup(button).includes('forever'));
    await button.props.onClick();
    assert.deepEqual(calls, [[plan, lang]]);
    assert.equal(window.location.href, destination);
  });
}

test('with payments closed no plan can be bought, only the first Pro trial starts', async () => {
  const contract = load('lib/checkout-contract.ts');
  const deps = {
    'react/jsx-runtime': jsx, 'next/link': ({ href, children }) => React.createElement('a', { href }, children),
    '@/components/icons': icons, '@/lib/pricing': pricing, '@/lib/checkout-contract': contract,
    '@/components/PriceTag': () => null, '@/lib/payments': { PAYMENTS_OPEN: false },
    '@/components/PricingCheckout': ({ plan }) => React.createElement('button', { 'data-plan': plan }),
    '@/components/PlanInterestButton': ({ plan }) => React.createElement('button', { 'data-interest': plan }),
    '@/lib/language': load('lib/language.ts'), '@/lib/i18n': load('lib/i18n/index.ts'),
  };
  const PricingSection = view('components/PricingSection.tsx', deps);
  const actions = props => {
    const html = renderToStaticMarkup(React.createElement(PricingSection, { lang: 'es', ...props }));
    return [...html.matchAll(/data-(?:plan|interest)="\w+"|href="[^"]+"/g)].map(match => match[0].replace(/&amp;/g, '&'));
  };
  assert.deepEqual(actions({}), ['href="/signup"', 'href="/signup?plan=monthly&lang=es"', 'href="/signup?plan=business_monthly&lang=es"']);
  assert.deepEqual(actions({ accountPlan: 'free', trialEligible: true }), ['data-plan="monthly"', 'data-interest="business"']);
  assert.deepEqual(actions({ accountPlan: 'free', trialEligible: false }), ['data-interest="pro"', 'data-interest="business"']);
  assert.deepEqual(actions({ accountPlan: 'pro' }), ['data-interest="pro"', 'data-interest="business"']);
  assert.deepEqual(actions({ accountPlan: 'business' }), []);
});

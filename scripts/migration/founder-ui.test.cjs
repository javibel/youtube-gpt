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
]) {
  test('pricing page renders real availability: ' + fixture.lang + '/' + fixture.seats, async () => {
    const { seats, lang, currency, monthly, yearly } = fixture;
    const Link = ({ href, children }) => React.createElement('a', { href }, children);
    const PricingCheckout = ({ plan, children }) => React.createElement('button', { 'data-plan': plan }, children);
    const deps = {
      'react/jsx-runtime': jsx, 'next/link': Link,
      '@/components/icons': icons, '@/lib/pricing': pricing, '@/lib/checkout-contract': contract,
      '@/components/CurrencyProvider': { useCurrency: () => currency },
      '@/components/PricingCheckout': PricingCheckout,
      '@/lib/language': load('lib/language.ts'), '@/lib/i18n': load('lib/i18n/index.ts'),
    };
    deps['@/components/PriceTag'] = view('components/PriceTag.tsx', deps);
    const PricingSection = view('components/PricingSection.tsx', deps);
    const PricingPage = view('app/pricing/page.tsx', {
      ...deps, 'next/navigation': { redirect() { throw Error('Unexpected redirect'); } },
      '@/auth': { auth: async () => ({ user: { id: 'fixture' } }) },
      '@/lib/plans': { getUserPlan: async () => 'free' },
      '@/lib/founder-offer': { founderSeatsLeft: async () => seats },
      '@/lib/server-lang': { getServerLang: () => lang },
      '@/components/PricingSection': PricingSection,
      '@/components/PricingComparisonTable': empty, '@/components/PricingFAQ': empty,
      '@/components/LangToggle': empty, '@/lib/i18n/metadata': {},
    });
    const html = renderToStaticMarkup(await PricingPage({ searchParams: Promise.resolve({ lang }) }));
    assert(html.includes(monthly) && html.includes(yearly));
    assert(html.includes('data-plan="monthly"') && html.includes('data-plan="yearly"'));
    if (seats > 0) {
      assert(html.includes({ es: 'Quedan 8 de 20 plazas', en: '8 of 20 spots left', pt: 'Restam 8 de 20 vagas' }[lang]));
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
      react: { useRef: current => ({ current }), useEffect() {}, useState: initial => [initial === 'monthly' ? plan : initial, () => {}] },
      '@/components/icons': icons, '@/components/Toaster': { toast() {} },
      '@/components/CurrencyProvider': { useCurrency: () => currency },
      '@/lib/pricing': pricing, '@/lib/use-founder-offer': { useFounderOffer: () => active },
      '@/lib/monetization-funnel-client': { trackWebUpgrade() {} },
      '@/lib/hosted-checkout-client': { async requestHostedCheckout(...args) { calls.push(args); return destination; } },
    }, { window });
    const tree = Modal({ lang, onClose() {} });
    const label = plan.startsWith('business') ? 'Upgrade to Business' : lang === 'es' ? 'Probar Pro' : 'Try Pro';
    const button = findButton(tree, label);
    assert(renderToStaticMarkup(button).includes(amount));
    if (!active || plan.startsWith('business')) assert(!renderToStaticMarkup(button).includes('forever'));
    await button.props.onClick();
    assert.deepEqual(calls, [[plan, lang]]);
    assert.equal(window.location.href, destination);
  });
}

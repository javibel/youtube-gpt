'use strict';

const { readFileSync, existsSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { NextRequest } = require('next/server');
const { resolveRouteData } = require('next/dist/build/webpack/loaders/metadata/resolve-route-data');
const ts = require('typescript');

const root = resolve(__dirname, '../..');
const origin = 'https://ytubviral.com';
const titles = {
  'seo-score': ['YouTube SEO Checker', 'Analizador SEO de YouTube', 'Analisador de SEO para YouTube', 'YouTube SEO चेकर हिंदी में', 'Cek SEO YouTube', 'Analyseur SEO YouTube', 'YouTube SEO Checker für Videos'],
  'youtube-money-calculator': ['YouTube Money Calculator', 'Calculadora de ingresos de YouTube', 'Calculadora de ganhos do YouTube', 'YouTube कमाई कैलकुलेटर', 'Kalkulator Penghasilan YouTube', 'Calculateur de revenus YouTube', 'YouTube Einnahmen Rechner'],
  'youtube-title-ideas': ['YouTube Title Ideas by Niche', 'Ideas de títulos para YouTube por nicho', 'Ideias de títulos para YouTube por nicho', 'YouTube वीडियो के लिए टाइटल आइडिया', 'Ide Judul Video YouTube per Niche', 'Idées de titres YouTube par thématique', 'YouTube-Titel-Ideen nach Nische'],
  'engagement-rate-calculator': ['YouTube Engagement Rate Calculator', 'Calculadora de tasa de engagement de YouTube', 'Calculadora de taxa de engajamento do YouTube', 'YouTube एंगेजमेंट रेट कैलकुलेटर', 'Kalkulator Engagement Rate YouTube', 'Calculateur de taux d’engagement YouTube', 'YouTube Engagement-Rate-Rechner'],
  'ctr-calculator': ['YouTube CTR Calculator', 'Calculadora de CTR de YouTube', 'Calculadora de CTR do YouTube', 'YouTube CTR कैलकुलेटर', 'Kalkulator CTR YouTube', 'Calculateur de CTR YouTube', 'YouTube CTR-Rechner'],
};
const langs = ['en', 'es', 'pt', 'hi', 'id', 'fr', 'de'];
const applyHeaders = { 'accept-language': 'id', cookie: 'ytubviral_lang=fr' };

const none = () => null;
const cache = new Map();
let headers;
const mocks = {
  'next-auth': () => ({ auth: handler => handler }),
  'next-auth/react': { useSession: () => ({ status: 'unauthenticated' }) },
  'next/headers': { headers: async () => headers, cookies: async () => ({ get: () => undefined }) },
  '@/components/DashboardShell': none,
  '@/components/ExitIntentPopup': none,
  '@/components/ExtensionInstallBanner': none,
  '@/components/PrivateVideoReviewPanel': none,
  './auth.config': { authConfig: {} },
  '@/lib/demo-data': { getDemoResponse: () => null },
  'next/navigation': { notFound: () => { throw Error('404'); } },
};

function load(relative) {
  const name = resolve(root, relative);
  if (/\.(?:cjs|json)$/.test(name)) return require(name);
  const filename = [name, name + '.ts', name + '.tsx', name + '/index.ts', name + '/index.tsx']
    .find(file => /\.tsx?$/.test(file) && existsSync(file));
  assert(filename, `Cannot resolve ${relative}`);
  if (cache.has(filename)) return cache.get(filename).exports;
  const entry = { exports: {} };
  cache.set(filename, entry);
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  });
  const localRequire = id => Object.hasOwn(mocks, id) ? mocks[id]
    : id.startsWith('@/') ? load(id.slice(2))
    : id.startsWith('.') ? load(resolve(dirname(filename), id))
    : require(id);
  new Function('module', 'exports', 'require', outputText)(entry, entry.exports, localRequire);
  return entry.exports;
}

const middleware = load('middleware').default;
const route = load('app/[lang]/[tool]/page');
const sitemap = load('app/sitemap').default;
const { LangProvider } = load('components/LangProvider');
const { getServerLang } = load('lib/server-lang');
const localHTTP = process.env.YTV_TEST_LOCALIZED_TOOLS_HTTP === '1';

function expectedAlternates(slug) {
  return {
    ...Object.fromEntries(langs.map(lang => [lang, `${origin}/${lang}/${slug}`])),
    'x-default': `${origin}/en/${slug}`,
  };
}

function request(path) {
  const req = new NextRequest(origin + path, { headers: applyHeaders });
  req.auth = null;
  const response = middleware(req);
  headers = new Headers({ 'x-ytv-render-language': response.headers.get('x-middleware-request-x-ytv-render-language') });
  return response;
}

function render(element, lang) {
  return renderToStaticMarkup(React.createElement(LangProvider, { lang }, element));
}

for (const [slug, localizedTitles] of Object.entries(titles)) {
  for (const [index, lang] of langs.entries()) {
    test(`/${lang}/${slug} delivers localized HTML, canonical, alternates and both CTAs`, async () => {
      const path = `/${lang}/${slug}`;
      assert.equal(request(path + '?lang=es').headers.get('location'), null);
      assert.equal(await getServerLang(), lang);

      const props = { params: Promise.resolve({ lang, tool: slug }), searchParams: Promise.resolve({ niche: 'cocina' }) };
      const metadata = await route.generateMetadata(props);
      assert.equal(metadata.title, localizedTitles[index]);
      assert(metadata.description);
      assert.deepEqual(metadata.alternates, { canonical: origin + path, languages: expectedAlternates(slug) });
      const html = render(await route.default(props), lang);
      assert(html.includes(localizedTitles[index]));
      assert.equal(html.match(/<h1\b/g)?.length, 1);
      assert(html.includes('<summary'));
      assert(html.includes(`chromewebstore.google.com/detail/`));
      assert(html.includes(`utm_source=tool_${slug}&amp;utm_campaign=${lang}`));
      assert(html.includes(`href="/signup?lang=${lang}&amp;utm_source=tool_${slug}`));

      if (localHTTP) {
        const response = await fetch('http://127.0.0.1:4300' + path + '?lang=es', { headers: applyHeaders, redirect: 'manual' });
        assert.equal(response.status, 200);
        const document = await response.text();
        assert(document.includes(`<html lang="${lang === 'pt' ? 'pt-BR' : lang}"`));
        assert(document.includes(`<title>${localizedTitles[index]} | YTubViral</title>`));
        assert(document.includes(`rel="canonical" href="${origin + path}"`));
        for (const [code, url] of Object.entries(expectedAlternates(slug))) {
          assert(document.includes(`rel="alternate" hrefLang="${code}" href="${url}"`));
        }
      }
    });
  }

  test(`/${slug} still negotiates language and renders in Spanish and English`, async () => {
    const oldPage = load(`app/${slug}/page`).default;
    for (const lang of ['en', 'es']) {
      const path = `/${slug}?lang=${lang}`;
      assert.equal(request(path).headers.get('location'), null);
      assert.equal(await getServerLang(), lang);
      // The old title-ideas page is an async Server Component.
      assert(render(await oldPage(), lang).includes('<h1'));
      if (localHTTP) {
        const response = await fetch('http://127.0.0.1:4300' + path, { headers: applyHeaders, redirect: 'manual' });
        assert.equal(response.status, 200);
      }
    }
  });
}

test('sitemap serializes one entry per canonical and reciprocal alternates', async () => {
  const entries = sitemap();
  const xml = resolveRouteData(entries, 'sitemap');
  for (const slug of Object.keys(titles)) {
    const alternates = expectedAlternates(slug);
    for (const lang of langs) {
      const matches = entries.filter(entry => entry.url === alternates[lang]);
      assert.equal(matches.length, 1);
      assert.deepEqual(matches[0].alternates.languages, alternates);
      assert(xml.includes(`<loc>${alternates[lang]}</loc>`));
    }
  }
  if (localHTTP) {
    const response = await fetch('http://127.0.0.1:4300/sitemap.xml');
    assert.equal(response.status, 200);
    const body = await response.text();
    for (const slug of Object.keys(titles)) {
      for (const lang of langs) assert(body.includes(`<loc>${origin}/${lang}/${slug}</loc>`));
    }
  }
});

test('unsupported locales and tools are rejected and account routes retain their gates', async () => {
  for (const [lang, tool] of [['it', 'seo-score'], ['fr', 'dashboard']]) {
    const props = { params: Promise.resolve({ lang, tool }), searchParams: Promise.resolve({}) };
    await assert.rejects(() => route.default(props), /404/);
    await assert.rejects(() => route.generateMetadata(props), /404/);
  }
  for (const path of ['/dashboard', '/generate', '/thumbnail-preview']) {
    assert.equal(new URL(request(path).headers.get('location')).pathname, '/login');
  }
  assert.equal(request('/en/blog/some-article').headers.get('x-middleware-request-x-ytv-render-language'), 'fr');
});

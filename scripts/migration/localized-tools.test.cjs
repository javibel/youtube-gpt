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
  'title-analyzer': ["YouTube Title Analyzer","Analizador de títulos de YouTube","Analisador de títulos para YouTube","YouTube टाइटल एनालाइज़र","Cek Judul Video YouTube","Analyseur de titres YouTube","YouTube-Titel-Analyse"],
  'thumbnail-preview': ["YouTube Thumbnail Preview","Vista previa de miniaturas de YouTube","Prévia de thumbnail do YouTube","YouTube थंबनेल प्रीव्यू","Pratinjau Thumbnail YouTube","Aperçu de miniature YouTube","YouTube-Thumbnail-Vorschau"],
  'best-time': ["Best Time to Post on YouTube","Mejor hora para publicar en YouTube","Melhor horário para postar no YouTube","YouTube पर वीडियो डालने का सही समय","Waktu Terbaik Upload YouTube","Meilleure heure pour publier sur YouTube","Beste Uhrzeit zum Posten auf YouTube"],
  'trends': ["YouTube Trends by Country","Tendencias de YouTube por país","Tendências do YouTube por país","देश के हिसाब से YouTube ट्रेंड्स","Tren YouTube per Negara","Tendances YouTube par pays","YouTube-Trends nach Land"],
  'embed': ["Free YouTube SEO Widget","Widget SEO de YouTube para tu web","Widget de SEO do YouTube para seu site","वेबसाइट के लिए YouTube SEO विजेट","Widget Cek SEO YouTube untuk Situs Web","Widget SEO YouTube pour votre site","YouTube-SEO-Widget für deine Website"],
  'generate': ["YouTube Tag Generator with AI","Generador de etiquetas para YouTube con IA","Gerador de tags YouTube com IA","AI YouTube टैग जनरेटर","Generator Tag YouTube dengan AI","Générateur de tags YouTube avec IA","YouTube-Tag-Generator mit KI"],
};
const langs = ['en', 'es', 'pt', 'hi', 'id', 'fr', 'de'];
const applyHeaders = { 'accept-language': 'id', cookie: 'ytubviral_lang=fr', 'user-agent': 'Googlebot' };

const none = () => null;
const cache = new Map();
let headers;
let inputs = [];
let featureSegment = null;
const trial = { state: 'idle', events: [], topics: [] };
const mocks = {
  '@/lib/public-title-client': {
    rememberTitleTopic: topic => trial.topics.push(topic),
    trackTitleTrial: (...args) => trial.events.push(args),
  },
  'next-auth': () => ({ auth: handler => handler }),
  'next-auth/react': { useSession: () => ({ status: 'unauthenticated' }) },
  'next/headers': { headers: async () => headers, cookies: async () => ({ get: () => undefined }) },
  '@/components/DashboardShell': none,
  '@/components/ExitIntentPopup': none,
  '@/components/ExtensionInstallBanner': none,
  '@/components/PrivateVideoReviewPanel': none,
  './auth.config': { authConfig: {} },
  '@/lib/demo-data': { getDemoResponse: () => null },
  'next/navigation': { useSelectedLayoutSegment: () => featureSegment, notFound: () => { throw Error('404'); } },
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
  const localRequire = id => id === 'react' && filename.endsWith('LandingHeroDemo.tsx')
    ? {
      ...React,
      useState: initial => initial === 'idle'
        ? [trial.state, state => { trial.state = state; }]
        : React.useState(inputs.length ? inputs.shift() : initial),
      useEffect: callback => { trial.effects.push(callback); },
    }
    : id === 'react/jsx-runtime' && filename.endsWith('LandingHeroDemo.tsx')
    ? {
      ...require(id),
      jsxs(type, props, key) {
        if (type === 'form') trial.submit = props.onSubmit;
        return require(id).jsxs(type, props, key);
      },
      jsx(type, props, key) {
        if (type === 'a') trial.click = props.onClick;
        return require(id).jsx(type, props, key);
      },
    }
    : id === 'react' && /(?:SeoScoreClient|TitleAnalyzerClient|CtrCalculatorClient|LocalThumbnailPreview)\.tsx$/.test(filename)
    ? { ...React, useState: initial => React.useState(inputs.length ? inputs.shift() : initial) }
    : Object.hasOwn(mocks, id) ? mocks[id]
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
  trial.effects = [];
  trial.click = trial.submit = undefined;
  return renderToStaticMarkup(React.createElement(LangProvider, { lang }, element));
}

for (const [slug, localizedTitles] of Object.entries(titles)) {
  for (const [index, lang] of langs.entries()) {
    test(`/${lang}/${slug} delivers localized HTML, canonical, alternates and both CTAs`, async () => {
      const path = `/${lang}/${slug}`;
      const response = request(path + '?lang=es');
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('location'), null);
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
      if (slug === 'youtube-title-ideas') assert.equal(html.match(/<li>/g)?.length, 24);
      assert(html.includes(`chromewebstore.google.com/detail/`));
      assert(html.includes(`utm_source=tool_${slug}&amp;utm_campaign=${lang}`));
      assert(html.includes(`href="/signup?lang=${lang}&amp;utm_source=tool_${slug}`));

      if (localHTTP) {
        const response = await fetch('http://127.0.0.1:4300' + path + '?lang=es', { headers: applyHeaders, redirect: 'manual' });
        assert.equal(response.status, 200);
        const document = (await response.text()).replace(/&amp;/g, '&').replace(/&#x27;/g, "'");
        assert(document.includes(`<html lang="${lang === 'pt' ? 'pt-BR' : lang}"`));
        assert(document.includes(`<title>${localizedTitles[index]} | YTubViral</title>`));
        assert(document.includes(`rel="canonical" href="${origin + path}"`));
        for (const [code, url] of Object.entries(expectedAlternates(slug))) {
          assert(document.toLowerCase().includes(`rel="alternate" hreflang="${code}" href="${url}"`));
        }
      }
    });
  }

  if (['thumbnail-preview', 'best-time', 'generate', 'trends', 'embed'].includes(slug)) continue;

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
      assert(xml.includes('<xhtml:link rel="alternate" hreflang="' + lang + '" href="' + alternates[lang] + '"'));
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

const routesManifest = resolve(root, '.next/routes-manifest.json');

test('Next compiler registers the localized route alongside existing paths', {
  skip: !existsSync(routesManifest),
}, () => {
  const manifest = JSON.parse(readFileSync(routesManifest, 'utf8'));
  const pattern = manifest.dynamicRoutes.find(route => route.page === '/[lang]/[tool]');
  assert(pattern, 'Expected the new route in the compiled manifest');
  const matcher = new RegExp(pattern.regex);
  for (const slug of Object.keys(titles)) {
    for (const lang of langs) assert(matcher.test('/' + lang + '/' + slug));
    assert(manifest.staticRoutes.some(route => route.page === '/' + slug));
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

for (const [tool, values, result] of [
  ['ctr-calculator', ['1000', '10'], '1.00%'],
  ['thumbnail-preview', [null, 'blob:local-preview', true], 'blob:local-preview'],
]) {
  test(tool + ' shows contextual signup only after the embedded result, before FAQ', async () => {
    const page = await route.default({ params: { lang: 'es', tool }, searchParams: {} });
    const marker = `data-tool-result="${tool}"`;
    assert(!render(page, 'es').includes(marker));
    inputs = [...values];
    const html = render(page, 'es');
    const start = html.indexOf(marker);
    assert(html.includes(result) && html.indexOf(result) < start && start < html.indexOf('id="tool-faq"'));
    const block = html.slice(start, html.indexOf('</aside>', start));
    assert(block.includes('href="/signup?lang=es'));
    if (tool === 'ctr-calculator') {
      assert(block.includes('/es/title-analyzer') && block.includes('/es/thumbnail-preview'));
    }
    if (tool === 'thumbnail-preview') assert(block.includes('chromewebstore.google.com'));
  });
}

for (const lang of langs) {
  for (const source of ['landing', 'title-analyzer']) {
    test(`${source} in ${lang}: submit a draft, show three titles, then invite once`, async context => {
      const { t } = load('lib/i18n');
      const topic = 'x'.repeat(200);
      const titles = ['A'.repeat(100), 'B'.repeat(100), 'C'.repeat(100)];
      const landing = source === 'landing';
      const utm = { utm_source: 'youtube', utm_content: 'A & B', unrelated: 'private' };
      const page = landing ? React.createElement(load('components/LandingHeroDemo').default, { lang })
        : await route.default({ params: { lang, tool: source }, searchParams: utm });
      function draw(draft = topic) {
        inputs = [draft];
        const html = render(page, lang);
        for (const effect of trial.effects) effect();
        return html;
      }

      trial.state = 'idle';
      trial.topics = [];
      trial.events = [];
      const empty = draw('');
      assert.match(empty, /maxLength="200"[^>]+data-clarity-mask="true"/i);
      assert(!empty.includes('data-tool-result'));
      const short = draw('ab');
      assert(short.includes(t(lang, 'demoInvalid')));
      const before = draw();
      assert(before.includes(t(lang, landing ? 'demoShow' : 'demoAlternatives')));
      assert(!before.includes('data-tool-result') && !trial.click);
      assert(before.includes('[overflow-wrap:anywhere]'));
      if (!landing) assert(before.includes('/100') && before.includes('grid-cols-1'));

      const send = async response => {
        const fetch = context.mock.method(globalThis, 'fetch', async () => response);
        const old = globalThis.window;
        globalThis.window = { location: { search: '?' + new URLSearchParams(utm) } };
        try {
          await trial.submit({ preventDefault() {} });
        } finally {
          if (old === undefined) delete globalThis.window;
          else globalThis.window = old;
          fetch.mock.restore();
        }
        assert.equal(fetch.mock.callCount(), 1);
        const [path, request] = fetch.mock.calls[0].arguments;
        assert.equal(path, '/api/public/titles');
        assert.equal(request.method, 'POST');
        assert.equal(request.credentials, 'omit');
        assert.deepEqual(JSON.parse(request.body), { topic, lang });
        return draw();
      };
      const success = await send(Response.json({ titles }));
      const start = success.indexOf(`data-tool-result="${source}"`);
      assert(start > 0);
      if (!landing) assert(success.indexOf('/100') < start && start < success.indexOf('id="tool-faq"'));
      const block = success.slice(start, success.indexOf('</aside>', start));
      assert(titles.every(title => block.includes(title)));
      assert.equal(block.match(/href="\/signup/g)?.length, 1);
      assert(block.includes(`href="/signup?lang=${lang}&amp;utm_source=youtube&amp;`));
      assert(block.includes('utm_content=A+%26+B'));
      assert(!block.includes('private') && !block.includes(topic));
      assert.deepEqual(trial.topics, []);
      trial.click();
      assert.deepEqual(trial.topics, [topic]);
      assert.deepEqual(trial.events, ['title_trial_used', 'title_result_shown', 'title_signup_clicked'].map(e => [e, source]));

      for (const [status, message] of [[503, 'demoError'], [200, 'demoError'], [429, 'demoLimit']]) {
        trial.events = [];
        const fallback = await send(Response.json({ titles: ['partial'] }, { status }));
        assert(fallback.includes(t(lang, message)));
        assert(fallback.includes(t(lang, 'generationExamples')));
        assert.equal(fallback.match(/<li [^>]*dir="auto"/g)?.length, 3);
        assert(!trial.click);
        assert.deepEqual(trial.events, [['title_trial_used', source]]);
      }
      trial.state = 'idle';
    });
  }
}

test('campaign survives signup, store, low CTR, niche and full-tool links', async () => {
  const utm = { utm_source: 'youtube', utm_medium: 'shorts', utm_campaign: 'A & B', utm_content: 'id+1' };
  const destinations = new Set();
  for (const tool of Object.keys(titles)) {
    const page = await route.default({ params: { lang: 'es', tool },
      searchParams: { ...utm, niche: 'cocina', unrelated: 'private' } });
    if (tool === 'ctr-calculator') inputs = ['100', '1'];
    if (tool === 'thumbnail-preview') inputs = [null, 'blob:preview', true];
    if (tool === 'title-analyzer') inputs = ['Mi vídeo'];
    const html = render(page, 'es');
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      const url = new URL(href.replaceAll('&amp;', '&'), origin);
      if (!['/signup', '/generate', '/thumbnail-preview', '/best-time'].includes(url.pathname)
          && !url.pathname.startsWith('/es/') && url.hostname !== 'chromewebstore.google.com') continue;
      destinations.add(url.pathname);
      for (const [k,v] of Object.entries(utm)) assert.deepEqual(url.searchParams.getAll(k), [v], href);
      assert(!url.searchParams.has('unrelated'));
    }
  }
  for (const path of ['/signup', '/generate', '/thumbnail-preview', '/best-time']) assert(destinations.has(path));
  assert([...destinations].some(path => path.startsWith('/detail/')));
});

for (const lang of ['en', 'es']) {
  test('/features/seo-score renders a public form and defers attributed signup in ' + lang, async () => {
    headers = new Headers({ 'x-ytv-render-language': lang });
    featureSegment = 'seo-score';
    try {
      const page = load('app/features/seo-score/page');
      const layout = load('app/features/layout').default;
      const children = await page.default({ searchParams: Promise.resolve({ utm_content: 'pizza', utm_source: 'youtube' }) });
      const tree = await layout({ children });
      const html = render(tree, lang);
      const title = lang === 'es' ? 'Analizador SEO de YouTube' : 'YouTube SEO Checker';
      assert((await page.generateMetadata()).title.includes(title));
      assert.match(html, new RegExp('<h1[^>]*>' + title + '</h1>'));
      assert.match(html, lang === 'es' ? /No comprueba su posición/ : /does not check your position/);
      assert.match(html, /<form[^>]*>.*<input[^>]*aria-label=.*<button type="submit".*<\/form>/s);
      assert.doesNotMatch(html, /href="\/signup/);
      const result = { videoId: 'example', title: 'Example', score: 73, checklist: [] };
      inputs = ['https://youtu.be/example', false, result, '', result.videoId];
      const scored = render(tree, lang);
      assert.match(scored, />73<.*data-tool-result="seo-score".*href="\/signup\?[^"]*utm_source=youtube[^"]*utm_content=pizza/s);
    } finally {
      inputs = [];
      featureSegment = null;
    }
  });
}

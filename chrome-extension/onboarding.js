'use strict';

const extensionGuide = (() => {
  if (location.hostname === 'studio.youtube.com') return;
  const welcome = location.origin === 'https://ytubviral.com';
  let box, step, revision = 0, card, observer;
  const text = (key, fallback) => extensionLocale.text(key, fallback);
  const advance = (name, completed = true) => chrome.runtime.sendMessage({
    type: 'GUIDE_STEP', step: name, completed,
  }).catch(() => false);

  function button(label, click) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', click);
    box.append(b);
  }

  function show(name, number, message) {
    box = document.createElement('aside');
    box.className = 'ytv-guide';
    const title = document.createElement('strong'), detail = document.createElement('p');
    title.textContent = 'YTubViral · ' + number + '/4';
    detail.textContent = message;
    box.append(title, detail);
    if (name === 'welcome') button(text('guideOpen', 'Open YouTube'), async () => {
      if (await advance(name)) location.assign('https://www.youtube.com/');
    });
    button(text('guideSkip', 'Skip guide'), () => void advance(name, false));
    document.body.append(box);
  }

  function observe() {
    observer?.disconnect();
    if (step !== 'seo' || !card?.node?.isConnected || document.hidden) return;
    const { node, current } = card;
    observer = new IntersectionObserver(entries => {
      if (step === 'seo' && !document.hidden && entries.some(e => e.isIntersecting) && current()) {
        observer.disconnect();
        void advance('seo');
      }
    });
    observer.observe(node);
  }

  async function page() {
    const attempt = ++revision;
    const { ytv_guide: state } = await chrome.storage.local.get('ytv_guide');
    if (attempt !== revision) return;
    box?.remove();
    observer?.disconnect();
    step = state?.step;
    if (!step || document.hidden) return;
    if (welcome) {
      if (step !== 'welcome' || location.pathname !== '/extension' ||
          new URL(location.href).searchParams.get('install_ref') !== state.ref) return;
      extensionLocale.activate(await extensionLocale.catalogs(extensionLocale.browser()));
      if (attempt === revision) show(step, 1, text('guideWelcome', 'Welcome! See your first SEO score and try the video comparator.'));
      return;
    }
    const video = getPageType() === 'video' && getVideoId();
    if (step === 'video' && video) {
      await advance('video');
    } else if (step === 'video' || (step === 'seo' && !video)) {
      show(step, 2, text('guideVideo', 'Open a YouTube video to see its SEO card.'));
    } else if (step === 'seo') {
      show(step, 3, text('guideSeo', 'Check the SEO score in the YTubViral panel. If unavailable, try another video.'));
      if (!shellState.open || shellState.tab !== 'page') openShell('page');
      observe();
    } else if (step === 'comparator') {
      show(step, 4, text('guideCompare', 'Click Compare on a thumbnail. Compare 2 videos for free or up to 10 with Pro.'));
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.ytv_guide) void page();
  });
  document.addEventListener('visibilitychange', () => {
    if (step && !document.hidden) void page();
  });
  if (welcome) void page();
  return {
    page,
    score(node, current) { card = { node, current }; observe(); },
    compared() { if (step === 'comparator') void advance('comparator'); },
  };
})();

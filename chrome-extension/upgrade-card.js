'use strict';

const extensionUpgradeCard = (() => {
  const enabled = false;
  const feature = 'daily-ideas';
  const copy = {
    'daily-ideas': {
      es: 'Si usas las ideas diarias para planificar tu canal, compara lo que incluye cada plan.',
      en: 'If you use daily ideas to plan your channel, compare what each plan includes.',
    },
    'video-batch': {
      es: 'Si usas las métricas de vídeo para elegir qué publicar, compara lo que incluye cada plan.',
      en: 'If you use video metrics to decide what to publish, compare what each plan includes.',
    },
  };

  function mount(container, user, lang) {
    if (!enabled || user?.isPro !== false || !container?.isConnected || !Object.hasOwn(copy, feature)) return null;
    const doc = container.ownerDocument;
    const language = lang === 'en' ? 'en' : 'es';
    const card = doc.createElement('section');
    card.className = 'pop-block';

    const title = doc.createElement('strong');
    title.className = 'pop-block-title';
    title.textContent = language === 'en' ? 'YTubViral plans' : 'Planes de YTubViral';
    const description = doc.createElement('p');
    description.textContent = copy[feature][language];
    const link = doc.createElement('a');
    link.className = 'btn btn-outline btn-sm';
    const url = new URL('https://ytubviral.com/pricing');
    url.searchParams.set('utm_source', 'extension');
    url.searchParams.set('utm_medium', 'upgrade_card');
    url.searchParams.set('utm_content', feature);
    link.href = url.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = language === 'en' ? 'Compare plans' : 'Comparar planes';

    card.append(title, description, link);
    container.append(card);
    extensionUpgradeTracking.observe(link, feature);
    return card;
  }

  return Object.freeze({ mount });
})();

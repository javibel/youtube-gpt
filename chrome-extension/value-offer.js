'use strict';

const extensionValueOffer = (() => {
  const attempted = new WeakSet();

  async function mount(wins, result, lang, isVisible, send) {
    if (!wins?.isConnected || !isVisible() || attempted.has(wins)
        || result?.mode !== 'authenticated' || result.isPro !== false || result.score == null) return;
    attempted.add(wins);
    const moment = 'seo_quick_wins';
    const request = { moment, lang };
    const offer = await send({ type: 'CLAIM_VALUE_OFFER', ...request }).catch(() => null);
    const ref = offer?.ref;
    if (!ref) return;
    const update = event => send({ type: 'UPDATE_VALUE_OFFER', ...request, ref, event }).catch(() => {});
    if (!wins.isConnected || !isVisible()) {
      await update('release');
      attempted.delete(wins);
      return;
    }

    const doc = wins.ownerDocument;
    const text = (key, fallback) => extensionLocale.text(key, fallback);
    const card = doc.createElement('section');
    card.className = 'ytv-shell-cta ytv-value-offer';
    const title = doc.createElement('strong');
    title.textContent = text('valueOfferTitle', 'Go further with Pro');
    const description = doc.createElement('p');
    description.textContent = text('valueOfferSeo', 'Explore advanced video metrics without the Free day limit and get in-depth channel analysis.');
    const link = doc.createElement('a');
    link.className = 'ytv-btn ytv-btn-dark ytv-btn-sm';
    link.href = extensionLocale.webUrl('/pricing?checkout=monthly&utm_source=extension&utm_campaign=value_moment#pricing-pro', lang);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = offer.trialEligible
      ? text('tryPro', 'Try Pro free for 7 days') : text('valueOfferCta', 'See the Pro plan');
    link.addEventListener('click', () => void update('value_offer_clicked'));
    link.addEventListener('auxclick', event => { if (event.button === 1) void update('value_offer_clicked'); });
    const dismiss = doc.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'ytv-btn ytv-btn-dark ytv-btn-sm';
    dismiss.textContent = '×';
    dismiss.setAttribute('aria-label', text('valueOfferDismiss', 'Dismiss Pro offer'));
    dismiss.addEventListener('click', () => {
      card.remove();
      void update('value_offer_dismissed');
    });
    card.append(title, description, link, dismiss);
    wins.after(card);
    void update('value_offer_shown');

    void send({ type: 'GET_FOUNDER_OFFER', lang }).then(founderOffer => {
      if (!card.isConnected || founderOffer?.active !== true || !founderOffer.monthlyLabel) return;
      const founder = doc.createElement('p');
      founder.textContent = founderOffer.monthlyLabel;
      card.insertBefore(founder, link);
    }).catch(() => {});
  }

  return Object.freeze({ mount });
})();

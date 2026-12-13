'use strict';

const extensionValueOffer = (() => {
  const attempted = new WeakSet();

  function eligible(moment, data) {
    if (moment === 'popup') return !!data?.id && data.isPro === false;
    if (moment === 'seo_card') return data?.mode === 'authenticated' && data.isPro === false && data.score != null;
    if (moment === 'daily_ideas') return data?.batchState === 'available' && data.channelConnected === true
      && Array.isArray(data.ideas) && data.ideas.length > 0;
    return moment === 'video_batch' && data?.mode === 'authenticated' && Array.isArray(data.videos)
      && (data.extensionQuota?.remainingDays <= 2 || data.videos.some(v => Number.isFinite(v.vph) || Number.isFinite(v.engagement)));
  }

  async function mount(wins, result, lang, isVisible, send, moment = 'seo_card') {
    const attempt = moment === 'seo_card' ? wins : result;
    if (!wins?.isConnected || !isVisible() || (moment !== 'popup' && attempted.has(attempt)) || !eligible(moment, result)) return;
    attempted.add(attempt);
    const request = { moment, lang };
    const offer = await send({ type: 'CLAIM_VALUE_OFFER', ...request }).catch(() => null);
    const ref = offer?.ref;
    if (!ref) { attempted.delete(attempt); return; }
    const update = event => send({ type: 'UPDATE_VALUE_OFFER', ...request, ref, event }).catch(() => {});
    const prices = await send({ type: 'GET_FOUNDER_OFFER', lang }).catch(() => null);
    if (!wins.isConnected || !isVisible()) {
      await update('release');
      attempted.delete(attempt);
      return;
    }

    const doc = wins.ownerDocument;
    const text = (key, fallback) => extensionLocale.text(key, fallback);
    const card = doc.createElement('section');
    card.className = 'pop-block ytv-shell-cta ytv-value-offer';
    const title = doc.createElement('strong');
    title.textContent = text('valueOfferTitle', 'Go further with Pro');
    const description = doc.createElement('p');
    description.textContent = moment === 'popup' ? text('popupBenefits', 'Unlock Coach video plans, daily ideas and advanced metrics without Free day limits.')
      : moment === 'video_batch' ? text('valueOfferBatch', 'Compare views per hour and engagement with fresh metrics beyond the Free day limit.')
      : moment === 'daily_ideas' ? text('valueOfferIdeas', 'Get new ideas for your channel even after you use all your Free days.')
      : text('valueOfferSeo', 'Explore advanced video metrics without the Free day limit and get in-depth channel analysis.');
    const link = doc.createElement('a');
    link.className = 'btn btn-outline btn-sm ytv-btn ytv-btn-dark ytv-btn-sm';
    link.href = extensionLocale.webUrl('/pricing?checkout=monthly&utm_source=extension&utm_campaign=value_moment&utm_content=' + moment + '#pricing-pro', lang);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = offer.trialEligible
      ? text('tryPro', 'Try Pro free for 7 days') : text('valueOfferCta', 'See the Pro plan');
    const price = prices?.active === true && prices.monthlyLabel || prices?.regularPrice;
    let busy = false;
    link.addEventListener('click', async event => {
      if (!price || !event) return void update('value_offer_clicked');
      event.preventDefault();
      if (busy) return;
      busy = true;
      void update('value_offer_clicked');
      try {
        const result = await send({ type: 'VALUE_CHECKOUT', ...request, ref });
        if (!result?.opened) throw Error('checkout_unconfirmed');
      } catch { window.open(link.href, '_blank', 'noopener,noreferrer'); }
      finally { busy = false; }
    });
    link.addEventListener('auxclick', event => { if (event.button === 1) void update('value_offer_clicked'); });
    const dismiss = doc.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'btn btn-outline btn-sm ytv-btn ytv-btn-dark ytv-btn-sm';
    dismiss.textContent = '×';
    dismiss.setAttribute('aria-label', text('valueOfferDismiss', 'Dismiss Pro offer'));
    dismiss.addEventListener('click', () => {
      card.remove();
      void update('value_offer_dismissed');
    });
    card.append(title, description);
    if (price) {
      const rate = doc.createElement('p'), terms = doc.createElement('p');
      rate.textContent = prices.active ? price : extensionLocale.text('monthlyPrice', '{price}/month', { price });
      terms.textContent = (offer.trialEligible ? text('proTrial', '7 days free. Cancel before day 7 to avoid charges.') + ' ' : '')
        + text('proRenew', 'Renews monthly. Cancel anytime.');
      card.append(rate, terms);
      if (moment === 'popup' || !offer.trialEligible) link.textContent = text('proStart', 'Try Pro');
    } else link.textContent = text('valueOfferCta', 'See the Pro plan');
    card.append(link, dismiss);
    if (moment === 'popup' && [offer.quota?.ideas, offer.quota?.videos].every(n => Number.isInteger(n) && n >= 0)) {
      const quota = doc.createElement('p');
      quota.textContent = extensionLocale.text('popupRemaining', 'Days left this month · Ideas {ideas} · Metrics {videos}', offer.quota);
      card.insertBefore(quota, link);
    }
    card.setAttribute('data-offer-moment', moment);
    if (moment === 'video_batch') wins.before(card);
    else if (moment === 'daily_ideas' || moment === 'popup') wins.append(card);
    else wins.after(card);
    void update('value_offer_shown');

    return card;
  }

  return Object.freeze({ mount });
})();

'use strict';

const extensionUpgradeCard = (() => {
  function mount(container, quota, feature, lang, send) {
    if (!container?.isConnected || !quota || quota.remainingDays > 2
      || !['daily-ideas', 'video-batch'].includes(feature)) return null;
    const en = lang !== 'es', doc = container.ownerDocument;
    const text = (key, es, english, values) => typeof extensionLocale === 'undefined'
      ? (en ? english : es).replace(/\{(\w+)\}/g, (original, name) => String(values?.[name] ?? original))
      : extensionLocale.text(key, english, values);
    const card = doc.createElement('section');
    card.className = 'pop-block ytv-shell-cta';
    card.dataset.extensionQuota = feature;
    const title = doc.createElement('strong');
    title.className = 'pop-block-title';
    title.textContent = feature === 'daily-ideas' ? text('dailyIdeas', 'Ideas diarias', 'Daily ideas')
      : text('advancedMetrics', 'Métricas avanzadas de vídeo', 'Advanced video metrics');
    const description = doc.createElement('p');
    const date = quota.resetsAt.slice(0, 10) + ' UTC';
    description.textContent = quota.blocked ? text('quotaBlocked',
      'Usaste tus días Free de resultados nuevos. Puedes ver los resultados guardados. Se renueva el {date}.',
      'You used your Free days for new results. Saved results are still available. Resets on {date}.', { date })
      : text('quotaLeft', 'Días Free de resultados nuevos que quedan este mes: {days}. Se renueva el {date}.',
        'Free days left for new results this month: {days}. Resets on {date}.', { date, days: quota.remainingDays });
    card.append(title, description);
    function addUpgradeButton() {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-outline btn-sm ytv-btn ytv-btn-red ytv-btn-sm';
      button.textContent = quota.trialEligible ? text('tryPro', 'Prueba Pro 7 días gratis, sin tarjeta', 'Try Pro free for 7 days, no card required')
        : text('upgradePro', 'Pásate a Pro', 'Upgrade to Pro');
      const error = doc.createElement('p');
      error.setAttribute('role', 'alert');
      button.addEventListener('click', async () => {
        if (button.disabled) return;
        button.disabled = true;
        error.textContent = '';
        if (typeof extensionUpgradeTracking !== 'undefined') extensionUpgradeTracking.record('upgrade_clicked', feature);
        try {
          const reply = await send({ type: 'QUOTA_CHECKOUT', lang: en ? 'en' : 'es' });
          if (reply?.opened !== true) throw Error('Checkout unavailable');
        } catch {
          error.textContent = text('checkoutError', 'No se pudo abrir Stripe. Inténtalo en unos minutos.', 'Could not open Stripe. Try again in a few minutes.');
        } finally { button.disabled = false; }
      });
      card.append(button, error);
      return button;
    }
    const exhausted = quota.remainingDays === 0;
    let button = exhausted ? addUpgradeButton() : null;
    function addInviteLink() {
      const invite = doc.createElement('a');
      const target = 'https://ytubviral.com/dashboard?invite=1#invite-creator';
      invite.href = typeof extensionLocale === 'undefined' ? target : extensionLocale.webUrl(target, lang);
      invite.target = '_blank';
      invite.rel = 'noopener noreferrer';
      invite.className = 'btn btn-outline btn-sm ytv-btn ytv-btn-sm';
      invite.textContent = text('inviteBonus', 'O invita a un creador y gana 6 días más', 'Or invite a creator and earn 6 extra days');
      const recordInvite = () => {
        if (typeof extensionUpgradeTracking !== 'undefined') extensionUpgradeTracking.record('invite_clicked', feature);
      };
      invite.addEventListener('click', recordInvite);
      invite.addEventListener('auxclick', event => { if (event.button === 1) recordInvite(); });
      const terms = doc.createElement('p');
      terms.textContent = text('inviteTerms', 'Por invitación verificada, hasta 30 días extra al mes.', 'Per verified invite, up to 30 extra days per month.');
      card.append(invite, terms);
    }
    container.append(card);
    void Promise.resolve().then(() => send({ type: 'GET_FOUNDER_OFFER', lang })).then(offer => {
      if (!card.isConnected) return;
      if (exhausted && offer?.creatorReferralsEnabled === true) addInviteLink();
      if (offer?.active !== true || !offer.monthlyLabel) return;
      button ??= addUpgradeButton();
      const founder = doc.createElement('p');
      founder.textContent = offer.monthlyLabel;
      card.insertBefore(founder, button);
    }).catch(() => {});
    return card;
  }

  return Object.freeze({ mount });
})();

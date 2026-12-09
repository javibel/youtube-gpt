'use strict';

const extensionUpgradeCard = (() => {
  function mount(container, quota, feature, lang, send) {
    if (!container?.isConnected || !quota || quota.remainingDays > 2
      || !['daily-ideas', 'video-batch'].includes(feature)) return null;
    const en = lang === 'en', doc = container.ownerDocument;
    const card = doc.createElement('section');
    card.className = 'pop-block ytv-shell-cta';
    card.dataset.extensionQuota = feature;
    const title = doc.createElement('strong');
    title.className = 'pop-block-title';
    title.textContent = feature === 'daily-ideas' ? (en ? 'Daily ideas' : 'Ideas diarias') : (en ? 'Advanced video metrics' : 'Métricas avanzadas de vídeo');
    const description = doc.createElement('p');
    const date = quota.resetsAt.slice(0, 10) + ' UTC';
    if (quota.blocked) {
      description.textContent = en ? 'You used your Free days for new results. Saved results are still available. Resets on ' + date + '.'
        : 'Usaste tus días Free de resultados nuevos. Puedes ver los resultados guardados. Se renueva el ' + date + '.';
    } else {
      description.textContent = en ? 'Free days left for new results this month: ' + quota.remainingDays + '. Resets on ' + date + '.'
        : 'Días Free de resultados nuevos que quedan este mes: ' + quota.remainingDays + '. Se renueva el ' + date + '.';
    }
    card.append(title, description);
    function addUpgradeButton() {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-outline btn-sm ytv-btn ytv-btn-red ytv-btn-sm';
      button.textContent = quota.trialEligible ? (en ? 'Try Pro free for 7 days' : 'Prueba Pro 7 días gratis')
        : (en ? 'Upgrade to Pro' : 'Pásate a Pro');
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
          error.textContent = en ? 'Could not open Stripe. Try again in a few minutes.' : 'No se pudo abrir Stripe. Inténtalo en unos minutos.';
        } finally { button.disabled = false; }
      });
      card.append(button, error);
      return button;
    }
    const exhausted = quota.remainingDays === 0;
    let button = exhausted ? addUpgradeButton() : null;
    function addInviteLink() {
      const invite = doc.createElement('a');
      invite.href = 'https://ytubviral.com/dashboard?invite=1#invite-creator';
      invite.target = '_blank';
      invite.rel = 'noopener noreferrer';
      invite.className = 'btn btn-outline btn-sm ytv-btn ytv-btn-sm';
      invite.textContent = en ? 'Or invite a creator and earn 6 extra days' : 'O invita a un creador y gana 6 días más';
      const recordInvite = () => {
        if (typeof extensionUpgradeTracking !== 'undefined') extensionUpgradeTracking.record('invite_clicked', feature);
      };
      invite.addEventListener('click', recordInvite);
      invite.addEventListener('auxclick', event => { if (event.button === 1) recordInvite(); });
      const terms = doc.createElement('p');
      terms.textContent = en ? 'Per verified invite, up to 30 extra days per month.' : 'Por invitación verificada, hasta 30 días extra al mes.';
      card.append(invite, terms);
    }
    container.append(card);
    void Promise.resolve().then(() => send({ type: 'GET_FOUNDER_OFFER', lang: en ? 'en' : 'es' })).then(offer => {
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

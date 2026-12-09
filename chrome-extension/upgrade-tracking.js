'use strict';

const extensionUpgradeTracking = (() => {
  const enabled = false;
  const bound = new WeakSet();

  function record(event, feature, ref) {
    try {
      chrome.runtime.sendMessage({ type: 'TRACK_UPGRADE', event, feature, ref }, () => {
        void chrome.runtime.lastError;
      });
    } catch { /* Navigation works even if the worker has been retired. */ }
  }

  function observe(anchor, feature) {
    if (!enabled || !anchor?.isConnected || bound.has(anchor)) return;
    try {
      const url = new URL(anchor.href);
      if (url.origin !== 'https://ytubviral.com' || url.pathname !== '/pricing') return;
      const ref = crypto.randomUUID();
      url.searchParams.set('utm_content', feature);
      url.searchParams.set('ytv_funnel', ref);
      anchor.href = url.href;
      bound.add(anchor);

      anchor.addEventListener('click', () => record('upgrade_clicked', feature, ref));
      anchor.addEventListener('auxclick', event => { if (event.button === 1) record('upgrade_clicked', feature, ref); });
      record('upgrade_shown', feature, ref);
    } catch {
      // Analytics cannot block painting a panel.
    }
  }

  return Object.freeze({ observe, record });
})();

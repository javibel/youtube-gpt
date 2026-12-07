'use strict';

const extensionUpgradeTracking = (() => {
  const enabled = false;
  const bound = new WeakSet();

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

      function record(event) {
        try {
          chrome.runtime.sendMessage({ type: 'TRACK_UPGRADE', event, feature, ref }, () => {
            void chrome.runtime.lastError;
          });
        } catch {
          // Navigation works even if the worker has been retired.
        }
      }

      anchor.addEventListener('click', () => record('upgrade_clicked'));
      anchor.addEventListener('auxclick', event => { if (event.button === 1) record('upgrade_clicked'); });
      record('upgrade_shown');
    } catch {
      // Analytics cannot block painting a panel.
    }
  }

  return Object.freeze({ observe });
})();

'use strict';

const extensionReviewPrompt = (() => {
  const reviewsURL = 'https://chromewebstore.google.com/detail/ytubviral-para-youtube/gkjecjfhdmfbhhcemcjdkjkcdbljkcfh/reviews';

  function mount(container, lang) {
    const doc = container.ownerDocument;
    const text = (key, es, en) => typeof extensionLocale === 'undefined'
      ? (lang === 'es' ? es : en) : extensionLocale.text(key, en);
    const notice = doc.createElement('div');
    notice.dataset.ytvReviewPrompt = '';
    notice.style.cssText = 'padding:8px 10px;border:1px solid rgba(232,77,91,.3);border-radius:8px;font-size:12px;display:flex;align-items:center;gap:8px;line-height:1.3';

    const message = doc.createElement('span');
    message.style.flex = '1';
    message.textContent = text('reviewRequest', '¿Te está siendo útil YTubViral? Una reseña en la Chrome Web Store nos ayuda mucho.',
      'Finding YTubViral useful? A review on the Chrome Web Store helps us a lot.');

    const link = doc.createElement('a');
    link.href = reviewsURL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = text('leaveReview', 'Dejar reseña', 'Leave a review');

    const close = doc.createElement('button');
    close.type = 'button';
    close.style.cssText = 'background:none;border:0;color:inherit;cursor:pointer;padding:4px';
    close.setAttribute('aria-label', text('dismiss', 'Cerrar', 'Dismiss'));
    close.textContent = '×';
    close.addEventListener('click', () => notice.remove());
    notice.append(message, link, close);
    container.append(notice);
    return notice;
  }

  return Object.freeze({ mount });
})();

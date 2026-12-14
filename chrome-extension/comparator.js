'use strict';

const extensionComparator = (() => {
  const ids = new Set();
  let panel, table, offer, user, limited, sort = 'vph', direction = -1;
  const text = (key, fallback) => extensionLocale.text(key, fallback);
  const event = name => sendMsg({ type: 'TRACK_COMPARATOR', event: name, lang: uiLanguage }).catch(() => {});

  // Partition before sorting. Never reveal a locked metric through ranking or markup.
  function rows(videos, pro, key, order) {
    const limit = pro === true ? 10 : 2;
    const visible = videos.slice(0, limit).sort((a, b) => {
      if (a[key] == null || b[key] == null) return Number(a[key] == null) - Number(b[key] == null);
      return order * (a[key] - b[key]);
    });
    return visible.concat(videos.slice(limit, 10).map(({ videoId, title }) => ({ videoId, title, locked: true })));
  }

  function button(label, action) {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = label;
    el.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      action();
    });
    return el;
  }

  function sync(picks = document.querySelectorAll('.ytv-pick')) {
    picks.forEach(el => {
      const active = ids.has(el.dataset.video);
      el.setAttribute('aria-pressed', String(active));
      el.textContent = (active ? '✓ ' : '+ ') + text('compare', 'Compare');
      el.disabled = !active && ids.size >= 10;
    });
  }

  function render() {
    for (const id of ids) if (!readVphCache(id)) ids.delete(id);
    sync();
    const videos = Array.from(ids, readVphCache);
    if (!videos.length) {
      ids.clear();
      panel?.remove();
      panel = user = offer = limited = undefined;
      return;
    }
    table.replaceChildren();
    const head = table.createTHead().insertRow();
    head.insertCell().textContent = text('compare', 'Compare') + ' · ' + videos.length + '/10';
    for (const [key, label] of [['vph', text('compareAvg', 'Avg VPH')], ['engagement', text('engagement', 'Engagement')], ['ageHours', text('compareAge', 'Age (h)')]]) {
      head.insertCell().append(button(label + (sort === key ? direction > 0 ? ' ↑' : ' ↓' : ' ↕'), () => {
        direction = sort === key ? -direction : -1;
        sort = key;
        render();
      }));
    }
    head.insertCell().append(button(text('close', 'Close'), clear));
    const body = table.createTBody();
    for (const v of rows(videos, user?.isPro, sort, direction)) {
      const tr = body.insertRow();
      const title = tr.insertCell();
      title.textContent = v.title || v.videoId;
      title.title = title.textContent + (v.observedAt ? ' · ' + v.observedAt : '');
      for (const key of ['vph', 'engagement', 'ageHours']) {
        const cell = tr.insertCell();
        if (v.locked) {
          cell.textContent = 'Pro';
          cell.className = 'ytv-locked';
        } else cell.textContent = v[key] == null ? '—' : v[key].toLocaleString(uiLanguage) + (key === 'engagement' ? '%' : '');
      }
      tr.insertCell().append(button(text('compareRemove', 'Remove'), () => toggle(v.videoId)));
    }
    if (videos.length <= 2 || user?.isPro === true) {
      offer?.remove();
      offer = undefined;
    } else if (!offer && user !== undefined) {
      if (!limited) void event('comparator_limit_hit');
      limited = true;
      const slot = offer = document.createElement('div');
      panel.append(slot);
      const fallback = document.createElement('a');
      fallback.href = extensionLocale.webUrl('/pricing?checkout=monthly&utm_source=extension&utm_campaign=value_moment&utm_content=comparator#pricing-pro', uiLanguage);
      fallback.target = '_blank';
      fallback.rel = 'noopener noreferrer';
      fallback.textContent = text('compareLimit', 'Free shows 2 videos. Compare up to 10 with Pro.');
      slot.append(fallback);
      void extensionValueOffer.mount(slot, user, uiLanguage, () => slot.isConnected && !document.hidden, sendMsg, 'comparator')
        .then(card => { if (card) fallback.remove(); });
    }
  }

  function clear() { ids.clear(); render(); }

  function toggle(id) {
    if (!ids.delete(id)) {
      if (ids.size >= 10 || !readVphCache(id)) return;
      ids.add(id);
    }
    if (!panel) {
      const current = panel = document.createElement('section');
      panel.className = 'ytv-compare';
      table = document.createElement('table');
      const note = document.createElement('p');
      note.textContent = text('compareNote', 'Lifetime views per hour, not current speed. — = unavailable.');
      panel.append(table, note);
      document.body.append(panel);
      void event('comparator_opened');
      if (typeof extensionGuide !== 'undefined') extensionGuide.compared();
      void sendMsg({ type: 'GET_USER' }).catch(() => null).then(result => {
        if (current === panel) { user = result || null; render(); }
      });
    }
    render();
  }

  function attach(thumb, id) {
    const prior = thumb.querySelector('.ytv-pick');
    if (prior?.dataset.video === id) return;
    prior?.remove();
    const pick = button('', () => {
      if (extractVideoIdFromThumb(thumb) === id) toggle(id);
    });
    pick.className = 'ytv-pick';
    pick.dataset.video = id;
    thumb.append(pick);
    sync([pick]);
  }

  function expire(id) {
    document.querySelectorAll('.ytv-pick').forEach(el => { if (el.dataset.video === id) el.remove(); });
    if (ids.delete(id)) render();
  }

  function reset() {
    document.querySelectorAll('.ytv-pick').forEach(el => el.remove());
    clear();
  }
  return { attach, expire, reset, rows };
})();

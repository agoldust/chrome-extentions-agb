// SyncBrain Words - content script.
// Select a word -> a compact card opens at once and fills in progressively.
(() => {
  if (window.__slbLoaded) return;
  window.__slbLoaded = true;

  const MAX_LEN = 200;
  const MAX_WORDS = 40;
  const LATIN = /[A-Za-zÄÖÜäöüß]/;
  let enabled = true;
  let host = null;
  let root = null;
  let panel = null;
  let port = null;
  const els = {};
  const detailPorts = new Set();
  const state = { trLines: {}, range: null, fx: 0, fy: 0, first: null, last: null, all: null, audio: '', text: '', lang: '', resLang: '', x: 0, my: 0, rows: [], antRows: [] };

  try {
    chrome.storage.local.get('enabled').then((r) => { enabled = r.enabled !== false; });
    chrome.storage.onChanged.addListener((c) => {
      if (c.enabled) {
        enabled = c.enabled.newValue !== false;
        if (!enabled) closePanel();
      }
    });
  } catch {}

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .panel {
      position: fixed; display: none; width: 470px; max-width: calc(100vw - 16px);
      max-height: 70vh; overflow: auto; padding: 12px 14px 10px;
      background: #fff; color: #111827; border: 1px solid #e5e7eb; border-radius: 12px;
      box-shadow: 0 12px 34px rgba(15,23,42,.28);
      font: 13px/1.45 "Segoe UI", system-ui, -apple-system, sans-serif;
      direction: ltr; text-align: left; animation: pop .08s ease-out;
    }
    @keyframes pop { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
    .bar { display: flex; align-items: center; gap: 8px; }
    .word.long { font-size: 14px; font-weight: 600; line-height: 1.35; }
    .word { min-width: 0; flex: 1 1 auto; overflow-wrap: anywhere; font-size: 19px; font-weight: 700; letter-spacing: -.01em; }
    .phon { color: #6b7280; }
    .chips { margin-left: auto; display: flex; gap: 2px; background: #f3f4f6; border-radius: 7px; padding: 2px; }
    .chip { border: none; background: none; padding: 2px 8px; border-radius: 5px; font: 600 11px/1.5 inherit;
      color: #6b7280; cursor: pointer; }
    .chip.on { background: #4f46e5; color: #fff; }
    .icon { border: none; background: none; cursor: pointer; font-size: 15px; line-height: 1; color: #6b7280;
      padding: 4px; border-radius: 6px; }
    .icon:hover { background: #f3f4f6; }
    .fa { direction: rtl; text-align: right; margin-top: 6px; font-size: 18px; font-weight: 700; color: #4f46e5;
      font-family: Vazirmatn, "Segoe UI", Tahoma, sans-serif; min-height: 26px; }
    .faalts { direction: rtl; text-align: right; color: #4b5563; font-family: Vazirmatn, "Segoe UI", Tahoma, sans-serif; }
    .enline { margin-top: 4px; color: #374151; }
    .enline b { color: #0e7490; font-size: 11px; margin-right: 6px; }
    .defs .d { margin-top: 4px; color: #374151; }
    .defs .p { font-style: italic; color: #6b7280; margin-right: 6px; }
    .synh { display: flex; justify-content: space-between; margin: 12px 0 2px; font-size: 11px; font-weight: 700;
      text-transform: uppercase; letter-spacing: .05em; color: #6b7280; }
    .row { display: grid; grid-template-columns: 24px 110px 110px 1fr; gap: 8px; padding: 5px 0;
      border-top: 1px solid #f1f5f9; align-items: start; }
    .rspk { border: none; background: none; cursor: pointer; font-size: 13px; line-height: 1; padding: 2px;
      border-radius: 6px; color: #6b7280; }
    .rspk:hover { background: #eef2ff; }
    .syn { all: unset; cursor: pointer; font-weight: 600; color: #111827; }
    .syn:hover { color: #4f46e5; text-decoration: underline; }
    .syn small { display: block; font-weight: 400; font-size: 11px; color: #9ca3af; }
    .rfa { direction: rtl; text-align: right; font-weight: 600; color: #4f46e5;
      font-family: Vazirmatn, "Segoe UI", Tahoma, sans-serif; }
    .ren { color: #374151; }
    .muted { color: #9ca3af; }
    .err { direction: rtl; text-align: right; color: #b91c1c; margin-top: 8px; }
    .aih { margin: 12px 0 2px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em;
      color: #6b7280; display: flex; justify-content: space-between; }
    .ex { padding: 5px 0; border-top: 1px solid #f1f5f9; }
    .ex .s { color: #111827; }
    .ex .f { direction: rtl; text-align: right; color: #4f46e5; font-family: Vazirmatn, "Segoe UI", Tahoma, sans-serif; }
    .aierr { margin-top: 8px; color: #b45309; font-size: 11px; }
    .wire { position: fixed; left: 0; top: 0; width: 100vw; height: 100vh; pointer-events: none;
      overflow: visible; display: none; }
    .logo { width: 20px; height: 20px; border-radius: 5px; flex: none; }
    .brand { display: flex; align-items: center; justify-content: flex-end; gap: 5px; margin-top: 6px;
      font-size: 10.5px; color: #9ca3af; }
    .brand img { width: 12px; height: 12px; border-radius: 3px; }
    .detail { margin: 2px 0 8px 24px; padding: 8px 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; }
    .dfa { direction: rtl; text-align: right; font-weight: 700; color: #4f46e5; min-height: 20px;
      font-family: Vazirmatn, "Segoe UI", Tahoma, sans-serif; }
    .dalts { direction: rtl; text-align: right; color: #4b5563; font-family: Vazirmatn, "Segoe UI", Tahoma, sans-serif; }
    .den { margin-top: 3px; color: #374151; }
    .den b { color: #0e7490; font-size: 11px; margin-right: 6px; }
    .dd { margin-top: 3px; color: #374151; font-size: 12px; }
    .dd i { color: #6b7280; margin-right: 5px; }
    .dbar { display: flex; align-items: center; gap: 8px; margin-top: 6px; color: #6b7280; }
    .dbar .link { all: unset; cursor: pointer; margin-left: auto; font-size: 11px; color: #4f46e5; }
    .dbar .link:hover { text-decoration: underline; }
    .foot { margin-top: 8px; font-size: 10.5px; color: #9ca3af; }
    .sk { color: transparent !important; border-radius: 4px; min-height: 1em;
      background: linear-gradient(90deg, #eef2f7 25%, #e2e8f0 37%, #eef2f7 63%); background-size: 400% 100%;
      animation: sh 1.2s ease infinite; }
    @keyframes sh { 0% { background-position: 100% 0; } 100% { background-position: 0 0; } }
    @media (prefers-color-scheme: dark) {
      .panel { background: #1e293b; color: #f1f5f9; border-color: #334155; }
      .chips { background: #0f172a; } .icon:hover { background: #0f172a; }
      .fa, .rfa, .ex .f, .dfa { color: #a5b4fc; } .detail { background: #0f172a; border-color: #334155; } .den, .dd, .dalts { color: #cbd5e1; } .ex .s { color: #f1f5f9; } .ex { border-top-color: #334155; } .faalts, .enline, .ren, .defs .d { color: #cbd5e1; }
      .enline b { color: #67e8f9; } .row { border-top-color: #334155; } .syn { color: #f1f5f9; }
      .sk { background: linear-gradient(90deg, #334155 25%, #475569 37%, #334155 63%); background-size: 400% 100%; }
    }
  `;

  function h(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function ensureUi() {
    if (host) return;
    host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;z-index:2147483647;';
    root = host.attachShadow({ mode: 'closed' });
    const style = h('style');
    style.textContent = CSS;
    panel = h('div', 'panel');

    const bar = h('div', 'bar');
    const logo = h('img', 'logo');
    logo.src = chrome.runtime.getURL('icons/icon48.png');
    logo.title = 'SyncBrain Words';
    logo.alt = '';
    logo.addEventListener('error', () => logo.remove());
    els.word = h('span', 'word');
    els.phon = h('span', 'phon');
    els.chips = h('span', 'chips');
    for (const l of ['en', 'de']) {
      const b = h('button', 'chip', l.toUpperCase());
      b.dataset.l = l;
      b.title = 'Treat as ' + (l === 'en' ? 'English' : 'German');
      b.addEventListener('click', () => lookup(state.text, l));
      els.chips.append(b);
    }
    els.spk = h('button', 'icon', '🔊');
    els.spk.title = 'Pronounce (human recording when available)';
    els.spk.addEventListener('click', () => speak(state.text, state.audio));
    els.gear = h('button', 'icon', '⚙');
    els.gear.title = 'Settings';
    els.gear.addEventListener('click', () => {
      try { chrome.runtime.sendMessage({ type: 'openOptions' }); } catch {}
    });
    els.x = h('button', 'icon', '✕');
    els.x.addEventListener('click', closePanel);
    bar.append(logo, els.word, els.phon, els.chips, els.spk, els.gear, els.x);

    els.fa = h('div', 'fa');
    els.faAlts = h('div', 'faalts');
    els.en = h('div', 'enline');
    els.tr = h('div', 'trs');
    els.defs = h('div', 'defs');
    els.synh = h('div', 'synh');
    els.syns = h('div', 'syns');
    els.anth = h('div', 'synh');
    els.ants = h('div', 'syns');
    els.ai = h('div', 'ai');
    els.foot = h('div', 'foot');
    const brand = h('div', 'brand');
    const bi = h('img');
    bi.src = chrome.runtime.getURL('icons/icon48.png');
    bi.alt = '';
    bi.addEventListener('error', () => bi.remove());
    brand.append(bi, document.createTextNode('SyncBrain Words'));
    els.brand = brand;
    panel.append(bar, els.fa, els.faAlts, els.en, els.tr, els.defs, els.synh, els.syns, els.anth, els.ants, els.ai, els.foot, els.brand);
    const NS = 'http://www.w3.org/2000/svg';
    els.svg = document.createElementNS(NS, 'svg');
    els.svg.setAttribute('class', 'wire');
    els.path = document.createElementNS(NS, 'path');
    for (const [k, v] of Object.entries({ fill: 'none', stroke: '#6366f1', 'stroke-width': '1.8',
      'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) els.path.setAttribute(k, v);
    els.dot = document.createElementNS(NS, 'circle');
    els.dot.setAttribute('r', '3');
    els.dot.setAttribute('fill', '#6366f1');
    els.svg.append(els.path, els.dot);
    root.append(style, els.svg, panel);
    document.documentElement.appendChild(host);
    new ResizeObserver(fit).observe(panel);
  }

  const GAP = 24;

  // Rects of the selected text (first and last line), re-read from the saved range so they follow scrolling.
  function computeSel() {
    let rects = [];
    try {
      if (state.range) rects = Array.from(state.range.getClientRects()).filter((r) => r.width > 1 && r.height > 1);
    } catch {}
    if (!rects.length) {
      const fb = { left: state.fx - 24, right: state.fx + 24, top: state.fy - 8, bottom: state.fy + 6 };
      state.first = state.last = state.all = fb;
      return;
    }
    const span = (a) => ({
      left: Math.min(...a.map((r) => r.left)),
      right: Math.max(...a.map((r) => r.right)),
      top: Math.min(...a.map((r) => r.top)),
      bottom: Math.max(...a.map((r) => r.bottom)),
    });
    const first = rects[0];
    const last = rects[rects.length - 1];
    state.first = span(rects.filter((r) => Math.abs(r.top - first.top) < 4));
    state.last = span(rects.filter((r) => Math.abs(r.top - last.top) < 4));
    state.all = span(rects);
  }

  // A bracket under (or over) the selected word, with a wire from it to the card.
  function drawLink(side, left, w, top, hgt) {
    const r = side === 'above' ? state.first : state.last;
    const L = Math.max(0, r.left);
    const R = Math.min(window.innerWidth, r.right);
    const cx = (L + R) / 2;
    let d;
    let ex;
    let ey;
    if (side === 'below' || side === 'above') {
      const y0 = side === 'below' ? r.bottom + 1 : r.top - 1;
      const y1 = side === 'below' ? y0 + 6 : y0 - 6;
      ey = side === 'below' ? top : top + hgt;
      const ym = (y1 + ey) / 2;
      ex = Math.max(left + 16, Math.min(cx, left + w - 16));
      d = `M${L} ${y0} V${y1} H${R} V${y0} M${cx} ${y1} V${ym} H${ex} V${ey}`;
    } else {
      const y0 = r.bottom + 1;
      const y1 = y0 + 6;
      ey = Math.max(top + 14, Math.min(y1 + 12, top + hgt - 14));
      ex = side === 'right' ? left : left + w;
      d = `M${L} ${y0} V${y1} H${R} V${y0} M${cx} ${y1} V${ey} H${ex}`;
    }
    els.path.setAttribute('d', d);
    els.dot.setAttribute('cx', ex);
    els.dot.setAttribute('cy', ey);
    els.svg.style.display = 'block';
  }

  // The card never covers the selected word: below it, else to the right, else to the left, else above.
  function computePlacement(sel, vw, vh, hn, w) {
    const M = 8;
    const SIDE = 26;
    const { first, last, all } = sel;
    const availBelow = vh - M - (last.bottom + GAP);
    const availAbove = first.top - GAP - M;
    const wRight = vw - M - (all.right + SIDE);
    const wLeft = all.left - SIDE - M;
    const want = Math.min(hn, 360);
    let side;
    let width = w;
    if (availBelow >= want) side = 'below';
    else if (wRight >= w) side = 'right';
    else if (wLeft >= w) side = 'left';
    else if (availAbove >= want) side = 'above';
    else if (Math.max(availBelow, availAbove) >= 140) side = availBelow >= availAbove ? 'below' : 'above';
    else {
      side = wRight >= wLeft ? 'right' : 'left';
      width = Math.max(240, Math.min(w, Math.max(wRight, wLeft)));
    }
    let left;
    let top;
    let maxH;
    if (side === 'below' || side === 'above') {
      maxH = Math.min(hn, side === 'below' ? availBelow : availAbove);
      left = Math.max(M, Math.min(last.left - 8, vw - width - M));
      top = side === 'below' ? last.bottom + GAP : first.top - GAP - maxH;
    } else {
      maxH = Math.min(hn, vh - 2 * M);
      top = Math.max(M, Math.min(all.top - 10, vh - maxH - M));
      left = side === 'right' ? all.right + SIDE : all.left - SIDE - width;
      left = Math.max(M, Math.min(left, vw - width - M));
    }
    return { side, left, top, maxH, width };
  }

  function fit() {
    if (!panel || panel.style.display === 'none') return;
    computeSel();
    panel.style.width = '';
    panel.style.maxHeight = 'none';
    const hn = panel.offsetHeight;
    const w = panel.offsetWidth;
    const p = computePlacement(state, window.innerWidth, window.innerHeight, hn, w);
    if (p.width !== w) panel.style.width = p.width + 'px';
    panel.style.maxHeight = p.maxH + 'px';
    panel.style.left = p.left + 'px';
    panel.style.top = p.top + 'px';
    drawLink(p.side, p.left, p.width, p.top, Math.min(hn, p.maxH));
  }

  function dropDetails() {
    for (const p of detailPorts) {
      try { p.disconnect(); } catch {}
    }
    detailPorts.clear();
  }

  function closePanel() {
    dropDetails();
    try { if (port) port.disconnect(); } catch {}
    port = null;
    if (panel) panel.style.display = 'none';
    if (els.svg) els.svg.style.display = 'none';
  }

  function speak(text, audio) {
    try {
      chrome.runtime.sendMessage({ type: 'speak', text: text || state.text, lang: state.resLang || 'en', audio: audio || '' });
    } catch {}
  }

  function resetPanel(text) {
    dropDetails();
    els.word.textContent = text;
    els.word.classList.toggle('long', text.length > 30);
    els.phon.textContent = '';
    els.fa.textContent = '\u00a0';
    els.fa.className = 'fa sk';
    for (const k of ['faAlts', 'en', 'tr', 'defs', 'synh', 'syns', 'anth', 'ants', 'ai', 'foot']) els[k].textContent = '';
    for (const c of els.chips.children) c.classList.remove('on');
    state.rows = [];
    state.antRows = [];
    state.audio = '';
    state.resLang = '';
  }

  function lookup(text, lang) {
    ensureUi();
    state.text = text;
    state.lang = lang || '';
    resetPanel(text);
    try { if (port) port.disconnect(); } catch {}
    try {
      port = chrome.runtime.connect({ name: 'lookup' });
    } catch {
      port = null;
      els.fa.className = 'fa';
      els.fa.textContent = '';
      els.syns.append(h('div', 'err', 'اکستنشن آپدیت شده؛ صفحه را رفرش کن.'));
      panel.style.display = 'block';
      fit();
      return;
    }
    const mine = port;
    port.onMessage.addListener((m) => { if (port === mine) apply(m); });
    port.postMessage({ text, lang: state.lang });
    panel.style.display = 'block';
    fit();
  }

  function fillFa(m) {
    els.fa.className = 'fa';
    els.fa.textContent = m.main || '—';
    els.faAlts.textContent = (m.alts || []).join('، ');
  }

  // Click on a suggested word: open its info right under it (the main card stays as is).
  function toggleDetail(detail, word) {
    if (detail.style.display === 'block') {
      detail.style.display = 'none';
      return;
    }
    detail.style.display = 'block';
    if (detail._r) return;
    const r = (detail._r = {
      fa: h('div', 'dfa sk', '\u00a0'),
      alts: h('div', 'dalts'),
      en: h('div', 'den'),
      defs: h('div', 'dd-wrap'),
      phon: h('span', null),
      audio: '',
    });
    const bar = h('div', 'dbar');
    const sp = h('button', 'rspk', '🔊');
    sp.title = 'Pronounce';
    sp.addEventListener('click', () => speak(word, r.audio));
    const open = h('button', 'link', 'Search as main word ↗');
    open.addEventListener('click', () => lookup(word, state.resLang));
    bar.append(sp, r.phon, open);
    detail.append(r.fa, r.alts, r.en, r.defs, bar);
    let p;
    try {
      p = chrome.runtime.connect({ name: 'lookup' });
    } catch {
      r.fa.className = 'dfa';
      r.fa.textContent = '';
      r.en.textContent = 'Extension was updated; refresh the page.';
      return;
    }
    detailPorts.add(p);
    p.onMessage.addListener((m) => applyDetail(r, m));
    p.postMessage({ text: word, lang: state.resLang, light: true });
  }

  function applyDetail(r, m) {
    switch (m.k) {
      case 'head':
        r.fa.className = 'dfa';
        r.fa.textContent = m.fa.main || '—';
        r.alts.textContent = (m.fa.alts || []).join('، ');
        break;
      case 'en':
        r.en.textContent = '';
        r.en.append(h('b', null, 'EN'), document.createTextNode([m.en.main, ...m.en.alts].filter(Boolean).join(', ')));
        break;
      case 'defs':
        r.phon.textContent = m.phonetic || '';
        r.audio = m.audio || '';
        r.defs.textContent = '';
        for (const mean of m.meanings) {
          for (const d of mean.defs.slice(0, 1)) {
            const row = h('div', 'dd');
            row.append(h('i', null, mean.pos), document.createTextNode(d));
            r.defs.append(row);
          }
        }
        break;
      case 'done':
        r.fa.classList.remove('sk');
        break;
      case 'err':
        r.fa.className = 'dfa';
        r.fa.textContent = '';
        r.en.textContent = 'Lookup failed.';
        break;
    }
    fit();
  }

  function buildRows(listEl, headEl, labelEn, labelFa, items, store, emptyMsg) {
    listEl.textContent = '';
    headEl.textContent = '';
    if (!items.length) {
      listEl.append(h('div', 'muted', emptyMsg));
      return;
    }
    headEl.append(h('span', null, labelEn), h('span', null, labelFa));
    const german = state.resLang === 'de';
    for (const s of items) {
      const item = h('div', 'item');
      const detail = h('div', 'detail');
      detail.style.display = 'none';
      const row = h('div', 'row');
      const syn = h('button', 'syn', s.word);
      const meta = [s.pos, s.related ? 'related' : ''].filter(Boolean).join(' · ');
      if (meta) syn.append(h('small', null, meta));
      syn.addEventListener('click', () => toggleDetail(detail, s.word));
      const fa = h('div', 'rfa sk', '\u00a0');
      const en = h('div', 'ren' + (!s.def && german ? ' sk' : ''), s.def || (german ? '\u00a0' : ''));
      const sp = h('button', 'rspk', '🔊');
      sp.title = 'Pronounce';
      sp.addEventListener('click', () => speak(s.word, ''));
      row.append(sp, syn, fa, en);
      item.append(row, detail);
      listEl.append(item);
      store.push({ fa, en });
    }
  }

  function fillCol(rows, col, arr) {
    arr.forEach((t, i) => {
      const r = rows[i];
      if (!r) return;
      r[col].className = col === 'fa' ? 'rfa' : 'ren';
      r[col].textContent = t || (col === 'fa' ? '—' : '');
    });
  }

  function apply(m) {
    switch (m.k) {
      case 'head':
        state.resLang = m.lang;
        els.word.textContent = m.word;
        els.word.classList.toggle('long', m.word.length > 30);
        for (const c of els.chips.children) c.classList.toggle('on', c.dataset.l === m.lang);
        fillFa(m.fa);
        els.tr.textContent = '';
        state.trLines = {};
        if (m.phrase) {
          for (const code of ['en', 'de']) {
            if (code === m.lang) continue;
            const line = h('div', 'enline sk', '\u00a0');
            state.trLines[code] = line;
            els.tr.append(line);
          }
        }
        if (m.phrase) {
          els.foot.textContent =
            m.lang === 'en' || m.lang === 'de'
              ? 'Phrase: translations only (synonyms work for a single word).'
              : 'Only English and German words get synonyms.';
        } else {
          els.foot.textContent =
            m.lang === 'de' ? 'OpenThesaurus · Google Translate' : 'Datamuse · Free Dictionary · Google Translate';
        }
        break;
      case 'en': {
        els.en.textContent = '';
        els.en.append(h('b', null, 'EN'), document.createTextNode([m.en.main, ...m.en.alts].filter(Boolean).join(', ')));
        break;
      }
      case 'tr': {
        const line = state.trLines && state.trLines[m.code];
        if (!line) break;
        line.className = 'enline';
        line.textContent = '';
        line.append(h('b', null, m.code.toUpperCase()), document.createTextNode(m.text || '—'));
        break;
      }
      case 'defs':
        els.phon.textContent = m.phonetic || '';
        state.audio = m.audio || '';
        els.defs.textContent = '';
        for (const mean of m.meanings) {
          for (const d of mean.defs) {
            const row = h('div', 'd');
            row.append(h('span', 'p', mean.pos), document.createTextNode(d));
            els.defs.append(row);
          }
        }
        break;
      case 'syns':
        buildRows(els.syns, els.synh, 'Synonyms', 'مترادف‌ها', m.items, (state.rows = []), 'No synonyms found.');
        break;
      case 'ants':
        buildRows(els.ants, els.anth, 'Antonyms', 'متضادها', m.items, (state.antRows = []), m.note || 'No antonyms found.');
        break;
      case 'synfa': fillCol(state.rows, 'fa', m.fa); break;
      case 'synen': fillCol(state.rows, 'en', m.en); break;
      case 'antfa': fillCol(state.antRows, 'fa', m.fa); break;
      case 'anten': fillCol(state.antRows, 'en', m.en); break;
      case 'off':
        state.resLang = m.lang;
        els.word.textContent = m.word;
        for (const c of els.chips.children) c.classList.toggle('on', c.dataset.l === m.lang);
        els.fa.className = 'fa';
        els.fa.textContent = '';
        els.syns.append(h('div', 'muted', (m.lang === 'de' ? 'German' : 'English') + ' lookups are turned off in Settings (right-click the icon, then Options).'));
        break;
      case 'aipending':
        els.ai.textContent = '';
        els.ai.append(h('div', 'aih'));
        els.ai.firstChild.append(h('span', null, 'Examples · AI'), h('span', null, 'مثال‌ها'));
        for (let i = 0; i < 3; i++) els.ai.append(h('div', 'ex sk', '\u00a0\n\u00a0'));
        break;
      case 'ai': {
        els.ai.textContent = '';
        if (!m.examples.length) break;
        const hd = h('div', 'aih');
        hd.append(h('span', null, 'Examples · AI'), h('span', null, 'مثال‌ها'));
        els.ai.append(hd);
        for (const ex of m.examples) {
          const row = h('div', 'ex');
          row.append(h('div', 's', ex.s || ''), h('div', 'f', ex.fa || ''));
          els.ai.append(row);
        }
        break;
      }
      case 'aierr':
        els.ai.textContent = '';
        els.ai.append(h('div', 'aierr', 'Grok: ' + m.message));
        break;
      case 'done':
        for (const r of [...state.rows, ...state.antRows]) {
          r.fa.classList.remove('sk');
          r.en.classList.remove('sk');
        }
        els.fa.classList.remove('sk');
        break;
      case 'err':
        els.fa.className = 'fa';
        els.fa.textContent = '';
        els.syns.append(h('div', 'err', 'دریافت اطلاعات ممکن نشد. اینترنت را چک کن و دوباره امتحان کن.'));
        break;
    }
    fit();
  }

  function selectedText() {
    const raw = (window.getSelection()?.toString() || '').replace(/\s+/g, ' ').trim();
    return raw.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  }

  document.addEventListener(
    'mouseup',
    (e) => {
      if (!enabled || (host && e.composedPath().includes(host))) return;
      const x = e.clientX;
      const y = e.clientY;
      setTimeout(() => {
        const text = selectedText();
        if (!text || text.length > MAX_LEN || text.split(' ').length > MAX_WORDS || !LATIN.test(text)) return;
        if (text === state.text && panel && panel.style.display === 'block') return;
        const sel = window.getSelection();
        state.range = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
        state.fx = x;
        state.fy = y;
        lookup(text, '');
      }, 20);
    },
    true
  );

  document.addEventListener(
    'mousedown',
    (e) => {
      if (host && e.composedPath().includes(host)) return;
      if (panel && panel.style.display === 'block') {
        closePanel();
        state.text = '';
      }
    },
    true
  );

  const refit = () => {
    if (panel && panel.style.display === 'block') fit();
  };
  document.addEventListener('scroll', refit, true);
  window.addEventListener('resize', refit);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePanel();
  });
})();

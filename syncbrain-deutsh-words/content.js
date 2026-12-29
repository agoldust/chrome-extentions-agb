// SyncBrain Words - content script.
// Select a word -> a compact card opens at once and fills in progressively.
(() => {
  if (window.__slbLoaded) return;
  window.__slbLoaded = true;

  const MAX_LEN = 200;
  const MAX_WORDS = 40;
  const LATIN = /[A-Za-zÄÖÜäöüß]/;
  let enabled = true;
  let sentHover = true;
  let showFa = true;
  let autoTr = true;
  let animMs = 250;
  let hlCols = { hover: '#fb923c', pin: '#facc15', active: '#facc15', word: '#22c55e', hword: '#f97316', a: 1 };
  let lineTr = true;
  let hlOp = 1; // overall highlight opacity from Settings (1 = 100%)
  let hlPin = true;
  let hlWord = true;
  let hlActive = true;
  let showEn = true;
  let cardTheme = 'system';
  const sysDarkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  let host = null;
  let root = null;
  let panel = null;
  let port = null;
  const els = {};
  const detailPorts = new Set();
  function isCardDark() {
    if (cardTheme === 'dark') return true;
    if (cardTheme === 'light') return false;
    if (cardTheme === 'auto') return pageDark;
    return !!(sysDarkMq && sysDarkMq.matches);
  }
  function applyCardTheme() {
    if (panel) panel.classList.toggle('dark', isCardDark());
  }
  if (sysDarkMq && sysDarkMq.addEventListener) {
    sysDarkMq.addEventListener('change', () => { if (cardTheme === 'system') applyCardTheme(); });
  }
  function applyShow() {
    if (!panel) return;
    panel.classList.toggle('nofa', !showFa);
    panel.classList.toggle('noen', !showEn);
    if (els.tgFa) els.tgFa.classList.toggle('on', showFa);
    if (els.tgEn) els.tgEn.classList.toggle('on', showEn);
  }
  // transition speed: fast / normal / custom (milliseconds), from Settings
  function setAnim(mode, ms) {
    animMs = mode === 'fast' ? 120 : mode === 'custom' ? Math.max(0, Math.min(2000, Number(ms) || 0)) : 250;
    hlStep = animMs < 17 ? 1 : Math.min(1, 33.4 / animMs);
    for (const el of [host, hbHost]) if (el) el.style.setProperty('--t', animMs + 'ms');
  }
  const state = { trLines: {}, range: null, fx: 0, fy: 0, first: null, last: null, all: null, audio: '', text: '', lang: '', resLang: '', x: 0, my: 0, rows: [], antRows: [] };

  try {
    chrome.storage.local.get(['enabled', 'sentHover', 'showFa', 'showEn', 'autoTr', 'hlPin', 'lineTr', 'hlWord', 'hlActive', 'animMode', 'animMs', 'hlColors', 'hlColorsDark', 'hlTheme', 'cardTheme', 'hlOp', 'curOp', 'lineStyle', 'uiLang']).then((r) => {
      if (['en', 'fa', 'de'].includes(r.uiLang)) uiLang = r.uiLang;
      if (['system', 'auto', 'light', 'dark'].includes(r.cardTheme)) cardTheme = r.cardTheme;
      setCursorOp(r.curOp);
      setLineStyle(r.lineStyle);
      hlOp = Number.isFinite(Number(r.hlOp)) && r.hlOp !== undefined ? Math.max(0.1, Math.min(2, Number(r.hlOp) / 100)) : 1;
      enabled = r.enabled !== false;
      sentHover = r.sentHover !== false;
      showFa = r.showFa !== false;
      showEn = r.showEn !== false;
      autoTr = r.autoTr !== false;
      hlPin = r.hlPin !== false;
      lineTr = r.lineTr !== false;
      hlWord = r.hlWord !== false;
      hlActive = r.hlActive !== false;
      setAnim(r.animMode, r.animMs);
      setColors(r.hlColors, r.hlColorsDark, r.hlTheme === undefined && !r.hlColors);
      applyShow();
      applyCardTheme();
    });
    chrome.storage.onChanged.addListener((c) => {
      if (c.enabled) {
        enabled = c.enabled.newValue !== false;
        if (!enabled) {
          closePanel();
          clearHover();
          selLine = '';
          linePin();
        }
        paintSelection();
      }
      if (c.autoTr) autoTr = c.autoTr.newValue !== false;
      if (c.showFa || c.showEn) {
        const turnedOn = [c.showFa, c.showEn].some((x) => x && x.oldValue === false && x.newValue !== false);
        if (c.showFa) showFa = c.showFa.newValue !== false;
        if (c.showEn) showEn = c.showEn.newValue !== false;
        applyShow();
        if (panel && panel.style.display === 'block') {
          // the texts of a switched-off language were never downloaded: look the word up again
          if (turnedOn && state.text && !panel.classList.contains('sentence')) lookup(state.text, state.lang);
          else fit();
        }
      }
      if (c.cardTheme) {
        cardTheme = ['system', 'auto', 'light', 'dark'].includes(c.cardTheme.newValue) ? c.cardTheme.newValue : 'system';
        applyCardTheme();
      }
      // each kind of highlight can be switched off in Settings; switching it off removes it at once
      if (c.hlColors || c.hlColorsDark || c.hlTheme) chrome.storage.local.get(['hlColors', 'hlColorsDark', 'hlTheme']).then((r) => setColors(r.hlColors, r.hlColorsDark, r.hlTheme === undefined && !r.hlColors));
      if (c.animMode || c.animMs) chrome.storage.local.get(['animMode', 'animMs']).then((r) => setAnim(r.animMode, r.animMs));
      if (c.curOp) setCursorOp(c.curOp.newValue);
      if (c.lineStyle) setLineStyle(c.lineStyle.newValue);
      if (c.uiLang) { uiLang = ['en', 'fa', 'de'].includes(c.uiLang.newValue) ? c.uiLang.newValue : 'en'; rebuildUi(); }
      if (c.hlOp) { hlOp = Math.max(0.1, Math.min(2, Number(c.hlOp.newValue) / 100 || 1)); rebuildHL(); paintHL(); }
      if (c.lineTr) { lineTr = c.lineTr.newValue !== false; lineHide(); linePin(); }
      if (c.hlPin) { hlPin = c.hlPin.newValue !== false; if (!hlPin) setHL('slb-pin', null); }
      if (c.hlWord) { hlWord = c.hlWord.newValue !== false; if (!hlWord) setHL('slb-word', null); }
      if (c.hlActive) { hlActive = c.hlActive.newValue !== false; if (!hlActive) setHL('slb-active', null); }
      if (c.sentHover) {
        sentHover = c.sentHover.newValue !== false;
        if (!sentHover) clearHover();
      }
    });
  } catch {}

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .panel {
      position: fixed; display: none; width: 470px; max-width: calc(100vw - 16px);
      max-height: 85vh; overflow-y: auto; overflow-x: hidden; scrollbar-width: none; padding: 0 14px;
      background: #fff; color: #111827; border: 1px solid #e5e7eb; border-radius: 12px;
      box-shadow: 0 12px 34px rgba(15,23,42,.28);
      font: 13px/1.45 "Segoe UI", system-ui, -apple-system, sans-serif;
      direction: ltr; text-align: left; animation: pop var(--t, 250ms) ease-out; transition: opacity var(--t, 250ms) ease, height var(--t, 250ms) ease, width var(--t, 250ms) ease;
    }
    .panel::-webkit-scrollbar { display: none; }
    .panel > * { transition: opacity calc(var(--t, 250ms) * .52) ease; }
    .panel.swapout > * { opacity: 0; }
    .panel.out { opacity: 0; pointer-events: none; }
    @keyframes pop { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
    .head { position: sticky; top: 0; z-index: 2; display: grid; grid-template-columns: 1fr minmax(0, auto) 1fr; align-items: center; gap: 8px;
      background: #f3f4f6; border-bottom: 1px solid #e5e7eb; border-radius: 11px 11px 0 0;
      padding: 6px 8px 6px 10px; margin: 0 -14px 8px; }
    .hside { display: flex; align-items: center; gap: 6px; justify-self: start; }
    .head > .icon { justify-self: end; }
    .wordrow { min-width: 0; max-width: 100%; display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px; text-align: center; }
    .wordrow .word { flex: 0 1 auto; text-align: center; line-height: 1.25; }
    .posrow { display: inline-flex; justify-content: center; flex-wrap: wrap; gap: 4px; margin-top: 0; }
    .posrow:empty { display: none; }
    .posrow span { font-size: 11px; font-weight: 600; padding: 1px 8px; border-radius: 999px; color: #4338ca; background: #eef2ff; border: 1px solid #c7d2fe; }
    .mrow { display: flex; align-items: flex-start; gap: 14px; margin-top: 6px; }
    .mrow > * { flex: 1 1 0; min-width: 0; margin-top: 0; min-height: 0; }
    .mrow .enline { text-align: left; direction: ltr; margin-top: 0; }
    .mrow .fa { text-align: right; direction: rtl; }
    .panel.sentence .head { background: color-mix(in srgb, var(--sc, #facc15) 22%, #fff); border-color: color-mix(in srgb, var(--sc, #facc15) 55%, transparent); }
    .panel.sentence .undermenu { background: color-mix(in srgb, var(--sc, #facc15) 14%, #f3f4f6); border-top-color: color-mix(in srgb, var(--sc, #facc15) 45%, transparent); }
    .panel.sentence .mrow, .panel.sentence .faalts, .panel.sentence .trs { background: color-mix(in srgb, var(--sc, #facc15) 16%, transparent);
      border-left: 3px solid var(--sc, #facc15); border-radius: 6px; padding: 6px 9px; margin-top: 6px; }
    .panel.sentence .faalts:empty { display: none; }
    .panel.sentence .trs:empty { display: none; }
    .panel.sentence .mrow + .faalts, .panel.sentence .faalts + .trs { margin-top: 4px; }
    .word.long { font-size: 14px; font-weight: 600; line-height: 1.35; }
    .word { min-width: 0; flex: 0 1 auto; overflow-wrap: anywhere; font-size: 19px; font-weight: 700; letter-spacing: -.01em; }
    .phon { color: #6b7280; }
    .icon { border: none; background: none; cursor: pointer; font-size: 15px; line-height: 1; color: #6b7280;
      padding: 4px; border-radius: 6px; }
    .icon:hover { background: #f3f4f6; }
    .icon.playing, .rspk.playing { color: #4f46e5; background: #eef2ff; }
    .fa { direction: rtl; text-align: right; margin-top: 6px; font-size: 18px; font-weight: 700; color: #4f46e5;
      font-family: Vazirmatn, "Segoe UI", Tahoma, sans-serif; min-height: 26px; }
    .faalts, .dalts { display: flex; flex-wrap: wrap; gap: 5px; direction: rtl; justify-content: flex-start;
      margin-top: 6px; font-family: Vazirmatn, "Segoe UI", Tahoma, sans-serif; }
    .faalts:empty, .dalts:empty { display: none; }
    .mbean { appearance: none; display: inline-flex; align-items: center; padding: 2px 10px; border-radius: 999px; font-size: 12px;
      font-weight: 600; line-height: 1.5; color: #334155; background: #f1f5f9; border: 1px solid #cbd5e1;
      cursor: pointer; transition: border-color .15s ease, background-color .15s ease, color .15s ease;
      font-family: Vazirmatn, "Segoe UI", Tahoma, sans-serif; }
    .mbean:hover { border-color: #6366f1; }
    .mbean:focus-visible { outline: 2px solid #6366f1; outline-offset: 1px; }
    .mbean.main { font-size: 16px; font-weight: 700; padding: 3px 13px; color: #4338ca; background: #eef2ff; border-color: #c7d2fe; }
    .mbean.copied { color: #166534; background: #dcfce7; border-color: #4ade80; }
    .mbean.copied::before { content: '✓ '; font-weight: 700; }
    .enline { margin-top: 4px; color: #374151; }
    .enline:empty { display: none; }
    .nofa.noen .mrow, .nofa .mrow:has(> .enline:empty) { display: none; }
    .enline b { color: #0e7490; font-size: 11px; margin-right: 6px; }
    .defs .d { margin-top: 4px; color: #374151; }
    .defs .p { font-style: italic; color: #6b7280; margin-right: 6px; }
    .sec { margin-top: 10px; padding: 2px 10px 6px; background: #fafafa; border: 1px solid #e5e7eb; border-radius: 10px; }
    .sec:has(> .synh:empty):has(> .syns:empty) { display: none; }
    .sec > .synh { margin-top: 6px; }
    .synh { display: flex; justify-content: space-between; align-items: center; margin: 12px 0 2px; font-size: 11px; font-weight: 700;
      text-transform: uppercase; letter-spacing: .05em; color: #6b7280; }
    .syn-more { border: 1px solid #d1d5db; background: #fff; color: #4f46e5; border-radius: 999px;
      padding: 1px 8px; font: 600 10.5px/1.4 inherit; text-transform: none; letter-spacing: 0; cursor: pointer; }
    .syn-more:hover { border-color: #6366f1; background: #eef2ff; }
    .syns { max-height: 220px; overflow-y: auto; scrollbar-width: thin; }
    .syns.collapsed { max-height: none; overflow-y: visible; }
    .syns.collapsed > .item:nth-child(n+4) { display: none; }
    .syns::-webkit-scrollbar { width: 5px; }
    .syns::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 999px; }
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
    .panel.wide { width: max-content; min-width: 470px; max-width: min(1400px, calc(100vw - 16px)); }
    .panel.glide { transition: opacity var(--t, 250ms) ease, height var(--t, 250ms) ease, width var(--t, 250ms) ease, left calc(var(--t, 250ms) * 1.12) ease, top calc(var(--t, 250ms) * 1.12) ease; }
    .wire.glide path { transition: d calc(var(--t, 250ms) * 1.12) ease, stroke calc(var(--t, 250ms) * 1.2) ease; }
    .wire.glide circle { transition: cx calc(var(--t, 250ms) * 1.12) ease, cy calc(var(--t, 250ms) * 1.12) ease, fill calc(var(--t, 250ms) * 1.2) ease; }
    .panel.wide .word { overflow-wrap: break-word; }
    .nofa .fa, .nofa .faalts, .nofa .rfa, .nofa .dfa, .nofa .dalts, .nofa .ex .f { display: none; }
    .noen .enline[data-c="en"], .noen .ren, .noen .den { display: none; }
    .panel.sentence.noen .trs:not(:has(.enline:not([data-c="en"]))) { display: none; }
    .nofa .row { grid-template-columns: 24px 110px 1fr; }
    .noen .row { grid-template-columns: 24px 110px 1fr; }
    .nofa.noen .row { grid-template-columns: 24px 1fr; }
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
    .brandtxt { font-size: 10.5px; color: #9ca3af; white-space: nowrap; flex: none; }
    .undermenu { position: sticky; bottom: 0; z-index: 2; display: flex; align-items: center; gap: 6px;
      margin: 10px -14px 0; padding: 6px 12px; background: #f3f4f6; border-top: 1px solid #e5e7eb;
      border-radius: 0 0 11px 11px; font-size: 11px; color: #6b7280; }
    .um-btn { border: 1px solid #d1d5db; background: #fff; color: #6b7280; border-radius: 5px;
      padding: 1px 7px; font: 600 10.5px/1.5 inherit; cursor: pointer; }
    .um-btn:hover { border-color: #6366f1; color: #4338ca; }
    .um-btn.on { background: #4f46e5; border-color: #4f46e5; color: #fff; }
    .um-link { border: none; background: none; color: #6b7280; font: 600 10.5px/1.5 inherit;
      cursor: pointer; padding: 1px 4px; border-radius: 4px; }
    .um-link:hover { color: #111827; background: #e5e7eb; }
    .undermenu .brandtxt { margin-left: auto; }
    .detail { margin: 2px 0 8px 24px; padding: 8px 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; }
    .dfa { direction: rtl; text-align: right; font-weight: 700; color: #4f46e5; min-height: 20px;
      font-family: Vazirmatn, "Segoe UI", Tahoma, sans-serif; }
    .den { margin-top: 3px; color: #374151; }
    .den b { color: #0e7490; font-size: 11px; margin-right: 6px; }
    .dd { margin-top: 3px; color: #374151; font-size: 12px; }
    .dd i { color: #6b7280; margin-right: 5px; }
    .dbar { display: flex; align-items: center; gap: 8px; margin-top: 6px; color: #6b7280; }
    .dbar .link { all: unset; cursor: pointer; margin-left: auto; font-size: 11px; color: #4f46e5; }
    .dbar .link:hover { text-decoration: underline; }
    .foot { margin-top: 8px; font-size: 10.5px; color: #9ca3af; }
    .foot:empty { display: none; }
    .ld { flex: none; width: 13px; height: 13px; margin-left: 2px; border-radius: 50%; border: 2px solid rgba(99,102,241,.25); border-top-color: #6366f1;
      opacity: 0; transition: opacity 50ms linear; animation: ldspin .7s linear infinite; }
    .ld.on { opacity: 1; }
    @keyframes ldspin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .ld { animation-duration: 2s; } }
    .sk { color: transparent !important; border-radius: 4px; min-height: 1em;
      background: linear-gradient(90deg, #eef2f7 25%, #e2e8f0 37%, #eef2f7 63%); background-size: 400% 100%;
      animation: sh 1.2s ease infinite; }
    @keyframes sh { 0% { background-position: 100% 0; } 100% { background-position: 0 0; } }
    .panel.dark { background: #1e293b; color: #f1f5f9; border-color: #334155; }
    .panel.dark .head { background: #0f172a; border-bottom-color: #334155; }
    .panel.dark .posrow span { color: #c7d2fe; background: #1e1b4b; border-color: #3730a3; }
    .panel.dark .sec { background: #172033; border-color: #334155; }
    .panel.dark.sentence .head { background: color-mix(in srgb, var(--sc, #facc15) 28%, #0f172a); }
    .panel.dark.sentence .undermenu { background: color-mix(in srgb, var(--sc, #facc15) 16%, #0f172a); border-top-color: color-mix(in srgb, var(--sc, #facc15) 45%, transparent); }
    .panel.dark .icon:hover { background: #0f172a; }
    .panel.dark .icon.playing, .panel.dark .rspk.playing { color: #a5b4fc; background: #1e1b4b; }
    .panel.dark .fa, .panel.dark .rfa, .panel.dark .ex .f, .panel.dark .dfa { color: #a5b4fc; } .panel.dark .detail { background: #0f172a; border-color: #334155; } .panel.dark .den, .panel.dark .dd, .panel.dark .dalts { color: #cbd5e1; } .panel.dark .ex .s { color: #f1f5f9; } .panel.dark .ex { border-top-color: #334155; } .panel.dark .faalts, .panel.dark .enline, .panel.dark .ren, .panel.dark .defs .d { color: #cbd5e1; }
    .panel.dark .mbean { color: #e2e8f0; background: #0f172a; border-color: #334155; }
    .panel.dark .mbean:hover { border-color: #818cf8; }
    .panel.dark .mbean.main { color: #c7d2fe; background: #1e1b4b; border-color: #4338ca; }
    .panel.dark .mbean.copied { color: #86efac; background: #052e16; border-color: #22c55e; }
    .panel.dark .enline b { color: #67e8f9; } .panel.dark .row { border-top-color: #334155; } .panel.dark .syn { color: #f1f5f9; }
    .panel.dark .syn-more { background: #0f172a; border-color: #334155; color: #a5b4fc; }
    .panel.dark .syn-more:hover { border-color: #818cf8; background: #1e1b4b; }
    .panel.dark .syns::-webkit-scrollbar-thumb { background: #475569; }
    .panel.dark .undermenu { background: #0f172a; border-top-color: #334155; color: #94a3b8; }
    .panel.dark .um-btn { background: #1e293b; border-color: #334155; color: #94a3b8; }
    .panel.dark .um-btn:hover { border-color: #818cf8; color: #c7d2fe; }
    .panel.dark .um-btn.on { background: #4f46e5; border-color: #4f46e5; color: #fff; }
    .panel.dark .um-link { color: #94a3b8; }
    .panel.dark .um-link:hover { color: #f1f5f9; background: #1e293b; }
    .panel.dark .sk { background: linear-gradient(90deg, #334155 25%, #475569 37%, #334155 63%); background-size: 400% 100%; }
  `;

  function h(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  // is the event inside the card or the bottom translation line?
  const inUi = (e) => { const p = e.composedPath(); return (host && p.includes(host)) || (lineHost && p.includes(lineHost)); };

  // after the extension is reloaded, an old page's script loses chrome.runtime: don't let that break the card
  // Put our overlays in the browser's top layer (Popover API): it paints above every z-index on the page, so pop-ups of
  // other extensions (which only use z-index) always end up under ours. Falls back to plain z-index when unsupported.
  function topLayer(el) {
    try {
      if (typeof el.showPopover !== 'function') return;
      for (const side of ['top', 'right', 'bottom', 'left']) if (!el.style.getPropertyValue(side)) el.style.setProperty(side, 'auto');
      el.style.setProperty('margin', '0');
      el.setAttribute('popover', 'manual');
      el.showPopover();
    } catch {}
  }
  // interface language of the card (Settings): English, Persian or German
  let uiLang = 'en';
  const t = (str) => (globalThis.SBI18N ? SBI18N.t(str, uiLang) : str);
  // The interface language changed: throw the card and the translation line away and build them again, so that every text
  // (titles, headings, messages, tooltips) is in the new language. The selected text and the hovered sentence are kept.
  function rebuildUi() {
    try { closePanel(); } catch {}
    if (host) { host.remove(); host = null; root = null; panel = null; for (const k of Object.keys(els)) delete els[k]; }
    if (lineHost) {
      lineHost.remove();
      lineHost = null;
      lineEl = null;
      lineOrderTop = null;
      for (const k of Object.keys(lineRows)) delete lineRows[k];
      lineMem.clear();
      linePin();
    }
  }
  // Pages that re-render (single-page apps) can throw our elements out of the DOM: put them back and into the top layer again.
  // raise: also move it to the top of the top layer, above anything another extension opened there after us.
  function keepAttached(el, parent, raise) {
    if (!el) return;
    if (!el.isConnected) { (parent || document.documentElement).append(el); topLayer(el); return; }
    if (raise) {
      try { if (el.matches(':popover-open')) { el.hidePopover(); el.showPopover(); } } catch {}
    }
  }
  function safeUrl(p) {
    try { return chrome.runtime.getURL(p); } catch { return ''; }
  }
  function ensureUi() {
    if (host) { keepAttached(host); return; }
    host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;z-index:2147483647;';
    host.style.setProperty('--t', animMs + 'ms');
    root = host.attachShadow({ mode: 'closed' });
    const style = h('style');
    style.textContent = CSS;
    panel = h('div', 'panel');
    applyShow();
    applyCardTheme();

    const head = h('div', 'head');
    const bar = h('div', 'wordrow');
    const logo = h('img', 'logo');
    logo.src = safeUrl('icons/icon48.png');
    logo.title = 'SyncBrain Words';
    logo.alt = '';
    logo.addEventListener('error', () => logo.remove());
    els.word = h('span', 'word');
    els.phon = h('span', 'phon');
    els.pos = h('div', 'posrow'); // word types (noun, verb, adverb ...) of the looked-up word
    els.spk = h('button', 'icon', '🔊');
    // the speaker sits right after the title; close stays on the right
    els.spk.title = t('Pronounce (human recording when available)');
    els.spk.addEventListener('click', () => speak(state.text, state.audio, els.spk));
    els.x = h('button', 'icon', '✕');
    els.x.addEventListener('click', closePanel);
    els.ld = h('span', 'ld'); // small spinner while the data is loading; fades in and out in 50 ms
    els.ld.setAttribute('aria-hidden', 'true');
    bar.append(els.word, els.spk, els.phon, els.pos); // centred word, speaker, phonetics, and word-type beans in top title bar

    els.fa = h('div', 'fa');
    els.faAlts = h('div', 'faalts');
    els.en = h('div', 'enline');
    els.en.dataset.c = 'en';
    els.tr = h('div', 'trs');
    els.defs = h('div', 'defs');
    els.synh = h('div', 'synh');
    els.syns = h('div', 'syns');
    els.anth = h('div', 'synh');
    els.ants = h('div', 'syns');
    els.ai = h('div', 'ai');
    els.foot = h('div', 'foot');
    // sticky undermenu at the bottom of the card: quick FA/EN toggles, Settings, and name + version (hover for data sources)
    let ver = '';
    try { ver = ' v' + chrome.runtime.getManifest().version; } catch {}
    els.brand = h('span', 'brandtxt', 'SyncBrain Words' + ver);
    els.tgFa = h('button', 'um-btn' + (showFa ? ' on' : ''), 'FA');
    els.tgFa.title = t('Persian meanings');
    els.tgFa.addEventListener('click', () => {
      try { chrome.storage.local.set({ showFa: !showFa }); } catch {}
    });
    els.tgEn = h('button', 'um-btn' + (showEn ? ' on' : ''), 'EN');
    els.tgEn.title = t('English meanings');
    els.tgEn.addEventListener('click', () => {
      try { chrome.storage.local.set({ showEn: !showEn }); } catch {}
    });
    const umSet = h('button', 'um-link', '⚙ ' + t('Settings'));
    umSet.addEventListener('click', () => {
      try { chrome.runtime.sendMessage({ type: 'openOptions' }); } catch {}
    });
    const undermenu = h('div', 'undermenu');
    undermenu.append(els.tgFa, els.tgEn, umSet, els.brand);
    // top strip = its own little card: icon + loading spinner on left, centred word + speaker, close on right
    const hleft = h('div', 'hside');
    hleft.append(logo, els.ld);
    head.append(hleft, bar, els.x);
    // meanings on one line: English on the left, Persian on the right
    const mrow = h('div', 'mrow');
    mrow.append(els.en, els.fa);
    // synonyms and antonyms each get their own card (hidden while both of its parts are empty)
    const secSyn = h('div', 'sec');
    secSyn.append(els.synh, els.syns);
    const secAnt = h('div', 'sec');
    secAnt.append(els.anth, els.ants);
    panel.append(head, mrow, els.faAlts, els.tr, els.defs, secSyn, secAnt, els.ai, els.foot, undermenu);
    const NS = 'http://www.w3.org/2000/svg';
    els.svg = document.createElementNS(NS, 'svg');
    els.svg.setAttribute('class', 'wire');
    els.path = document.createElementNS(NS, 'path');
    for (const [k, v] of Object.entries({ fill: 'none', stroke: '#6366f1', 'stroke-width': '1.8',
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: 'transition:stroke calc(var(--t, 250ms) * 1.2) ease' })) els.path.setAttribute(k, v);
    els.dot = document.createElementNS(NS, 'circle');
    els.dot.setAttribute('r', '3');
    els.dot.setAttribute('fill', '#6366f1');
    els.dot.setAttribute('style', 'transition:fill calc(var(--t, 250ms) * 1.2) ease');
    els.svg.append(els.path, els.dot);
    root.append(style, els.svg, panel);
    document.documentElement.appendChild(host);
    topLayer(host);
    new ResizeObserver(() => { if (!fitting && Date.now() >= fitAnimUntil) fit(); }).observe(panel);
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
      state.lines = [];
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
    state.lines = groupLines(rects);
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
    if (state.lines && state.lines.length > 1) {
      d += ' ' + bracketPath(state.lines, side === 'above' ? 0 : state.lines.length - 1);
    }
    els.path.setAttribute('d', d);
    els.path.style.setProperty('d', `path("${d}")`); // CSS copy of the path, so it can glide to the next word
    els.dot.setAttribute('cx', ex);
    els.dot.setAttribute('cy', ey);
    els.dot.style.setProperty('cx', ex + 'px');
    els.dot.style.setProperty('cy', ey + 'px');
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

  let maxT = 0;
  let fitting = false;
  let fitAnimUntil = 0;
  function fit() {
    if (!panel || panel.style.display === 'none' || fitting) return;
    fitting = true;
    try {
      computeSel();
      // measure the natural size, then animate from the size the card has now to the new one
      const prevH = panel.offsetHeight;
      const prevW = panel.offsetWidth;
      const hadSize = panel.dataset.sized === '1';
      const keepTr = panel.style.transition;
      panel.style.transition = 'none';
      panel.style.width = '';
      panel.style.height = '';
      panel.style.maxHeight = 'none';
      const hn = panel.offsetHeight;
      const w = panel.offsetWidth;
      // while the next word loads, place the card as if it still had its old size (so the placement and the maximum height do not shrink it)
      const hEff = hold ? Math.max(hn, hold.h) : hn;
      const wEff = hold ? Math.max(w, hold.w) : w;
      const p = computePlacement(state, window.innerWidth, window.innerHeight, hEff, wEff);
      let th = Math.min(hEff, p.maxH);
      let tw = p.width;
      // while the next word is loading the card keeps its size; when the data is in it morphs to the new size
      if (hold) tw = Math.min(Math.max(tw, hold.w), window.innerWidth - 16);
      // max-height must not cut a shrinking card short: keep the old height allowed until the animation is over
      clearTimeout(maxT);
      if (hadSize && prevH > p.maxH) {
        panel.style.maxHeight = prevH + 'px';
        maxT = setTimeout(() => { if (panel) panel.style.maxHeight = p.maxH + 'px'; }, animMs + 40);
      } else {
        panel.style.maxHeight = p.maxH + 'px';
      }
      if (hadSize && prevH > 0) {
        fitAnimUntil = Date.now() + animMs + 40;
        panel.style.width = prevW + 'px';
        panel.style.height = prevH + 'px';
        void panel.offsetHeight; // commit the starting size
        panel.style.transition = keepTr;
        panel.style.width = tw + 'px';
        panel.style.height = th + 'px';
      } else {
        panel.style.transition = keepTr;
        panel.style.width = tw + 'px';
        panel.style.height = th + 'px';
      }
      panel.dataset.sized = '1';
      panel.style.left = p.left + 'px';
      panel.style.top = p.top + 'px';
      drawLink(p.side, p.left, tw, p.top, th);
      lineAvoid(p.top + th, p.left, p.left + tw, p.top);
    } finally {
      fitting = false;
    }
  }

  function dropDetails() {
    for (const p of detailPorts) {
      try { p.disconnect(); } catch {}
    }
    detailPorts.clear();
  }

  let hold = null;
  let holdT = 0;
  function releaseHold() {
    clearTimeout(holdT);
    hold = null;
  }
  let outT = 0;
  let swapT = 0;
  function closePanel() {
    dropDetails();
    try { if (port) port.disconnect(); } catch {}
    port = null;
    clearTimeout(swapT);
    releaseHold();
    // quick fade-out (about 1/4 s), then really hide
    if (panel && panel.style.display === 'block') {
      panel.classList.add('out');
      if (els.svg) { els.svg.style.transition = 'opacity var(--t, 250ms) ease'; els.svg.style.opacity = '0'; }
      clearTimeout(outT);
      outT = setTimeout(() => {
        if (panel) { panel.style.display = 'none'; panel.classList.remove('out'); panel.classList.remove('swapout'); panel.dataset.sized = ''; panel.style.height = ''; panel.style.width = ''; }
        if (els.svg) { els.svg.style.display = 'none'; els.svg.style.opacity = ''; els.svg.style.transition = ''; }
      }, animMs + 15);
    }
    lineAvoid(null);
    clearActive();
  }

  function speak(text, audio, btn) {
    try {
      if (btn) btn.classList.add('playing');
      chrome.runtime.sendMessage({ type: 'speak', text: text || state.text, lang: state.resLang || 'en', audio: audio || '' })
        .then(() => { if (btn) btn.classList.remove('playing'); }, () => { if (btn) btn.classList.remove('playing'); });
    } catch { if (btn) btn.classList.remove('playing'); }
  }

  function resetPanel(text) {
    dropDetails();
    els.word.textContent = text;
    els.word.classList.toggle('long', text.length > 30);
    els.phon.textContent = '';
    els.pos.textContent = '';
    els.fa.textContent = '\u00a0';
    els.fa.className = 'fa sk';
    els.ld.classList.add('on');
    for (const k of ['faAlts', 'en', 'tr', 'defs', 'synh', 'syns', 'anth', 'ants', 'ai', 'foot']) els[k].textContent = '';
    state.rows = [];
    state.antRows = [];
    state.audio = '';
    state.resLang = '';
  }

  let glideT = 0;
  function lookup(text, lang) {
    const wasOpen = !!panel && panel.style.display === 'block' && !panel.classList.contains('out');
    if (cardTheme === 'auto' && state.fx && state.fy) {
      const dk = detectDark(state.fx, state.fy);
      if (dk !== pageDark) { pageDark = dk; applyPalette(); }
    }
    ensureUi();
    applyCardTheme();
    // reopened while fading out: cancel the fade-out
    clearTimeout(outT);
    panel.classList.remove('out');
    els.svg.style.opacity = ''; els.svg.style.transition = '';
    // a card that is already open glides (card + bracket + wire) to the next word instead of jumping
    panel.classList.toggle('glide', wasOpen);
    els.svg.classList.toggle('glide', wasOpen);
    clearTimeout(glideT);
    if (wasOpen) {
      glideT = setTimeout(() => {
        panel.classList.remove('glide');
        els.svg.classList.remove('glide');
      }, animMs * 2 + 20);
    }
    if (wasOpen) {
      if (!hold) hold = { h: panel.offsetHeight, w: panel.offsetWidth };
      clearTimeout(holdT);
      holdT = setTimeout(() => { hold = null; fit(); }, 8000); // safety: never hold the size forever
    } else {
      releaseHold();
    }
    state.text = text;
    state.lang = lang || '';
    try { if (port) port.disconnect(); } catch {}
    port = null;
    clearTimeout(swapT);
    const go = () => {
      resetPanel(text);
      try {
        port = chrome.runtime.connect({ name: 'lookup' });
      } catch {
        port = null;
        els.fa.className = 'fa';
        els.fa.textContent = '';
        els.ld.classList.remove('on');
        els.syns.append(h('div', 'err', t('Extension was updated; refresh the page.')));
        panel.style.display = 'block';
        fit();
        panel.classList.remove('swapout');
        return;
      }
      const mine = port;
      port.onMessage.addListener((m) => { if (port === mine) apply(m); });
      port.postMessage({ text, lang: state.lang });
      if (panel.style.display !== 'block') keepAttached(host, null, true);
      panel.style.display = 'block';
      fit();
      panel.classList.remove('swapout'); // new content fades in while the card morphs to its size
    };
    if (wasOpen) {
      // fade the old content out first (size stays), then swap the content and animate to the new size
      panel.classList.add('swapout');
      swapT = setTimeout(go, Math.round(animMs * 0.55));
    } else {
      panel.classList.remove('swapout');
      go();
    }
  }

  function makeBean(text, main) {
    const b = h('button', main ? 'mbean main' : 'mbean', text);
    b.type = 'button';
    b.title = t('Click to copy');
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      // http:// pages have no clipboard access: no check mark then
      navigator.clipboard?.writeText(text).then(() => {
        b.classList.add('copied');
        clearTimeout(b._ct);
        b._ct = setTimeout(() => b.classList.remove('copied'), 900);
      }, () => {});
    });
    return b;
  }

  function fillMeanings(mainEl, altsEl, m, mainCls, bean) {
    mainEl.className = mainCls;
    mainEl.textContent = '';
    if (bean && m.main) mainEl.append(makeBean(m.main, true));
    else mainEl.textContent = m.main || '—';
    altsEl.textContent = '';
    for (const alt of m.alts || []) {
      if (alt) altsEl.append(makeBean(alt, false));
    }
  }

  function fillFa(m) {
    fillMeanings(els.fa, els.faAlts, m, 'fa', !panel.classList.contains('sentence'));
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
    sp.title = t('Pronounce');
    sp.addEventListener('click', () => speak(word, r.audio, sp));
    const open = h('button', 'link', t('Search as main word ↗'));
    open.addEventListener('click', () => lookup(word, state.resLang));
    bar.append(sp, r.phon, open);
    detail.append(r.fa, r.alts, r.en, r.defs, bar);
    let p;
    try {
      p = chrome.runtime.connect({ name: 'lookup' });
    } catch {
      r.fa.className = 'dfa';
      r.fa.textContent = '';
      r.en.textContent = t('Extension was updated; refresh the page.');
      detail._r = null;
      return;
    }
    detailPorts.add(p);
    p.onMessage.addListener((m) => applyDetail(r, m, p, detail));
    p.postMessage({ text: word, lang: state.resLang, light: true });
  }

  function applyDetail(r, m, p, detail) {
    switch (m.k) {
      case 'head':
      case 'fa':
        fillMeanings(r.fa, r.alts, m.fa, 'dfa', true);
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
        try { p.disconnect(); } catch {}
        detailPorts.delete(p);
        break;
      case 'err':
        r.fa.className = 'dfa';
        r.fa.textContent = '';
        r.en.textContent = 'Lookup failed.';
        if (detail) detail._r = null;
        try { p.disconnect(); } catch {}
        detailPorts.delete(p);
        break;
    }
    fit();
  }

  function buildRows(listEl, headEl, labelEn, items, store) {
    listEl.textContent = '';
    listEl.scrollTop = 0;
    listEl.classList.toggle('collapsed', items.length > 3);
    headEl.textContent = '';
    if (!items.length) return;
    headEl.append(h('span', null, t(labelEn))); // one language only: the interface language
    if (items.length > 3) {
      const btn = h('button', 'syn-more', t('Show all') + ' (' + items.length + ')');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        const collapsed = listEl.classList.toggle('collapsed');
        btn.textContent = collapsed ? t('Show all') + ' (' + items.length + ')' : t('Show less');
        fit();
      });
      headEl.append(btn);
    }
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
      sp.title = t('Pronounce');
      sp.addEventListener('click', () => speak(s.word, '', sp));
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

  // word types as small chips under the word, in the interface language
  function showPos(list) {
    els.pos.textContent = '';
    const seen = new Set();
    for (const p of list || []) {
      const key = String(p || '').toLowerCase().trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      els.pos.append(h('span', null, t(key)));
    }
  }
  function apply(m) {
    switch (m.k) {
      case 'head':
        state.resLang = m.lang;
        panel.classList.toggle('wide', !!m.phrase);
        // whole-sentence lookups are yellow (like the highlight); single words stay indigo
        panel.classList.toggle('sentence', !!m.phrase);
        // the bracket always has the colour of the highlight it belongs to:
        // yellow = sentence, green = clicked word, blue = word the user selected (the browser's own selection colour)
        const bc = m.phrase ? hlCols.active : state.auto ? hlCols.word : '#3b82f6';
        panel.style.setProperty('--sc', bc);
        els.path.setAttribute('stroke', bc);
        els.dot.setAttribute('fill', bc);
        // a whole sentence is already on the page (underlined), so the card shows a short label next to the speaker
        els.word.textContent = m.phrase ? t('Sentence') : m.word;
        els.word.classList.toggle('long', !!m.phrase || m.word.length > 30);
        fillFa(m.fa);
        els.tr.textContent = '';
        state.trLines = {};
        if (m.phrase) {
          for (const code of ['en', 'de']) {
            if (code === m.lang) continue;
            const line = h('div', 'enline sk', '\u00a0');
            line.dataset.c = code;
            state.trLines[code] = line;
            els.tr.append(line);
          }
        }
        els.foot.textContent =
          m.phrase && (m.lang === 'en' || m.lang === 'de')
            ? t('Phrase: translations only (synonyms work for a single word).')
            : m.phrase
              ? t('Only English and German words get synonyms.')
              : '';
        // sources are not printed in the card; hover the logo line at the bottom to see them
        els.brand.title =
          t('Sources:') + ' ' +
          (m.phrase ? 'Google Translate' : m.lang === 'de' ? 'OpenThesaurus, German Wiktionary, Google Translate' : 'Datamuse, Free Dictionary API, Google Translate');
        break;
      case 'fa':
        fillFa(m.fa);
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
      case 'pos':
        showPos(m.items);
        break;
      case 'defs':
        els.phon.textContent = m.phonetic || '';
        showPos(m.meanings.map((x) => x.pos));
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
        buildRows(els.syns, els.synh, 'Synonyms', m.items, (state.rows = []));
        break;
      case 'ants':
        buildRows(els.ants, els.anth, 'Antonyms', m.items, (state.antRows = []));
        break;
      case 'synfa': fillCol(state.rows, 'fa', m.fa); break;
      case 'synen': fillCol(state.rows, 'en', m.en); break;
      case 'antfa': fillCol(state.antRows, 'fa', m.fa); break;
      case 'anten': fillCol(state.antRows, 'en', m.en); break;
      case 'off':
        state.resLang = m.lang;
        els.word.textContent = m.word;
        els.fa.className = 'fa';
        els.fa.textContent = '';
        els.syns.append(h('div', 'muted', t((m.lang === 'de' ? 'German' : 'English') + ' lookups are turned off in Settings (right-click the icon, then Options).')));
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
        els.ld.classList.remove('on');
        releaseHold();
        for (const r of [...state.rows, ...state.antRows]) {
          r.fa.classList.remove('sk');
          r.en.classList.remove('sk');
        }
        els.fa.classList.remove('sk');
        break;
      case 'err':
        els.ld.classList.remove('on');
        releaseHold();
        els.fa.className = 'fa';
        els.fa.textContent = '';
        els.syns.append(h('div', 'err', t('Could not get the data. Check your internet connection and try again.')));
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
      if (!enabled || inUi(e)) return;
      if (e.detail === 2) return; // double-click is handled as a whole-sentence lookup
      const x = e.clientX;
      const y = e.clientY;
      setTimeout(() => {
        const full = (window.getSelection()?.toString() || '').replace(/\s+/g, ' ').trim();
        selLine = LATIN.test(full) ? full : '';
        linePin();
        const text = selectedText();
        lineWordHover(text && !/\s/.test(text) && text.length <= 40 && LATIN.test(text) ? text : '');
        if (!text || text.length > MAX_LEN || text.split(' ').length > MAX_WORDS || !LATIN.test(text)) return;
        if (text === state.text && panel && panel.style.display === 'block') return;
        const sel = window.getSelection();
        state.range = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
        state.fx = x;
        state.fy = y;
        state.auto = false;
        lookup(text, '');
        pinFor(x, y, state.range);
        if (sentHover && hasHL) {
          lastMove = { x, y };
          if (!moveTimer) moveTimer = setTimeout(updateHover, 70);
        }
      }, 20);
    },
    true
  );

  document.addEventListener(
    'mousedown',
    (e) => {
      if (inUi(e)) return;
      if (panel && panel.style.display === 'block') {
        // a plain left click on another word keeps the card so the click handler replaces it; non-word clicks close immediately
        if (autoTr && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && wordAt(e.clientX, e.clientY)) return;
        closePanel();
        state.text = '';
      }
    },
    true
  );


  // ---- Sentence under the mouse: yellow highlight + bracket; double-click shows the whole sentence's meaning ----
  // Uses the CSS Custom Highlight API, so the page DOM and the user's own text selection are never touched.
  const hasHL = !!(globalThis.CSS && globalThis.CSS.highlights) && typeof Highlight !== 'undefined';
  let hov = null;
  let lastMove = null;
  let moveTimer = 0;
  const MAX_SENT = 600;


  // Highlight colours fade in and out (::highlight cannot use CSS transitions, so the alpha is animated here).
  // colours come from Settings (theme or custom); the opacity of each kind of highlight is fixed
  const HL_ALPHA = { 'slb-hover': 0.3, 'slb-pin': 0.4, 'slb-active': 0.7, 'slb-word': 0.45, 'slb-hword': 0.5, 'slb-sel': 0.5 };
  const HL_KEY = { 'slb-hover': 'hover', 'slb-pin': 'pin', 'slb-active': 'active', 'slb-word': 'word', 'slb-hword': 'hword', 'slb-sel': 'active' };
  const hexRgb = (hx) => [1, 3, 5].map((i) => parseInt(hx.slice(i, i + 2), 16));
  const HL_COLOR = {};
  function rebuildHL() {
    const k = hlCols.a || 1; // theme strength: dark-page palettes use a lower value, pale palettes a higher one
    for (const n of Object.keys(HL_ALPHA)) HL_COLOR[n] = [...hexRgb(hlCols[HL_KEY[n]]), Math.min(0.95, HL_ALPHA[n] * k * hlOp)];
  }
  // Two palettes: one for light pages, one for dark pages (the dark one is optional). The page decides which is used.
  const COL_KEYS = ['hover', 'pin', 'active', 'word', 'hword'];
  const DEFAULT_LIGHT = { hover: '#fb923c', pin: '#facc15', active: '#facc15', word: '#22c55e', hword: '#f97316', a: 1 };
  const DEFAULT_DARK = { hover: '#fb923c', pin: '#fbbf24', active: '#f59e0b', word: '#4ade80', hword: '#fdba74', a: 0.8 };
  let colsLight = { ...DEFAULT_LIGHT };
  let colsDark = { ...DEFAULT_DARK };
  let pageDark = false;
  function cleanCols(obj, base) {
    const next = { ...base };
    for (const k of COL_KEYS) {
      const v = obj && obj[k];
      if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) next[k] = v;
    }
    const a = obj && Number(obj.a);
    next.a = a > 0 ? Math.max(0.3, Math.min(1.6, a)) : base.a || 1;
    return next;
  }
  function setColors(light, dark, isDefault) {
    colsLight = isDefault ? { ...DEFAULT_LIGHT } : cleanCols(light, DEFAULT_LIGHT);
    colsDark = isDefault ? { ...DEFAULT_DARK } : dark ? cleanCols(dark, colsLight) : null;
    applyPalette(true);
  }
  function applyPalette(force) {
    const use = pageDark && colsDark ? colsDark : colsLight;
    if (!force && use === hlCols) return;
    hlCols = use;
    rebuildHL();
    paintHL();
    if (hb) { hb.paths.hov.setAttribute('stroke', hlCols.hover); hb.paths.pin.setAttribute('stroke', hlCols.pin); }
    if (cardTheme === 'auto') applyCardTheme();
  }
  // Is the page dark where the mouse is? Walk up from the element under the mouse to the first visible background.
  function detectDark(x, y) {
    try {
      let el = document.elementFromPoint(x, y);
      while (el && el !== document.documentElement.parentNode) {
        const m = getComputedStyle(el).backgroundColor.match(/rgba?\(([^)]+)\)/);
        if (m) {
          const p = m[1].split(',').map((v) => parseFloat(v));
          if (p.length < 4 || p[3] > 0.5) return 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2] < 128;
        }
        el = el.parentElement;
      }
    } catch {}
    return false;
  }
  rebuildHL();
  // ---- translation line at the bottom of the page ----
  // Two rows: the sentence you selected / clicked stays there (marked with the "pin" colour); the sentence under the mouse is shown
  // below it while the mouse is on it (marked with the "hover" colour). Each row shows Persian and/or English.
  let lineHost = null, lineEl = null;
  const lineRows = {}; // slot -> { row, fa, en, text, t }
  const lineMem = new Map();
  function lineBuild() {
    if (lineHost) { keepAttached(lineHost, document.body); return; }
    lineHost = document.createElement('div');
    lineHost.style.cssText = 'all:initial;position:fixed;left:0;right:0;bottom:0;width:auto;height:auto;z-index:2147483647;pointer-events:none;';
    const r = lineHost.attachShadow({ mode: 'closed' });
    const st = document.createElement('style');
    st.textContent = `:host(.top) .l { margin: 10px auto 0; }
      :host(.side) .l { max-width: 100%; }
      .l { box-sizing: border-box; margin: 0 auto 10px; width: fit-content; max-width: calc(100% - 24px); padding: 4px 6px; border-radius: var(--radius, 10px);
      background: var(--bg, rgba(8,13,26,.97)); color: #f8fafc; font: 15px/1.55 "Segoe UI", Tahoma, system-ui, sans-serif; box-shadow: 0 6px 22px rgba(0,0,0,.3);
      opacity: 0; transform: translateY(6px); transition: opacity var(--t, 250ms) ease, transform var(--t, 250ms) ease; }
      .l.on { opacity: 1; transform: none; }
      .r { padding: 4px 10px; border-left: 3px solid var(--c, #facc15); border-radius: 2px; margin: 3px 0;
        background: color-mix(in srgb, var(--c, #facc15) var(--tint, 20%), transparent); transition: background-color var(--t, 250ms) ease; }
      .r[hidden] { display: none; }
      .r { position: relative; overflow: hidden; max-height: 900px; transition: opacity var(--t, 250ms) ease, max-height var(--t, 250ms) ease, margin var(--t, 250ms) ease, padding var(--t, 250ms) ease, background-color var(--t, 250ms) ease; }
      .r.out { opacity: 0; max-height: 0; margin-top: 0; margin-bottom: 0; padding-top: 0; padding-bottom: 0; }
      .r.hasspk { padding-right: 38px; }
      .fa mark, .en mark { background: var(--c, #facc15); color: #0f172a; border-radius: 4px; padding: 0 3px; font-weight: 700; }
      .spk { position: absolute; top: 4px; right: 6px; pointer-events: auto; cursor: pointer; border: none; background: rgba(255,255,255,.12); color: #fff; font-size: 15px; line-height: 1; padding: 5px 7px; border-radius: 7px; }
      .spk:hover { background: rgba(255,255,255,.28); }
      .spk.playing { background: rgba(99,102,241,.55); }
      .fa { direction: rtl; text-align: right; font-family: var(--fa-font, Vazirmatn, Tahoma, "Segoe UI", sans-serif); color: var(--fa-color, #ffffff); font-size: var(--fa-size, 16.5px); font-weight: var(--fa-weight, 600); }
      .en { direction: ltr; text-align: left; font-family: var(--en-font, "Segoe UI", Tahoma, system-ui, sans-serif); color: var(--en-color, #7dd3fc); font-size: var(--en-size, 15px); font-weight: var(--en-weight, 500); }
      .fa:empty, .en:empty { display: none; }
      .sp { display: none; align-items: center; gap: 8px; min-height: 24px; }
      .r.wait .sp { display: flex; }
      .r.wait .fa, .r.wait .en { display: none; }
      .sp i { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(255,255,255,.25); border-top-color: var(--c, #facc15); animation: spin .8s linear infinite; }
      .sp b { flex: 1; max-width: 220px; height: 10px; border-radius: 5px; background: linear-gradient(90deg, rgba(255,255,255,.08), rgba(255,255,255,.28), rgba(255,255,255,.08)); background-size: 200% 100%; animation: shim 1.2s linear infinite; }
      @keyframes spin { to { transform: rotate(360deg); } }
      @keyframes shim { from { background-position: 100% 0; } to { background-position: 0 0; } }
      .fa + .en { margin-top: 3px; }`;
    lineEl = document.createElement('div');
    lineEl.className = 'l';
    for (const slot of ['pin', 'hov']) {
      const row = document.createElement('div'); row.className = 'r'; row.hidden = true;
      const fa = document.createElement('div'); fa.className = 'fa';
      const en = document.createElement('div'); en.className = 'en';
      const sp = document.createElement('div'); sp.className = 'sp';
      sp.append(document.createElement('i'), document.createElement('b'));
      row.append(sp, fa, en);
      if (slot === 'pin') {
        // read aloud: the selected / clicked text is spoken in its own language
        const spk = document.createElement('button');
        spk.className = 'spk'; spk.textContent = '🔊'; spk.title = SBI18N.t('Read aloud', uiLang);
        spk.addEventListener('mousedown', (e) => e.preventDefault()); // keep the selection
        spk.addEventListener('click', () => {
          const txt = lineRows.pin && lineRows.pin.text;
          if (txt) {
            spk.classList.add('playing');
            try {
              chrome.runtime.sendMessage({ type: 'speak', text: txt, lang: 'auto', audio: '' })
                .then(() => spk.classList.remove('playing'), () => spk.classList.remove('playing'));
            } catch { spk.classList.remove('playing'); }
          }
        });
        row.append(spk);
        row.classList.add('hasspk');
      }
      lineEl.append(row);
      lineRows[slot] = { row, fa, en, text: '', t: 0 };
    }
    r.append(st, lineEl);
    lineHost.style.setProperty('--t', animMs + 'ms');
    (document.body || document.documentElement).append(lineHost);
    topLayer(lineHost);
    applyLineStyle();
    lineAvoid(lineCard && lineCard.bottom, lineCard && lineCard.left, lineCard && lineCard.right, lineCard && lineCard.top);
  }
  // When the pop-up card reaches down into the area of the bottom translation line, the line steps aside: to the free space on
  // the left of the card (or on its right) so both stay where they are; only when neither side has room (at least 260 px)
  // the line moves to the top of the page. It slides there (FLIP) and goes back to the bottom when the card is gone.
  // Style of the translation line chosen in Settings (font, size, weight, colours, background, row tint, corner radius)
  let lineStyle = null;
  function setLineStyle(o) {
    lineStyle = o && typeof o === 'object' ? o : null;
    applyLineStyle();
  }
  function applyLineStyle() {
    if (!lineHost) return;
    const st = lineHost.style;
    const keys = ['--fa-font', '--en-font', '--fa-size', '--en-size', '--fa-weight', '--en-weight', '--fa-color', '--en-color', '--bg', '--tint', '--radius'];
    const o = lineStyle;
    if (!o) { for (const k of keys) st.removeProperty(k); return; }
    const font = (v) => (typeof v === 'string' && /^[\w\s,"'()-]{1,160}$/.test(v) ? v : null);
    const num = (v, lo, hi) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : null);
    const col = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
    const set = (k, v) => (v == null ? st.removeProperty(k) : st.setProperty(k, v));
    set('--fa-font', font(o.faFont));
    set('--en-font', font(o.enFont));
    const fs = num(o.faSize, 10, 40), es = num(o.enSize, 10, 40);
    set('--fa-size', fs == null ? null : fs + 'px');
    set('--en-size', es == null ? null : es + 'px');
    const fw = num(o.faWeight, 100, 900), ew = num(o.enWeight, 100, 900);
    set('--fa-weight', fw == null ? null : String(fw));
    set('--en-weight', ew == null ? null : String(ew));
    set('--fa-color', col(o.faColor));
    set('--en-color', col(o.enColor));
    const bg = col(o.bg), op = num(o.bgOp, 20, 100);
    set('--bg', bg ? 'rgba(' + [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16)).join(',') + ',' + (op == null ? 97 : op) / 100 + ')' : null);
    const tint = num(o.tint, 0, 50), rad = num(o.radius, 0, 24);
    set('--tint', tint == null ? null : tint + '%');
    set('--radius', rad == null ? null : rad + 'px');
  }
  let lineOrderTop = null;
  let lineCard = null; // { bottom, left, right } of the card, or null
  // The line chooses its place only when the card has settled: its position and size are the same as 300 ms ago and the data
  // has loaded (checked on a timer that is NOT restarted by every resize, so a card that keeps resizing cannot block it forever;
  // after about 4 s the decision is made anyway).
  let lineAvoidT = 0;
  let lineAvoidKey = '';
  let lineAvoidTries = 0;
  const lineCardKey = () => (lineCard ? [lineCard.bottom, lineCard.left, lineCard.right, lineCard.top].map(Math.round).join() : '');
  function lineAvoid(bottom, left, right, top) {
    lineCard = bottom == null ? null : { bottom, left, right, top };
    if (bottom == null) {
      clearTimeout(lineAvoidT);
      lineAvoidT = setTimeout(() => { lineAvoidT = 0; lineAvoidNow(); }, animMs + 20);
      return;
    }
    if (lineAvoidT) return;
    lineAvoidKey = lineCardKey();
    lineAvoidTries = 0;
    lineAvoidT = setTimeout(lineAvoidWait, Math.max(500, animMs + 100));
  }
  function lineAvoidWait() {
    lineAvoidT = 0;
    const key = lineCardKey();
    const loading = !!(lineCard && els.ld && els.ld.classList.contains('on'));
    if ((key !== lineAvoidKey || loading) && ++lineAvoidTries < 14) {
      lineAvoidKey = key;
      lineAvoidT = setTimeout(lineAvoidWait, 300);
      return;
    }
    lineAvoidNow();
  }
  function lineAvoidNow() {
    if (!lineHost) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    // the line stays at the bottom centre unless it would really touch the card: compare the card with the box the line
    // would have there (its width follows the length of the text, at most 900 px)
    let textLen = 0;
    for (const k of ['pin', 'hov']) {
      const r = lineRows[k];
      if (r && !r.row.hidden) textLen = Math.max(textLen, r.fa.textContent.length, r.en.textContent.length);
    }
    const lw = Math.min(W - 24, Math.max(220, textLen * 8 + 60));
    const lh = lineEl ? Math.max(lineEl.offsetHeight, 40) : 60;
    const box = { l: (W - lw) / 2 - 8, r: (W + lw) / 2 + 8, t: H - 10 - lh - 8, b: H };
    const hits = !!lineCard && lineCard.left < box.r && lineCard.right > box.l && lineCard.top < box.b && lineCard.bottom > box.t;
    let mode = 'bottom';
    if (hits) {
      // card in the left half -> line goes to the right of it; card in the right half -> line goes to the left of it
      const freeL = lineCard.left - 12 >= 260;
      const freeR = W - lineCard.right - 12 >= 260;
      const prefRight = (lineCard.left + lineCard.right) / 2 < W / 2;
      if (prefRight ? freeR : freeL) mode = prefRight ? 'right' : 'left';
      else if (prefRight ? freeL : freeR) mode = prefRight ? 'left' : 'right';
      else mode = 'top';
    }
    const st = lineHost.style;
    const visible = lineEl && lineEl.classList.contains('on');
    const r0 = visible ? lineEl.getBoundingClientRect() : null;
    lineHost.classList.toggle('top', mode === 'top');
    lineHost.classList.toggle('side', mode === 'left' || mode === 'right');
    // the selected / clicked row sits on the outer edge (bottom of the page, or top when the line is at the top);
    // the hovered sentence is shown on the inner side of it
    const atTop = mode === 'top';
    if (lineOrderTop !== atTop && lineRows.pin && lineRows.hov) {
      lineOrderTop = atTop;
      lineEl.append(...(atTop ? [lineRows.pin.row, lineRows.hov.row] : [lineRows.hov.row, lineRows.pin.row]));
    }
    st.setProperty('top', mode === 'top' ? '0' : 'auto');
    st.setProperty('bottom', mode === 'top' ? 'auto' : '0');
    st.setProperty('left', mode === 'right' ? lineCard.right + 12 + 'px' : mode === 'left' ? '12px' : '0');
    st.setProperty('right', mode === 'left' ? W - lineCard.left + 12 + 'px' : mode === 'right' ? '12px' : '0');
    if (!r0) return;
    const r1 = lineEl.getBoundingClientRect();
    const dx = r0.left - r1.left;
    const dy = r0.top - r1.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    st.setProperty('transition', 'none');
    st.setProperty('transform', 'translate(' + dx + 'px,' + dy + 'px)');
    void lineHost.offsetHeight;
    st.setProperty('transition', 'transform calc(var(--t, 250ms) * 1.4) ease');
    st.setProperty('transform', 'none');
  }
  function lineRefresh() {
    if (!lineEl) return;
    const any = Object.values(lineRows).some((s) => !s.row.hidden);
    lineEl.classList.toggle('on', any);
    if (lineCard) lineAvoid(lineCard.bottom, lineCard.left, lineCard.right, lineCard.top); // text appeared/changed: check again
  }
  // The word that is selected / clicked is marked in the translated sentence: its own translation(s) are looked up (one small request,
  // saved locally) and found in the Persian / English row.
  let markWord = '';
  let markCands = { fa: [], en: [] };
  let markT = 0;
  const markMem = new Map();
  function lineWordHover(word) {
    clearTimeout(markT);
    word = (word || '').trim();
    if (word === markWord) return;
    markWord = word;
    markCands = { fa: [], en: [] };
    lineMarks();
    if (!word || !lineTr) return;
    markT = setTimeout(() => {
      const key = (showFa ? 'f' : '-') + (showEn ? 'e' : '-') + word.toLowerCase();
      const done = (r) => { if (markWord !== word) return; markCands = r || { fa: [], en: [] }; lineMarks(); };
      if (markMem.has(key)) { done(markMem.get(key)); return; }
      try {
        chrome.runtime.sendMessage({ type: 'wordTr', text: word, fa: showFa, en: showEn }).then((r) => {
          if (markMem.size > 300) markMem.clear();
          markMem.set(key, r);
          done(r);
        }, () => {});
      } catch {}
    }, 120);
  }
  const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function findMark(raw, cands, persian) {
    const list = [...new Set(cands.map((c) => c.replace(/[.,;:!?"“”()]/g, '').trim()).filter((c) => c.length >= 2))].sort((a, b) => b.length - a.length);
    for (const c of list) {
      const core = escRe(c).replace(/\s+/g, '\\s+');
      const re = persian
        ? new RegExp('(?<![\\p{L}\\u200c])(?:(?:نمی|می)\u200c?)?' + core + '\\p{L}{0,3}(?![\\p{L}])', 'iu')
        : new RegExp('(?<![\\p{L}\\p{N}])' + core + '\\p{L}{0,3}(?![\\p{L}\\p{N}])', 'iu');
      const m = re.exec(raw);
      if (m) return { i: m.index, len: m[0].length };
    }
    return null;
  }
  function lineMarks() {
    for (const slot of ['pin']) {
      const r = lineRows[slot];
      if (!r) continue;
      const here = markWord && r.text && r.text.toLowerCase().includes(markWord.toLowerCase());
      for (const [el, cands, persian] of [[r.fa, markCands.fa, true], [r.en, markCands.en, false]]) {
        const raw = el.textContent;
        const hit = here && raw ? findMark(raw, cands, persian) : null;
        if (!hit) { if (el.firstElementChild) el.textContent = raw; continue; }
        const mk = document.createElement('mark');
        mk.textContent = raw.slice(hit.i, hit.i + hit.len);
        el.textContent = '';
        el.append(raw.slice(0, hit.i), mk, raw.slice(hit.i + hit.len));
      }
    }
  }
  let hovWant = '';
  // A row fades out (text and background together, the row collapses) instead of vanishing at once; it fades in when it comes back.
  function rowHide(s) {
    if (s.row.hidden) { lineRefresh(); return; }
    clearTimeout(s.ht);
    s.row.classList.add('out');
    s.ht = setTimeout(() => { s.row.hidden = true; s.row.classList.remove('out'); lineRefresh(); }, animMs + 40);
    lineRefresh();
  }
  function rowShow(s) {
    clearTimeout(s.ht);
    if (s.row.hidden) {
      s.row.classList.add('out');
      s.row.hidden = false;
      void s.row.offsetWidth;
    }
    s.row.classList.remove('out');
  }
  function lineSet(slot, text) {
    if (!lineTr || (!showFa && !showEn)) text = '';
    text = (text || '').replace(/\s+/g, ' ').trim();
    if (text.length < 2 || text.length > 1200) text = '';
    // the hovered sentence is not translated a second time when the fixed row (selection / clicked sentence) already covers it
    if (slot === 'hov') {
      hovWant = text;
      const pt = lineRows.pin && lineRows.pin.text;
      if (text && pt) {
        const nrm = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
        if (nrm(pt).includes(nrm(text))) text = '';
      }
    }
    if (!text && !lineRows[slot]) return;
    if (text) lineBuild();
    const s = lineRows[slot];
    if (!s) return;
    clearTimeout(s.t);
    if (text === s.text) return;
    s.text = text;
    if (slot === 'pin') lineSet('hov', hovWant); // the fixed row changed: check the hover row again
    if (!text) { s.row.classList.remove('wait'); rowHide(s); return; }
    s.row.style.setProperty('--c', slot === 'pin' ? hlCols.pin : hlCols.hover);
    const show = (r) => {
      if (s.text !== text) return;
      s.row.classList.remove('wait');
      if (!r || (!r.fa && !r.en)) { rowHide(s); return; }
      lineHost.style.setProperty('--t', animMs + 'ms');
      s.fa.textContent = r.fa || '';
      s.en.textContent = r.en || '';
      rowShow(s);
      lineRefresh();
      lineMarks();
    };
    const key = (showFa ? 'f' : '-') + (showEn ? 'e' : '-') + text;
    if (lineMem.has(key)) { show(lineMem.get(key)); return; }
    // the row appears at once in a loading state; the text replaces it when the translation arrives.
    // First the local database is asked (instant answer, no download); only without a saved answer the translation is requested.
    s.fa.textContent = '';
    s.en.textContent = '';
    s.row.classList.add('wait');
    lineHost.style.setProperty('--t', animMs + 'ms');
    rowShow(s);
    lineRefresh();
    try {
      chrome.runtime.sendMessage({ type: 'lineTr', text, fa: showFa, en: showEn, cacheOnly: true }).then((r) => {
        if (r && s.text === text) { clearTimeout(s.t); if (lineMem.size > 600) lineMem.clear(); lineMem.set(key, r); show(r); }
      }, () => {});
    } catch {}
    s.t = setTimeout(() => {
      try {
        chrome.runtime.sendMessage({ type: 'lineTr', text, fa: showFa, en: showEn }).then((r) => {
          if (r) { if (lineMem.size > 600) lineMem.clear(); lineMem.set(key, r); }
          show(r);
        }, () => { if (s.text === text) { s.row.classList.remove('wait'); rowHide(s); } });
      } catch { s.row.classList.remove('wait'); rowHide(s); }
    }, slot === 'pin' ? 0 : 60);
  }
  const lineHide = () => lineSet('hov', '');
  const lineShow = (range) => lineSet('hov', range.toString());
  // Whatever text is selected with the mouse (one word or more) is translated as a whole in the fixed (pin) row.
  let selLine = '';
  const linePin = () => lineSet('pin', selLine || (state.pin ? state.pin.toString() : ''));
  document.addEventListener('selectionchange', () => {
    if (selLine && !(window.getSelection()?.toString() || '').trim()) { selLine = ''; linePin(); }
  });
  let hlStep = 0.134; // alpha per frame: the highlight fade lasts about half of the animation time
  const hlAlpha = {};
  const hlRange = {};
  const hlTarget = {};
  let hlSheet = null;
  let hlRaf = 0;
  if (hasHL) {
    try {
      hlSheet = new CSSStyleSheet();
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, hlSheet];
    } catch {}
  }
  function paintHL() {
    if (!hlSheet) return;
    let css = '';
    for (const [n, col] of Object.entries(HL_COLOR)) {
      css += `::highlight(${n}){background-color:rgba(${col[0]},${col[1]},${col[2]},${((hlAlpha[n] || 0) * col[3]).toFixed(3)});}`;
    }
    try { hlSheet.replaceSync(css); } catch {}
  }
  function stepHL() {
    hlRaf = 0;
    let busy = false;
    for (const n of Object.keys(HL_COLOR)) {
      const a = hlAlpha[n] || 0;
      const t = hlTarget[n] || 0;
      if (a === t) continue;
      const next = a < t ? Math.min(t, a + hlStep) : Math.max(t, a - hlStep);
      hlAlpha[n] = next;
      if (next === 0) {
        globalThis.CSS.highlights.delete(n);
        hlRange[n] = null;
      }
      if (next !== t) busy = true;
    }
    paintHL();
    if (busy) hlRaf = requestAnimationFrame(stepHL);
  }
  function hlOn(name) {
    return name === 'slb-sel' ? true : name === 'slb-hover' || name === 'slb-hword' ? sentHover : name === 'slb-pin' ? hlPin : name === 'slb-word' ? hlWord : hlActive;
  }
  function setHL(name, range) {
    if (!hasHL) return;
    if (range && !hlOn(name)) range = null;
    if (range) {
      const hl = new Highlight(range);
      hl.priority = name === 'slb-sel' ? 4 : name === 'slb-hword' ? 3 : name === 'slb-word' ? 2 : name === 'slb-active' ? 1 : 0;
      const old = hlRange[name];
      const changed = !old || !hlAlpha[name] || !sameRange(old, range);
      hlRange[name] = range;
      globalThis.CSS.highlights.set(name, hl);
      if (changed && name !== 'slb-hword') hlAlpha[name] = 0; // a new sentence/word fades in (the hovered word just follows the mouse)
      hlTarget[name] = 1;
    } else {
      hlTarget[name] = 0;
    }
    if (!hlRaf) hlRaf = requestAnimationFrame(stepHL);
  }

  // The text the mouse selects is drawn with our own highlight (CSS Highlight API) and the browser default selection colour is
  // hidden while it exists, so the selection looks the same on every page and is not just a hover. No page DOM is touched.
  let nativeSelSheet = null;
  function nativeSelOff(off) {
    try {
      if (!nativeSelSheet) {
        nativeSelSheet = new CSSStyleSheet();
        nativeSelSheet.replaceSync('::selection{background-color:transparent !important;}');
      }
      const rest = document.adoptedStyleSheets.filter((x) => x !== nativeSelSheet);
      document.adoptedStyleSheets = off ? [...rest, nativeSelSheet] : rest;
    } catch {}
  }
  let selShown = false;
  function paintSelection() {
    if (!hasHL) return;
    const a = document.activeElement;
    const editing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
    const sel = window.getSelection();
    const txt = sel && sel.rangeCount && !sel.isCollapsed ? sel.toString().trim() : '';
    if (!enabled || editing || !txt) {
      if (selShown) { selShown = false; setHL('slb-sel', null); nativeSelOff(false); }
      return;
    }
    const wasShown = selShown;
    selShown = true;
    nativeSelOff(true);
    setHL('slb-sel', sel.getRangeAt(0).cloneRange());
    hlAlpha['slb-sel'] = 1; // follows the mouse while dragging: no fade-in
    hlTarget['slb-sel'] = 1;
    paintHL();
    if (!wasShown && !hlRaf) hlRaf = requestAnimationFrame(stepHL);
  }
  document.addEventListener('selectionchange', paintSelection);
  // One bracket per text line. Inner line ends get an arrow head instead of a tick, so a sentence that wraps
  // onto the next line reads as one continuous bracket.
  function groupLines(rects) {
    const lines = [];
    for (const r of rects) {
      const ln = lines.find((l) => Math.abs(l.top - r.top) < 4);
      if (ln) {
        ln.left = Math.min(ln.left, r.left);
        ln.right = Math.max(ln.right, r.right);
        ln.bottom = Math.max(ln.bottom, r.bottom);
      } else {
        lines.push({ top: r.top, left: r.left, right: r.right, bottom: r.bottom });
      }
    }
    return lines.sort((a, b) => a.top - b.top);
  }
  // opts.skip: index of a line that is drawn elsewhere (its own marks are added, not its bar)
  function bracketPath(lines, skip, dy = 0) {
    let d = '';
    const n = lines.length;
    lines.forEach((l, i) => {
      const L = Math.max(0, l.left);
      const R = Math.min(window.innerWidth, l.right);
      const y0 = l.bottom + 1 + dy;
      const y1 = y0 + 6;
      if (i !== skip) {
        d += `M${L} ${i === 0 ? y0 : y1}`;
        if (i === 0) d += ` V${y1}`;
        d += ` H${R}`;
        if (i === n - 1) d += ` V${y0}`;
      }
      if (n > 1 && i < n - 1) d += ` M${R - 6} ${y1 - 4} L${R} ${y1} L${R - 6} ${y1 + 4}`; // continues below
      if (n > 1 && i > 0) d += ` M${L} ${y1 - 4} L${L + 6} ${y1} L${L} ${y1 + 4}`; // continued from above
    });
    return d;
  }

  // Small separate overlay with two amber brackets: one under the sentence the mouse is over ("hov") and one under
  // the sentence of the word that was clicked / selected ("pin"). So up to two sentences are highlighted at once.
  let hb = null;
  let hbHost = null;
  function sentBracket(slot, range, dy) {
    if (hb) keepAttached(hb.hostEl);
    if (!hb) {
      const hostEl = document.createElement('div');
      hostEl.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('style', 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;overflow:visible;');
      const paths = {};
      for (const k of ['hov', 'pin']) {
        const path = document.createElementNS(NS, 'path');
        for (const [a, v] of Object.entries({ fill: 'none', stroke: k === 'hov' ? hlCols.hover : hlCols.pin, 'stroke-width': '2.2',
          'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) path.setAttribute(a, v);
        path.setAttribute('style', 'transition:opacity var(--t, 250ms) ease,stroke var(--t, 250ms) ease;opacity:0;');
        svg.append(path);
        paths[k] = path;
      }
      hbHost = hostEl;
      hostEl.style.setProperty('--t', animMs + 'ms');
      hostEl.attachShadow({ mode: 'closed' }).append(svg);
      document.documentElement.appendChild(hostEl);
      topLayer(hostEl);
      hb = { hostEl, svg, paths };
    }
    let rects = [];
    try { rects = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1); } catch {}
    const p = hb.paths[slot];
    if (rects.length) {
      p.setAttribute('d', bracketPath(groupLines(rects), -1, dy));
      p.style.opacity = '1';
    } else {
      p.style.opacity = '0';
    }
  }
  function hideBracket(slot) {
    if (hb) hb.paths[slot].style.opacity = '0';
  }
  function hoverBracket(range) {
    sentBracket('hov', range, 0);
  }
  function sameRange(a, b) {
    try {
      return a.compareBoundaryPoints(Range.START_TO_START, b) === 0 && a.compareBoundaryPoints(Range.END_TO_END, b) === 0;
    } catch {
      return false;
    }
  }
  function showHover() {
    if (!hov) return;
    if (state.pin && (hlPin || state.pinCard) && sameRange(hov.range, state.pin)) {
      setHL('slb-hover', null);
      hideBracket('hov');
    } else {
      setHL('slb-hover', hov.range);
      // while a word is selected/clicked, sentences are only highlighted, no bracket under them
      if (state.pin && !state.pinCard) hideBracket('hov');
      else hoverBracket(hov.range);
    }
  }
  // The sentence of the word that is being translated stays highlighted while its card is open.
  // cardOwned: the card itself is the sentence translation (it draws its own bracket).
  function setPin(s, cardOwned) {
    setHL('slb-pin', null);
    setHL('slb-active', null);
    hideBracket('pin');
    state.pin = s ? s.range.cloneRange() : null;
    state.pinCard = !!cardOwned;
    linePin();
    if (s && hasHL) {
      if (cardOwned) setHL('slb-active', state.pin);
      else setHL('slb-pin', state.pin);
    }
    showHover();
  }
  function pinFor(x, y, range) {
    let s = sentenceAt(x, y);
    if (!s && range) {
      try {
        const r = Array.from(range.getClientRects()).find((q) => q.width > 1 && q.height > 1);
        if (r) s = sentenceAt(r.left + Math.min(r.width / 2, 20), r.top + r.height / 2);
      } catch {}
    }
    setPin(s, false);
  }
  function clearHover() {
    hov = null;
    lineHide();
    setHL('slb-hover', null);
    setHL('slb-hword', null);
    setDotCursor(false);
    hideBracket('hov');
  }
  function clearActive() {
    setHL('slb-active', null);
    setHL('slb-pin', null);
    setHL('slb-word', null);
    lineWordHover('');
    hideBracket('pin');
    state.pin = null;
    state.pinCard = false;
    linePin();
    showHover();
  }

  function caretAt(x, y) {
    if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(x, y);
      return p ? { node: p.offsetNode, offset: p.offset } : null;
    }
    if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(x, y);
      return r ? { node: r.startContainer, offset: r.startOffset } : null;
    }
    return null;
  }

  // extraTop: more room above the text (sentences get 5 px more so the highlight does not drop away too quickly)
  function inRects(range, x, y, extraTop = 0) {
    try {
      for (const r of range.getClientRects()) {
        if (x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 3 - extraTop && y <= r.bottom + 3) return true;
      }
    } catch {}
    return false;
  }

  const SKIP = 'a[href],input,textarea,select,button,[contenteditable],script,style,noscript,pre,code,svg';
  let segLang = '';
  let segInst = null;

  function sentenceAt(x, y) {
    const caret = caretAt(x, y);
    if (!caret || !caret.node || caret.node.nodeType !== 3) return null;
    const hit = caret.node;
    const parent = hit.parentElement;
    if (!parent || parent.closest(SKIP) || (host && host.contains(parent))) return null;

    // nearest non-inline ancestor = the "paragraph"
    const dispCache = new Map();
    const getDisp = (el) => {
      let d = dispCache.get(el);
      if (d === undefined) { d = getComputedStyle(el).display; dispCache.set(el, d); }
      return d;
    };
    let block = parent;
    while (block !== document.body && block.parentElement) {
      const d = getDisp(block);
      if (d !== 'inline' && d !== 'contents') break;
      block = block.parentElement;
    }
    // collect its text nodes
    const parts = [];
    let text = '';
    // A line break (<br>) or a different block element (nested div/li/p, table cell...) ends a sentence even without a full stop:
    // a "\n" is put into the collected text there, so two lines/cells are never joined into one sentence.
    const blockOf = (n) => {
      let e = n.parentElement;
      while (e && e !== block) {
        const d = getDisp(e);
        if (d !== 'inline' && d !== 'contents' && d !== 'ruby') return e;
        e = e.parentElement;
      }
      return block;
    };
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => {
        if (n.nodeType === 1) return n.tagName === 'BR' ? NodeFilter.FILTER_ACCEPT : /^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        return n.parentElement && n.parentElement.closest('script,style,noscript') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });
    let lastBlock = null;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 1) { text += '\n'; continue; }
      const bo = blockOf(n);
      if (lastBlock && bo !== lastBlock && n.data.trim() && !text.endsWith('\n')) text += '\n';
      if (n.data.trim()) lastBlock = bo;
      parts.push({ node: n, start: text.length, end: text.length + n.data.length });
      text += n.data;
      if (text.length > 5000) break;
    }
    let idxBase = parts.find((p) => p.node === hit);
    let useParts = parts;
    let useText = text;
    if (!idxBase || text.length > 5000) {
      useParts = [{ node: hit, start: 0, end: hit.data.length }];
      useText = hit.data;
      idxBase = useParts[0];
    }
    const idx = Math.min(idxBase.start + caret.offset, useText.length - 1);

    let seg;
    try {
      const lang = (document.documentElement.lang || 'en').slice(0, 2);
      if (!segInst || segLang !== lang) { segLang = lang; segInst = new Intl.Segmenter(lang, { granularity: 'sentence' }); }
      seg = [...segInst.segment(useText)];
    } catch {
      return null;
    }
    const s = seg.find((g) => idx >= g.index && idx < g.index + g.segment.length);
    if (!s) return null;
    const lead = s.segment.length - s.segment.trimStart().length;
    const trail = s.segment.length - s.segment.trimEnd().length;
    let a = s.index + lead;
    let b = s.index + s.segment.length - trail;
    // never across a line break / block boundary
    const nl0 = useText.lastIndexOf('\n', idx) + 1;
    const nl1 = useText.indexOf('\n', idx);
    a = Math.max(a, nl0);
    if (nl1 >= 0) b = Math.min(b, nl1);
    if (b <= a) return null;
    const clean = useText.slice(a, b).replace(/\s+/g, ' ').trim();
    if (clean.length < 4 || clean.length > MAX_SENT || !LATIN.test(clean) || clean.split(' ').length < 2) return null;

    const at = (i, end) => {
      for (const p of useParts) {
        if (end ? i <= p.end : i < p.end) return { node: p.node, offset: Math.max(0, i - p.start) };
      }
      const last = useParts[useParts.length - 1];
      return { node: last.node, offset: last.node.data.length };
    };
    const st = at(a, false);
    const en = at(b, true);
    const range = document.createRange();
    try {
      range.setStart(st.node, st.offset);
      range.setEnd(en.node, en.offset);
    } catch {
      return null;
    }
    if (!inRects(range, x, y, 5)) return null;
    return { range, text: clean };
  }

  // While the mouse is over a sentence it turns into a dot, and the word under it is highlighted too.
  // A Windows-style arrow, drawn at 5% opacity: over a sentence the pointer is almost invisible (the highlight shows where the mouse is).
  let curOp = 0.15; // cursor opacity over sentences (Settings, default 15%)
  const dotCursor = () =>
    'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'20\' height=\'24\'%3E%3Cg opacity=\'' + curOp + '\'%3E%3Cpath d=\'M1.5 1.5v16l4.2-3.9 3 6.6 2.6-1.2-3-6.4h5.7z\' fill=\'white\' stroke=\'black\' stroke-width=\'1.2\' stroke-linejoin=\'round\'/%3E%3C/g%3E%3C/svg%3E") 1 1, default';
  function setCursorOp(pct) {
    const v = Number.isFinite(Number(pct)) && pct !== undefined && pct !== null ? Math.max(0, Math.min(100, Number(pct))) : 15;
    curOp = v / 100;
    dotSheet = null;
    if (dotOn) { dotOn = false; setDotCursor(true); }
  }
  let dotSheet = null;
  let dotOn = false;
  function setDotCursor(on) {
    if (on === dotOn) return;
    try {
      if (!dotSheet) {
        dotSheet = new CSSStyleSheet();
        dotSheet.replaceSync(`html, html * { cursor: ${dotCursor()} !important; }`);
      }
      const rest = document.adoptedStyleSheets.filter((x) => x !== dotSheet);
      document.adoptedStyleSheets = on ? [...rest, dotSheet] : rest;
      dotOn = on;
    } catch {}
  }
  function updateHoverWord() {
    if (!hov || !lastMove) return;
    const w = wordAt(lastMove.x, lastMove.y);
    setHL('slb-hword', w ? w.range : null);
    setDotCursor(true);
  }
  function updateHover() {
    moveTimer = 0;
    if (!lastMove || !enabled || !sentHover || !hasHL) return;
    if (!(hov && inRects(hov.range, lastMove.x, lastMove.y, 5))) {
      const s = sentenceAt(lastMove.x, lastMove.y);
      if (!s) {
        clearHover();
        return;
      }
      hov = s;
      lineShow(s.range);
      const dk = detectDark(lastMove.x, lastMove.y);
      if (dk !== pageDark) { pageDark = dk; applyPalette(); }
      showHover();
    }
    updateHoverWord();
  }

  document.addEventListener(
    'mousemove',
    (e) => {
      if (!enabled || !sentHover || !hasHL) return;
      if (inUi(e)) { setDotCursor(false); return; } // normal cursor over the card
      if (e.buttons) return; // keep what is highlighted

      lastMove = { x: e.clientX, y: e.clientY };
      if (!moveTimer) moveTimer = setTimeout(updateHover, 70);
    },
    true
  );
  document.addEventListener('mouseleave', clearHover);
  let scrollT = 0;
  let scrollRaf = 0;
  window.addEventListener('scroll', () => {
    if (hov) clearHover();
    if (!scrollRaf) {
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        if (panel && panel.style.display === 'block') fit();
      });
    }
    clearTimeout(scrollT);
    scrollT = setTimeout(updateHover, 120);
  }, true);
  // (a plain click on a word keeps the sentence highlight; dragging a selection clears it via mousemove)

  // Double-click: the whole sentence under the mouse is translated (instead of just the double-clicked word).
  document.addEventListener(
    'dblclick',
    (e) => {
      if (!enabled || e.button !== 0) return;
      if (inUi(e)) return;
      clearTimeout(clickTimer);
      const s = sentenceAt(e.clientX, e.clientY);
      if (!s) return;
      try { window.getSelection().removeAllRanges(); } catch {}
      setHL('slb-word', null);
      lineWordHover('');
      state.range = s.range.cloneRange();
      state.fx = e.clientX;
      state.fy = e.clientY;
      state.auto = false;
      lookup(s.text, '');
      setPin(s, true);
    },
    true
  );

  // ---- Click a word: it is translated and the card opens (no need to select it first) ----
  const SKIP_CLICK = 'a[href],input,textarea,select,button,[contenteditable],script,style,noscript,pre,code,svg';
  const WORDCH = /[\p{L}\p{M}'\u2019-]/u;

  function wordAt(x, y) {
    const caret = caretAt(x, y);
    if (!caret || !caret.node || caret.node.nodeType !== 3) return null;
    const node = caret.node;
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP_CLICK) || (host && host.contains(parent))) return null;
    const t = node.nodeValue;
    let s = Math.min(caret.offset, t.length);
    let e = s;
    while (s > 0 && WORDCH.test(t[s - 1])) s--;
    while (e < t.length && WORDCH.test(t[e])) e++;
    let w = t.slice(s, e);
    const lead = w.length - w.replace(/^['\u2019-]+/, '').length;
    w = w.replace(/^['\u2019-]+|['\u2019-]+$/g, '');
    if (w.length < 2 || w.length > 40 || !LATIN.test(w)) return null;
    s += lead;
    e = s + w.length;
    const range = document.createRange();
    range.setStart(node, s);
    range.setEnd(node, e);
    if (!inRects(range, x, y)) return null;
    return { range, text: w };
  }

  let clickTimer = 0;
  document.addEventListener(
    'click',
    (e) => {
      if (e.detail > 1) clearTimeout(clickTimer);
      if (!enabled || !autoTr || e.button !== 0 || e.detail > 1) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (inUi(e)) return;
      const x = e.clientX;
      const y = e.clientY;
      // wait a moment: a drag or double click makes a selection, which the selection handler translates
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => {
        if (window.getSelection().toString().trim()) return;
        const w = wordAt(x, y);
        if (!w) {
          // clicked somewhere that is not a word: close the card
          if (panel && panel.style.display === 'block') {
            closePanel();
            state.text = '';
          }
          return;
        }
        state.range = w.range;
        state.fx = x;
        state.fy = y;
        state.auto = true;
        lookup(w.text, '');
        setHL('slb-word', w.range);
        lineWordHover(w.text);
        pinFor(x, y, w.range);
      }, 200);
    },
    true
  );

  // Middle-click on a word: read it aloud (no card).
  document.addEventListener(
    'mousedown',
    (e) => {
      if (!enabled || e.button !== 1 || inUi(e)) return;
      if (wordAt(e.clientX, e.clientY)) e.preventDefault(); // no auto-scroll cursor
    },
    true
  );
  document.addEventListener(
    'auxclick',
    (e) => {
      if (!enabled || e.button !== 1 || inUi(e)) return;
      const w = wordAt(e.clientX, e.clientY);
      if (!w) return;
      e.preventDefault();
      try { chrome.runtime.sendMessage({ type: 'speak', text: w.text, lang: 'auto', audio: '' }); } catch {}
    },
    true
  );

  window.addEventListener('resize', () => {
    if (panel && panel.style.display === 'block') fit();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePanel();
  });
})();

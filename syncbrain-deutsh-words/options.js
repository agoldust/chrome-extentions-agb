const $ = (id) => document.getElementById(id);
let uiLang = 'en';
const tr = (t) => SBI18N.t(t, uiLang);
const say = (t, bad) => { $('msg').textContent = tr(t); $('msg').style.color = bad ? '#f87171' : '#4ade80'; };

const BOOLS = { langEn: true, langDe: true, showSyn: true, showAnt: true, autoTr: true, showFa: true, showEn: true, sentHover: true, lineTr: true, hlPin: true, hlWord: true, hlActive: true };
const HL_KEYS = [['hover', 'Sentence under the mouse'], ['hword', 'Word under the mouse'], ['pin', 'Sentence of the clicked word'], ['active', 'Sentence being translated'], ['word', 'Clicked word']];
// Colours are picked per kind of highlight. "a" is the strength: pale colours need more, bright colours on dark pages less.
// group: auto = one palette for light pages and one for dark pages (chosen from the page background); light / dark = for that kind of page only.
const THEMES = {
  auto: { name: 'Auto: warm (follows the page: light or dark)', group: 'auto',
    light: { hover: '#fb923c', hword: '#f97316', pin: '#facc15', active: '#facc15', word: '#22c55e', a: 1 },
    dark: { hover: '#fb923c', hword: '#fdba74', pin: '#fbbf24', active: '#f59e0b', word: '#4ade80', a: 0.8 } },
  autocool: { name: 'Auto: cool (follows the page: light or dark)', group: 'auto',
    light: { hover: '#0ea5e9', hword: '#0369a1', pin: '#6366f1', active: '#4f46e5', word: '#0d9488', a: 1 },
    dark: { hover: '#60a5fa', hword: '#93c5fd', pin: '#a78bfa', active: '#8b5cf6', word: '#34d399', a: 0.8 } },
  sunset: { name: 'Sunset', group: 'light', light: { hover: '#f43f5e', hword: '#be123c', pin: '#f59e0b', active: '#ea580c', word: '#9333ea', a: 1 } },
  forest: { name: 'Forest', group: 'light', light: { hover: '#4ade80', hword: '#166534', pin: '#a3e635', active: '#22c55e', word: '#15803d', a: 1.1 } },
  lavender: { name: 'Lavender', group: 'light', light: { hover: '#c4b5fd', hword: '#7c3aed', pin: '#f0abfc', active: '#d946ef', word: '#8b5cf6', a: 1.2 } },
  sand: { name: 'Sand (calm)', group: 'light', light: { hover: '#a8a29e', hword: '#57534e', pin: '#fcd34d', active: '#f59e0b', word: '#65a30d', a: 1.15 } },
  contrast: { name: 'High contrast', group: 'light', light: { hover: '#fde047', hword: '#2563eb', pin: '#fb923c', active: '#ef4444', word: '#16a34a', a: 1.3 } },
  midnight: { name: 'Midnight', group: 'dark', light: { hover: '#60a5fa', hword: '#93c5fd', pin: '#a78bfa', active: '#8b5cf6', word: '#34d399', a: 0.8 } },
  ember: { name: 'Ember', group: 'dark', light: { hover: '#fb923c', hword: '#fdba74', pin: '#fbbf24', active: '#f59e0b', word: '#4ade80', a: 0.8 } },
  aurora: { name: 'Aurora', group: 'dark', light: { hover: '#2dd4bf', hword: '#5eead4', pin: '#818cf8', active: '#6366f1', word: '#f472b6', a: 0.8 } },
  neon: { name: 'Neon', group: 'dark', light: { hover: '#22d3ee', hword: '#f472b6', pin: '#e879f9', active: '#a3e635', word: '#fb923c', a: 0.75 } },
  rosedark: { name: 'Rose', group: 'dark', light: { hover: '#fb7185', hword: '#fda4af', pin: '#fbbf24', active: '#f43f5e', word: '#a78bfa', a: 0.8 } },
  mono: { name: 'Mono', group: 'dark', light: { hover: '#94a3b8', hword: '#e2e8f0', pin: '#fde047', active: '#facc15', word: '#4ade80', a: 0.8 } },
};
const GROUPS = { auto: 'Follows the page', light: 'For light pages', dark: 'For dark pages' };
let curA = 1;
function readCols() {
  const cols = { a: curA };
  for (const [k] of HL_KEYS) cols[k] = $('col_' + k).value;
  return cols;
}
function setPickers(cols) {
  for (const [k] of HL_KEYS) $('col_' + k).value = cols[k];
  curA = cols.a || 1;
}
function buildColourUi() {
  const sel = $('hlTheme');
  for (const [g, label] of Object.entries(GROUPS)) {
    const og = document.createElement('optgroup');
    og.label = label;
    for (const [id, t] of Object.entries(THEMES)) if (t.group === g) og.append(new Option(t.name, id));
    sel.append(og);
  }
  sel.append(new Option('Custom', 'custom'));
  for (const [k, label] of HL_KEYS) {
    const l = document.createElement('label');
    l.className = 'sw';
    const i = document.createElement('input');
    i.type = 'color';
    i.id = 'col_' + k;
    l.append(i, label);
    $('hlPickers').append(l);
    i.addEventListener('change', async () => {
      sel.value = 'custom';
      await chrome.storage.local.set({ hlTheme: 'custom', hlColors: readCols() });
      await chrome.storage.local.remove('hlColorsDark');
      say('Saved.');
    });
  }
  // overall opacity of all highlights (on top of the theme's own strength)
  $('hlA').addEventListener('input', () => { $('hlAval').textContent = $('hlA').value + '%'; });
  $('hlA').addEventListener('change', async () => {
    await chrome.storage.local.set({ hlOp: Number($('hlA').value) });
    say('Saved.');
  });
  sel.addEventListener('change', async () => {
    if (sel.value === 'custom') { await chrome.storage.local.set({ hlTheme: 'custom' }); say('Saved.'); return; }
    const t = THEMES[sel.value];
    if (!t) return;
    setPickers(t.light);
    await chrome.storage.local.set({ hlTheme: sel.value, hlColors: t.light });
    if (t.dark) await chrome.storage.local.set({ hlColorsDark: t.dark });
    else await chrome.storage.local.remove('hlColorsDark');
    say('Saved.');
  });
}
function showColours(s) {
  const theme = THEMES[s.hlTheme] ? s.hlTheme : s.hlColors ? 'custom' : 'auto';
  $('hlTheme').value = theme;
  setPickers(s.hlColors || THEMES.auto.light);
}

async function load() {
  const s = await chrome.storage.local.get(null);
  for (const [k, d] of Object.entries(BOOLS)) $(k).checked = s[k] === undefined ? d : !!s[k];
  $('cardTheme').value = ['system', 'auto', 'light', 'dark'].includes(s.cardTheme) ? s.cardTheme : 'system';
  $('animMode').value = ['fast', 'normal', 'custom'].includes(s.animMode) ? s.animMode : 'normal';
  $('animMs').value = Number.isFinite(Number(s.animMs)) && s.animMs !== undefined ? s.animMs : 250;
  showColours(s);
  const op = Number.isFinite(Number(s.hlOp)) && s.hlOp !== undefined ? Math.max(10, Math.min(200, Number(s.hlOp))) : 100;
  $('hlA').value = op;
  $('hlAval').textContent = op + '%';
  const cv = Number.isFinite(Number(s.curOp)) && s.curOp !== undefined ? Math.max(0, Math.min(100, Number(s.curOp))) : 15;
  $('curOp').value = cv;
  $('curOpVal').textContent = cv + '%';
  syncAnim();
}
$('cardTheme').addEventListener('change', async () => {
  await chrome.storage.local.set({ cardTheme: $('cardTheme').value });
  say('Saved.');
});
$('curOp').addEventListener('input', () => { $('curOpVal').textContent = $('curOp').value + '%'; });
$('curOp').addEventListener('change', async () => {
  await chrome.storage.local.set({ curOp: Number($('curOp').value) });
  say('Saved.');
});

function syncAnim() {
  const custom = $('animMode').value === 'custom';
  $('animMsWrap').classList.toggle('off', !custom);
  $('animMs').disabled = !custom;
}
$('animMode').addEventListener('change', async () => {
  syncAnim();
  await chrome.storage.local.set({ animMode: $('animMode').value });
  say('Saved.');
});
$('animMs').addEventListener('change', async () => {
  const v = Math.max(0, Math.min(2000, Math.round(Number($('animMs').value) || 0)));
  $('animMs').value = v;
  await chrome.storage.local.set({ animMs: v });
  say('Saved.');
});

for (const k of Object.keys(BOOLS)) {
  $(k).addEventListener('change', async () => {
    await chrome.storage.local.set({ [k]: $(k).checked });
    say('Saved.');
  });
}

try { $('extVer').textContent = 'v' + chrome.runtime.getManifest().version; } catch {}

buildColourUi();
load();

// ---- Style of the translation line (bottom / top of the page) ----
const LS_DEFAULT = {
  faFont: 'Vazirmatn, Tahoma, "Segoe UI", sans-serif', enFont: '"Segoe UI", Tahoma, system-ui, sans-serif',
  faSize: 16.5, enSize: 15, faWeight: 600, enWeight: 500, faColor: '#ffffff', enColor: '#7dd3fc',
  bg: '#080d1a', bgOp: 97, tint: 20, radius: 10,
};
const LS_FONTS = [
  ['Vazirmatn (Persian)', 'Vazirmatn, Tahoma, "Segoe UI", sans-serif'], ['Segoe UI', '"Segoe UI", Tahoma, system-ui, sans-serif'],
  ['Tahoma', 'Tahoma, "Segoe UI", sans-serif'], ['Arial', 'Arial, Helvetica, sans-serif'], ['Verdana', 'Verdana, Geneva, sans-serif'],
  ['Georgia (serif)', 'Georgia, "Times New Roman", serif'], ['Times New Roman', '"Times New Roman", Times, serif'],
  ['Consolas (mono)', 'Consolas, "Courier New", monospace'], ['System default', 'system-ui, -apple-system, sans-serif'],
];
const LS_WEIGHTS = [[400, 'Normal'], [500, 'Medium'], [600, 'Semi-bold'], [700, 'Bold']];
const LS_IDS = ['faFont', 'enFont', 'faSize', 'enSize', 'faWeight', 'enWeight', 'faColor', 'enColor', 'bg', 'bgOp', 'tint', 'radius'];
function lsRead() {
  const v = {};
  for (const k of LS_IDS) {
    const el = $('ls_' + k);
    v[k] = el.type === 'number' || el.type === 'range' || /Weight$/.test(k) ? Number(el.value) : el.value;
  }
  return v;
}
function lsPreview(v) {
  const hex = v.bg.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const p = $('lsPreview');
  p.style.background = 'rgba(' + r + ',' + g + ',' + b + ',' + v.bgOp / 100 + ')';
  p.style.borderRadius = v.radius + 'px';
  const row = p.querySelector('.lsrow');
  row.style.background = 'color-mix(in srgb, #facc15 ' + v.tint + '%, transparent)';
  const fa = p.querySelector('.lsfa');
  const en = p.querySelector('.lsen');
  Object.assign(fa.style, { fontFamily: v.faFont, fontSize: v.faSize + 'px', fontWeight: v.faWeight, color: v.faColor });
  Object.assign(en.style, { fontFamily: v.enFont, fontSize: v.enSize + 'px', fontWeight: v.enWeight, color: v.enColor });
  $('ls_bgOpV').textContent = v.bgOp + '%';
  $('ls_tintV').textContent = v.tint + '%';
  $('ls_radiusV').textContent = v.radius + ' px';
}
function lsSet(v) {
  for (const k of LS_IDS) $('ls_' + k).value = v[k];
  lsPreview(lsRead());
}
function lsBuild() {
  for (const id of ['faFont', 'enFont']) for (const [n, val] of LS_FONTS) $('ls_' + id).append(new Option(n, val));
  for (const id of ['faWeight', 'enWeight']) for (const [val, n] of LS_WEIGHTS) $('ls_' + id).append(new Option(n, val));
  for (const k of LS_IDS) {
    const el = $('ls_' + k);
    el.addEventListener('input', () => lsPreview(lsRead()));
    el.addEventListener('change', async () => {
      await chrome.storage.local.set({ lineStyle: lsRead() });
      say('Saved.');
    });
  }
  $('lsReset').addEventListener('click', async () => {
    lsSet(LS_DEFAULT);
    await chrome.storage.local.remove('lineStyle');
    say('Saved.');
  });
}
async function lsLoad() {
  const s = await chrome.storage.local.get('lineStyle');
  lsSet({ ...LS_DEFAULT, ...(s.lineStyle || {}) });
}
lsBuild();
lsLoad();

// ---- Interface language: every text of this page is translated in place (the English original is kept to switch back) ----
const i18nOrig = new WeakMap();
function translatePage() {
  document.documentElement.lang = uiLang;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const p = n.parentElement;
    if (!p || p.closest('script,style,[data-noi18n],.lsprev')) continue;
    let orig = i18nOrig.get(n);
    if (orig === undefined) { orig = n.nodeValue; i18nOrig.set(n, orig); }
    const key = orig.trim();
    if (key) n.nodeValue = orig.replace(key, SBI18N.t(key, uiLang));
  }
  for (const el of document.querySelectorAll('[title],optgroup[label]')) {
    for (const a of ['title', 'label']) {
      if (!el.hasAttribute(a)) continue;
      if (!el.dataset['en' + a]) el.dataset['en' + a] = el.getAttribute(a);
      el.setAttribute(a, SBI18N.t(el.dataset['en' + a], uiLang));
    }
  }
  document.title = 'SyncBrain Words - ' + SBI18N.t('Settings', uiLang);
}
$('uiLang').addEventListener('change', async () => {
  uiLang = $('uiLang').value;
  translatePage();
  await chrome.storage.local.set({ uiLang });
  say('Saved.');
});
chrome.storage.local.get('uiLang').then((s) => {
  uiLang = ['en', 'fa', 'de'].includes(s.uiLang) ? s.uiLang : 'en';
  $('uiLang').value = uiLang;
  setTimeout(translatePage, 0); // after the colour theme list and the style card have been built
});

// ---- saved lookups (local database of the service worker) ----
async function cacheRefresh() {
  try {
    const r = await chrome.runtime.sendMessage({ type: 'cacheInfo' });
    $('cacheInfo').textContent = (r ? r.n : 0) + ' ' + tr('saved answers');
  } catch { $('cacheInfo').textContent = ''; }
}
$('cacheClear').addEventListener('click', async () => {
  try { await chrome.runtime.sendMessage({ type: 'cacheClear' }); } catch {}
  say('Saved.');
  cacheRefresh();
});
cacheRefresh();
$('uiLang').addEventListener('change', cacheRefresh);

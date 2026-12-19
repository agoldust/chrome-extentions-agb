const $ = (id) => document.getElementById(id);
const say = (t, bad) => { $('msg').textContent = t; $('msg').style.color = bad ? '#b91c1c' : '#047857'; };

const BOOLS = { langEn: true, langDe: true, showSyn: true, showAnt: true, autoTr: true, showFa: true, showEn: true, sentHover: true, hlPin: true, hlWord: true, hlActive: true };
const HL_KEYS = [['hover', 'Sentence under the mouse'], ['hword', 'Word under the mouse'], ['pin', 'Sentence of the clicked word'], ['active', 'Sentence being translated'], ['word', 'Clicked word']];
const THEMES = {
  default: { name: 'Default (orange / yellow / green)', hover: '#fb923c', hword: '#f97316', pin: '#facc15', active: '#facc15', word: '#22c55e' },
  ocean: { name: 'Ocean', hover: '#38bdf8', hword: '#0ea5e9', pin: '#818cf8', active: '#6366f1', word: '#14b8a6' },
  sunset: { name: 'Sunset', hover: '#fb7185', hword: '#e11d48', pin: '#fbbf24', active: '#f97316', word: '#a855f7' },
  forest: { name: 'Forest', hover: '#86efac', hword: '#15803d', pin: '#bef264', active: '#4ade80', word: '#16a34a' },
  pastel: { name: 'Pastel', hover: '#f9a8d4', hword: '#f472b6', pin: '#fde68a', active: '#fcd34d', word: '#a7f3d0' },
  neon: { name: 'Neon', hover: '#22d3ee', hword: '#f43f5e', pin: '#e879f9', active: '#a3e635', word: '#fb923c' },
};
function buildColourUi() {
  const sel = $('hlTheme');
  for (const [id, t] of Object.entries(THEMES)) sel.append(new Option(t.name, id));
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
      const cols = {};
      for (const [kk] of HL_KEYS) cols[kk] = $('col_' + kk).value;
      sel.value = 'custom';
      await chrome.storage.local.set({ hlTheme: 'custom', hlColors: cols });
      say('Saved.');
    });
  }
  sel.addEventListener('change', async () => {
    if (sel.value === 'custom') { await chrome.storage.local.set({ hlTheme: 'custom' }); say('Saved.'); return; }
    const t = THEMES[sel.value];
    const cols = {};
    for (const [k] of HL_KEYS) { cols[k] = t[k]; $('col_' + k).value = t[k]; }
    await chrome.storage.local.set({ hlTheme: sel.value, hlColors: cols });
    say('Saved.');
  });
}
function showColours(s) {
  const theme = THEMES[s.hlTheme] ? s.hlTheme : s.hlColors ? 'custom' : 'default';
  $('hlTheme').value = theme;
  const cols = s.hlColors || THEMES.default;
  for (const [k] of HL_KEYS) $('col_' + k).value = cols[k] || THEMES.default[k];
}

async function load() {
  const s = await chrome.storage.local.get(null);
  for (const [k, d] of Object.entries(BOOLS)) $(k).checked = s[k] === undefined ? d : !!s[k];
  $('animMode').value = ['fast', 'normal', 'custom'].includes(s.animMode) ? s.animMode : 'normal';
  $('animMs').value = Number.isFinite(Number(s.animMs)) && s.animMs !== undefined ? s.animMs : 250;
  showColours(s);
  syncAnim();
}

function syncAnim() {
  $('animMsWrap').style.display = $('animMode').value === 'custom' ? 'inline' : 'none';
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

buildColourUi();
load();

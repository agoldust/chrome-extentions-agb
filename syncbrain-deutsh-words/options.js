const $ = (id) => document.getElementById(id);
const say = (t, bad) => { $('msg').textContent = t; $('msg').style.color = bad ? '#b91c1c' : '#047857'; };

const BOOLS = { langEn: true, langDe: true, showSyn: true, showAnt: true, autoTr: true, showFa: true, showEn: true, sentHover: true, hlPin: true, hlWord: true, hlActive: true };
async function load() {
  const s = await chrome.storage.local.get(null);
  for (const [k, d] of Object.entries(BOOLS)) $(k).checked = s[k] === undefined ? d : !!s[k];
  $('animMode').value = ['fast', 'normal', 'custom'].includes(s.animMode) ? s.animMode : 'normal';
  $('animMs').value = Number.isFinite(Number(s.animMs)) && s.animMs !== undefined ? s.animMs : 250;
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

load();

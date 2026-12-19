const $ = (id) => document.getElementById(id);
const say = (t, bad) => { $('msg').textContent = t; $('msg').style.color = bad ? '#b91c1c' : '#047857'; };

const BOOLS = { langEn: true, langDe: true, showSyn: true, showAnt: true, grokOn: false };
const TEXTS = { grokKey: '', grokModel: 'grok-4.7' };

chrome.storage.local.get(null).then((s) => {
  for (const [k, d] of Object.entries(BOOLS)) $(k).checked = s[k] === undefined ? d : !!s[k];
  for (const [k, d] of Object.entries(TEXTS)) $(k).value = s[k] || d;
});

$('save').addEventListener('click', async () => {
  const out = {};
  for (const k of Object.keys(BOOLS)) out[k] = $(k).checked;
  for (const k of Object.keys(TEXTS)) out[k] = $(k).value.trim() || TEXTS[k];
  await chrome.storage.local.set(out);
  say('Saved.');
});

$('clear').addEventListener('click', async () => {
  await chrome.storage.local.remove(['grokKey']);
  await chrome.storage.local.set({ grokOn: false });
  $('grokKey').value = '';
  $('grokOn').checked = false;
  say('Key removed.');
});

$('test').addEventListener('click', async () => {
  say('Testing...');
  try {
    const res = await fetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + $('grokKey').value.trim() },
      body: JSON.stringify({
        model: $('grokModel').value.trim() || 'grok-4.7',
        max_tokens: 20,
        messages: [{ role: 'user', content: 'Say OK' }],
      }),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 160));
    say('Key works.');
  } catch (e) {
    say(String(e.message || e), true);
  }
});

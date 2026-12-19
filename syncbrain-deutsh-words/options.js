const $ = (id) => document.getElementById(id);
const say = (t, bad) => { $('msg').textContent = t; $('msg').style.color = bad ? '#b91c1c' : '#047857'; };

chrome.storage.local.get(['grokOn', 'grokKey', 'grokModel']).then((s) => {
  $('on').checked = !!s.grokOn;
  $('key').value = s.grokKey || '';
  $('model').value = s.grokModel || 'grok-4.7';
});

$('save').addEventListener('click', async () => {
  await chrome.storage.local.set({
    grokOn: $('on').checked,
    grokKey: $('key').value.trim(),
    grokModel: $('model').value.trim() || 'grok-4.7',
  });
  say('Saved.');
});

$('clear').addEventListener('click', async () => {
  await chrome.storage.local.remove(['grokKey']);
  $('key').value = '';
  $('on').checked = false;
  await chrome.storage.local.set({ grokOn: false });
  say('Key removed.');
});

$('test').addEventListener('click', async () => {
  say('Testing...');
  try {
    const res = await fetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + $('key').value.trim() },
      body: JSON.stringify({
        model: $('model').value.trim() || 'grok-4.7',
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

const $ = (id) => document.getElementById(id);
const say = (t, bad) => { $('msg').textContent = t; $('msg').style.color = bad ? '#b91c1c' : '#047857'; };

const BOOLS = { langEn: true, langDe: true, showSyn: true, showAnt: true, autoTr: true, showFa: true, showEn: true, sentHover: true, hlPin: true, hlWord: true, hlActive: true, aiOn: false };
const PRESETS = {
  grok: { name: 'Grok (xAI)', type: 'openai', baseUrl: 'https://api.x.ai/v1', model: 'grok-4.7' },
  openai: { name: 'OpenAI', type: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini' },
  anthropic: { name: 'Anthropic', type: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-5-5' },
  openrouter: { name: 'OpenRouter', type: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4.1-mini' },
  custom: { name: '', type: 'openai', baseUrl: '', model: '' },
};

let providers = [];
let active = '';
let editingId = null;

const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function load() {
  const s = await chrome.storage.local.get(null);
  providers = s.providers || [];
  active = s.activeProvider || '';
  // migrate the single Grok key from version 1.1
  if (!providers.length && s.grokKey) {
    const id = uid();
    providers = [{ id, ...PRESETS.grok, key: s.grokKey, model: s.grokModel || PRESETS.grok.model }];
    active = id;
    await chrome.storage.local.set({ providers, activeProvider: id, aiOn: !!s.grokOn });
    await chrome.storage.local.remove(['grokKey', 'grokModel', 'grokOn']);
    s.aiOn = !!s.grokOn;
  }
  for (const [k, d] of Object.entries(BOOLS)) $(k).checked = s[k] === undefined ? d : !!s[k];
  renderList();
}

for (const k of Object.keys(BOOLS)) {
  $(k).addEventListener('change', async () => {
    await chrome.storage.local.set({ [k]: $(k).checked });
    say('Saved.');
  });
}

function renderList() {
  const list = $('list');
  list.textContent = '';
  if (!providers.length) {
    const d = document.createElement('div');
    d.className = 'hint';
    d.textContent = 'No API added yet.';
    list.append(d);
    return;
  }
  for (const p of providers) {
    const row = document.createElement('div');
    row.className = 'prov';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'active';
    radio.checked = p.id === active || (!active && p === providers[0]);
    radio.title = 'Use this one';
    radio.addEventListener('change', async () => {
      active = p.id;
      await chrome.storage.local.set({ activeProvider: p.id });
      say('Selected: ' + p.name);
    });
    const info = document.createElement('div');
    info.className = 'info';
    const nm = document.createElement('div');
    nm.textContent = p.name;
    nm.style.fontWeight = '600';
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${p.type} · ${p.model} · key ••••${(p.key || '').slice(-4)}`;
    info.append(nm, meta);
    const edit = document.createElement('button');
    edit.className = 'sec';
    edit.textContent = 'Edit';
    edit.addEventListener('click', () => openForm(p));
    const del = document.createElement('button');
    del.className = 'danger';
    del.textContent = 'Delete';
    del.addEventListener('click', async () => {
      providers = providers.filter((x) => x.id !== p.id);
      if (active === p.id) active = providers[0]?.id || '';
      await chrome.storage.local.set({ providers, activeProvider: active });
      renderList();
      say('Deleted.');
    });
    row.append(radio, info, edit, del);
    list.append(row);
  }
}

function fillForm(v) {
  $('name').value = v.name || '';
  $('type').value = v.type || 'openai';
  $('baseUrl').value = v.baseUrl || '';
  $('key').value = v.key || '';
  $('model').value = v.model || '';
}

function openForm(p) {
  editingId = p ? p.id : null;
  $('preset').value = 'custom';
  fillForm(p || PRESETS.grok);
  if (!p) $('preset').value = 'grok';
  $('form').style.display = 'block';
  $('form').scrollIntoView({ block: 'nearest' });
}

$('add').addEventListener('click', () => openForm(null));
$('cancel').addEventListener('click', () => { $('form').style.display = 'none'; });
$('preset').addEventListener('change', () => {
  const key = $('key').value;
  fillForm(PRESETS[$('preset').value]);
  $('key').value = key;
});

function readForm() {
  return {
    name: $('name').value.trim() || 'My API',
    type: $('type').value,
    baseUrl: $('baseUrl').value.trim().replace(/\/+$/, ''),
    key: $('key').value.trim(),
    model: $('model').value.trim(),
  };
}

async function ensureOrigin(baseUrl) {
  const pattern = new URL(baseUrl).origin + '/*';
  if (await chrome.permissions.contains({ origins: [pattern] })) return true;
  return chrome.permissions.request({ origins: [pattern] });
}

function validate(v) {
  if (!/^https?:\/\//.test(v.baseUrl)) return 'Base URL must start with https:// (or http://localhost).';
  if (!v.key) return 'Paste the API key.';
  if (!v.model) return 'Enter a model name.';
  return '';
}

$('saveProv').addEventListener('click', async () => {
  const v = readForm();
  const bad = validate(v);
  if (bad) return say(bad, true);
  if (!(await ensureOrigin(v.baseUrl))) return say('Permission for ' + new URL(v.baseUrl).origin + ' was not granted.', true);
  if (editingId) {
    providers = providers.map((p) => (p.id === editingId ? { ...p, ...v } : p));
  } else {
    const p = { id: uid(), ...v };
    providers.push(p);
    if (!active) active = p.id;
  }
  await chrome.storage.local.set({ providers, activeProvider: active });
  $('form').style.display = 'none';
  renderList();
  say('Saved.');
});

$('testProv').addEventListener('click', async () => {
  const v = readForm();
  const bad = validate(v);
  if (bad) return say(bad, true);
  say('Testing...');
  try {
    if (!(await ensureOrigin(v.baseUrl))) throw new Error('Permission not granted for ' + new URL(v.baseUrl).origin);
    const out = await aiChat(v, 'Reply with one word.', 'Say OK', { timeout: 30000 });
    say('Works. Reply: ' + out.slice(0, 40));
  } catch (e) {
    say(String(e.message || e), true);
  }
});

load();

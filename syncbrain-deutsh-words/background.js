// SyncBrain Words - service worker.
// Streams results to the page in small pieces so the card fills in progressively.

const TIMEOUT_MS = 8000;
const POS = { n: 'noun', v: 'verb', adj: 'adj.', adv: 'adv.', u: '' };
const cache = new Map(); // key -> array of messages (replayed instantly on repeat lookups)

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

const gtxUrl = (q, sl, tl) =>
  `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&dt=bd&q=${encodeURIComponent(q)}`;

// One text -> main translation, alternatives, detected source language.
async function gtx(q, sl, tl) {
  const json = await getJson(gtxUrl(q, sl, tl));
  const main = (json[0] || []).map((s) => s[0] || '').join('').trim();
  const alts = [];
  for (const e of json[1] || []) {
    for (const t of e[1] || []) if (t && t !== main && !alts.includes(t)) alts.push(t);
  }
  return { main, alts: alts.slice(0, 3), src: json[2] };
}

// Many words in a single request (one per line) - much faster than N requests.
async function gtxBatch(words, sl, tl) {
  if (!words.length) return [];
  try {
    const json = await getJson(gtxUrl(words.join('\n'), sl, tl));
    const text = (json[0] || []).map((s) => s[0] || '').join('');
    const lines = text.split('\n').map((s) => s.trim());
    while (lines.length > words.length && lines[lines.length - 1] === '') lines.pop();
    if (lines.length === words.length) return lines;
  } catch {}
  return Promise.all(words.map((w) => gtx(w, sl, tl).then((r) => r.main).catch(() => '')));
}

async function dictionary(word) {
  try {
    const data = await getJson('https://api.dictionaryapi.dev/v2/entries/en/' + encodeURIComponent(word));
    const e = data[0];
    return {
      phonetic: e.phonetic || (e.phonetics || []).find((p) => p.text)?.text || '',
      meanings: (e.meanings || []).slice(0, 3).map((m) => ({
        pos: m.partOfSpeech,
        defs: (m.definitions || []).slice(0, 2).map((d) => d.definition),
      })),
    };
  } catch {
    return { phonetic: '', meanings: [] };
  }
}

function parseDatamuse(arr, related) {
  return arr.map((o) => {
    let pos = '';
    let def = '';
    if (o.defs && o.defs[0]) {
      const [p, ...rest] = o.defs[0].split('\t');
      pos = POS[p] ?? p;
      def = rest.join('\t');
    }
    return { word: o.word, pos, def, related };
  });
}

async function enSynonyms(word) {
  const w = encodeURIComponent(word);
  const out = [];
  const seen = new Set([word]);
  const add = (items) => {
    for (const it of items) {
      if (!seen.has(it.word) && out.length < 10) {
        seen.add(it.word);
        out.push(it);
      }
    }
  };
  try { add(parseDatamuse(await getJson(`https://api.datamuse.com/words?rel_syn=${w}&md=d&max=12`), false)); } catch {}
  if (out.length < 6) {
    try { add(parseDatamuse(await getJson(`https://api.datamuse.com/words?ml=${w}&md=d&max=12`), true)); } catch {}
  }
  return out;
}

async function deSynonyms(word) {
  const json = await getJson(
    `https://www.openthesaurus.de/synonyme/search?q=${encodeURIComponent(word)}&format=application/json&baseform=true`
  );
  const lower = word.toLowerCase();
  const seen = new Set([lower]);
  const out = [];
  for (const set of json.synsets || []) {
    for (const t of set.terms || []) {
      const term = (t.term || '').trim();
      if (!term || seen.has(term.toLowerCase())) continue;
      seen.add(term.toLowerCase());
      out.push({ word: term, pos: '', def: '', related: false });
      if (out.length >= 12) return out;
    }
  }
  return out;
}

// Optional: example sentences from Grok (xAI). Key is stored only in this browser (chrome.storage.local).
async function aiExamples(word, lang, post) {
  if (typeof chrome === 'undefined' || !chrome.storage) return;
  const { grokOn = false, grokKey = '', grokModel = 'grok-4.7' } = await chrome.storage.local.get([
    'grokOn', 'grokKey', 'grokModel',
  ]);
  if (!grokOn || !grokKey) return;
  post({ k: 'aipending' });
  try {
    const res = await fetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + grokKey },
      body: JSON.stringify({
        model: grokModel || 'grok-4.7',
        temperature: 0.4,
        messages: [
          { role: 'system', content: 'You are a concise language tutor. Reply with JSON only, no markdown.' },
          {
            role: 'user',
            content:
              `Word (${lang === 'de' ? 'German' : 'English'}): "${word}". Give 3 short, simple example sentences ` +
              'in that same language, using IT / programming / office contexts, each with a Persian translation. ' +
              'JSON only: {"examples":[{"s":"...","fa":"..."}]}',
          },
        ],
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) throw new Error('Grok HTTP ' + res.status);
    const data = await res.json();
    const txt = data.choices?.[0]?.message?.content || '';
    const obj = JSON.parse(txt.match(/\{[\s\S]*\}/)[0]);
    post({ k: 'ai', examples: (obj.examples || []).slice(0, 3) });
  } catch (e) {
    post({ k: 'aierr', message: String((e && e.message) || e) });
  }
}

async function run(raw, forcedLang, post) {
  const text = raw.replace(/\s+/g, ' ').trim();
  const single = /^[\p{L}][\p{L}'’-]*$/u.test(text);
  let forced = forcedLang || '';
  if (!forced && /[äöüßÄÖÜ]/.test(text)) forced = 'de';

  const first = await gtx(text, forced || 'auto', 'fa');
  const lang = forced || first.src;

  if (!single || (lang !== 'en' && lang !== 'de')) {
    post({ k: 'head', word: text, lang, phrase: true, fa: first });
    if (lang === 'de') {
      try { post({ k: 'en', en: await gtx(text, 'de', 'en') }); } catch {}
    }
    post({ k: 'done' });
    return;
  }

  if (lang === 'de') {
    post({ k: 'head', word: text, lang, fa: first });
    await Promise.allSettled([
      aiExamples(text, 'de', post),
      gtx(text, 'de', 'en').then((en) => post({ k: 'en', en })),
      deSynonyms(text).then(async (items) => {
        post({ k: 'syns', items });
        const words = items.map((s) => s.word);
        await Promise.all([
          gtxBatch(words, 'de', 'fa').then((fa) => post({ k: 'synfa', fa })),
          gtxBatch(words, 'de', 'en').then((en) => post({ k: 'synen', en })),
        ]);
      }),
    ]);
  } else {
    const word = text.toLowerCase();
    post({ k: 'head', word, lang, fa: first });
    await Promise.allSettled([
      aiExamples(word, 'en', post),
      dictionary(word).then((d) => post({ k: 'defs', phonetic: d.phonetic, meanings: d.meanings })),
      enSynonyms(word).then(async (items) => {
        post({ k: 'syns', items });
        const fa = await gtxBatch(items.map((s) => s.word), 'en', 'fa');
        post({ k: 'synfa', fa });
      }),
    ]);
  }
  post({ k: 'done' });
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onConnect) {
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'lookup') return;
    let alive = true;
    port.onDisconnect.addListener(() => (alive = false));
    port.onMessage.addListener(async (msg) => {
      if (!msg || typeof msg.text !== 'string') return;
      const key = msg.text.toLowerCase().trim() + '|' + (msg.lang || 'auto');
      const send = (m) => {
        if (!alive) return;
        try { port.postMessage(m); } catch {}
      };
      if (cache.has(key)) return cache.get(key).forEach(send);
      const log = [];
      const post = (m) => { log.push(m); send(m); };
      try {
        await run(msg.text, msg.lang, post);
        if (!log.some((m) => m.k === 'aierr')) cache.set(key, log);
        if (cache.size > 300) cache.delete(cache.keys().next().value);
      } catch (e) {
        send({ k: 'err', message: String((e && e.message) || e) });
      }
    });
  });

  // Toolbar icon = on/off switch.
  const setBadge = (on) => {
    chrome.action.setBadgeText({ text: on ? '' : 'OFF' });
    chrome.action.setBadgeBackgroundColor({ color: '#6b7280' });
  };
  const refreshBadge = async () => setBadge((await chrome.storage.local.get('enabled')).enabled !== false);
  chrome.runtime.onStartup.addListener(refreshBadge);
  chrome.runtime.onInstalled.addListener(refreshBadge);
  chrome.action.onClicked.addListener(async () => {
    const { enabled = true } = await chrome.storage.local.get('enabled');
    await chrome.storage.local.set({ enabled: !enabled });
    setBadge(!enabled);
  });
}

if (typeof module !== 'undefined') module.exports = { run };

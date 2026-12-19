// SyncBrain Words - service worker.
if (typeof importScripts === 'function') importScripts('ai.js');
else globalThis.aiChat = require('./ai.js').aiChat;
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
    const audios = (e.phonetics || []).map((p) => p.audio).filter(Boolean);
    let audio = audios.find((a) => a.includes('-us')) || audios[0] || '';
    if (audio.startsWith('//')) audio = 'https:' + audio;
    return {
      audio,
      phonetic: e.phonetic || (e.phonetics || []).find((p) => p.text)?.text || '',
      meanings: (e.meanings || []).slice(0, 3).map((m) => ({
        pos: m.partOfSpeech,
        defs: (m.definitions || []).slice(0, 2).map((d) => d.definition),
      })),
    };
  } catch {
    return { phonetic: '', meanings: [], audio: '' };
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

const DEFAULTS = {
  langEn: true, langDe: true, showSyn: true, showAnt: true, showFa: true, showEn: true,
  aiOn: undefined, providers: [], activeProvider: '',
};
async function getSettings() {
  if (typeof chrome === 'undefined' || !chrome.storage) return { ...DEFAULTS };
  return { ...DEFAULTS, ...(await chrome.storage.local.get(null)) };
}

async function enAntonyms(word) {
  const items = parseDatamuse(
    await getJson(`https://api.datamuse.com/words?rel_ant=${encodeURIComponent(word)}&md=d&max=8`),
    false
  );
  return items.filter((i) => i.word !== word);
}

// Post a word list, then its Persian (and, for German, English) meanings.
// key: 'syn' | 'ant' -> messages syns/synfa/synen or ants/antfa/anten
// German antonyms: the "Gegenwörter" section of German Wiktionary (free, no key).
async function deAntonyms(word) {
  const variants = [...new Set([word, word.charAt(0).toUpperCase() + word.slice(1), word.toLowerCase()])];
  for (const v of variants) {
    try {
      const j = await getJson(
        `https://de.wiktionary.org/w/api.php?action=parse&page=${encodeURIComponent(v)}&prop=wikitext&format=json&formatversion=2&redirects=1`
      );
      const wt = j.parse?.wikitext || '';
      const start = wt.indexOf('({{Sprache|Deutsch}})');
      if (start < 0) continue;
      let sec = wt.slice(start);
      const next = sec.search(/\n== [^=\n]*\(\{\{Sprache\|(?!Deutsch)/);
      if (next > 0) sec = sec.slice(0, next);
      const m = sec.match(/\{\{Gegenwörter\}\}\n([\s\S]*?)(?:\n\n|\n\{\{|$)/);
      if (!m) continue;
      const seen = new Set([word.toLowerCase()]);
      const out = [];
      for (const l of m[1].matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)) {
        const w = l[1].trim();
        if (w && !seen.has(w.toLowerCase())) {
          seen.add(w.toLowerCase());
          out.push({ word: w, pos: '', def: '', related: false });
        }
      }
      if (out.length) return out.slice(0, 8);
    } catch {}
  }
  return [];
}

async function postList(post, key, items, sl, s = {}) {
  post({ k: key + 's', items });
  if (!items.length) return;
  const words = items.map((i) => i.word);
  if (sl === 'de') {
    await Promise.all([
      s.showFa === false ? null : gtxBatch(words, 'de', 'fa').then((fa) => post({ k: key + 'fa', fa })),
      s.showEn === false ? null : gtxBatch(words, 'de', 'en').then((en) => post({ k: key + 'en', en })),
    ]);
  } else if (s.showFa !== false) {
    post({ k: key + 'fa', fa: await gtxBatch(words, 'en', 'fa') });
  }
}

function activeProvider(s) {
  let p = (s.providers || []).find((x) => x.id === s.activeProvider) || (s.providers || [])[0];
  if (!p && s.grokKey) {
    // settings saved by version 1.1
    p = { name: 'Grok', type: 'openai', baseUrl: 'https://api.x.ai/v1', key: s.grokKey, model: s.grokModel || 'grok-4.7' };
  }
  return p && p.key ? p : null;
}

// Optional AI provider (added in Settings): example sentences.
// Keys live only in chrome.storage.local.
async function aiExamples(word, lang, post, prov, wantAnts) {
  post({ k: 'aipending' });
  try {
    const user =
      `Word (${lang === 'de' ? 'German' : 'English'}): "${word}". Give 3 short, simple example sentences ` +
      'in that same language, using IT / programming / office contexts, each with a Persian translation.' +
      (wantAnts ? ' Also give up to 6 antonyms (opposites) of the word in that language, base forms; empty list if none.' : '') +
      ' JSON only: {"examples":[{"s":"...","fa":"..."}]' + (wantAnts ? ',"antonyms":["..."]' : '') + '}';
    const txt = await aiChat(prov, 'You are a concise language tutor. Reply with JSON only, no markdown.', user);
    const obj = JSON.parse(txt.match(/\{[\s\S]*\}/)[0]);
    post({ k: 'ai', by: prov.name, examples: (obj.examples || []).slice(0, 3) });
    if (wantAnts) {
      const items = (obj.antonyms || []).slice(0, 6).map((w) => ({ word: String(w), pos: '', def: '', related: false }));
      await postList(post, 'ant', items, 'de', s);
    }
  } catch (e) {
    post({ k: 'aierr', message: String((e && e.message) || e) });
    if (wantAnts) post({ k: 'ants', items: [], note: 'The AI request failed, so no antonyms.' });
  }
}

async function run(raw, forcedLang, post, light = false) {
  const s = await getSettings();
  if (light) Object.assign(s, { showSyn: false, showAnt: false, aiOn: false, grokOn: false, langEn: true, langDe: true });
  const text = raw.replace(/\s+/g, ' ').trim();
  const single = /^[\p{L}][\p{L}'’-]*$/u.test(text);
  let forced = forcedLang || '';
  if (!forced && /[äöüßÄÖÜ]/.test(text)) forced = 'de';

  const first = await gtx(text, forced || 'auto', 'fa');
  const lang = forced || first.src;

  if ((lang === 'en' && !s.langEn) || (lang === 'de' && !s.langDe)) {
    post({ k: 'off', word: text, lang });
    post({ k: 'done' });
    return;
  }

  if (!single || (lang !== 'en' && lang !== 'de')) {
    post({ k: 'head', word: text, lang, phrase: true, fa: first });
    // Sentence or phrase: also translate into English and German (whichever it is not already in).
    const targets = ['en', 'de'].filter((t) => t !== lang);
    await Promise.allSettled(
      targets.map((t) =>
        gtx(text, lang || 'auto', t)
          .then((r) => post({ k: 'tr', code: t, text: r.main }))
          .catch(() => post({ k: 'tr', code: t, text: '' }))
      )
    );
    post({ k: 'done' });
    return;
  }

  const prov = (s.aiOn ?? s.grokOn) ? activeProvider(s) : null;
  const tasks = [];
  if (lang === 'de') {
    post({ k: 'head', word: text, lang, fa: first });
    tasks.push(gtx(text, 'de', 'en').then((en) => post({ k: 'en', en })));
    if (s.showSyn) {
      tasks.push(deSynonyms(text).then((items) => postList(post, 'syn', items, 'de', s)).catch(() => post({ k: 'syns', items: [] })));
    }
    if (s.showAnt) {
      tasks.push(deAntonyms(text).then((items) => postList(post, 'ant', items, 'de', s)).catch(() => post({ k: 'ants', items: [] })));
    }
    if (prov) tasks.push(aiExamples(text, 'de', post, prov, false));
  } else {
    const word = text.toLowerCase();
    post({ k: 'head', word, lang, fa: first });
    tasks.push(dictionary(word).then((d) => post({ k: 'defs', phonetic: d.phonetic, meanings: d.meanings, audio: d.audio })));
    if (s.showSyn) tasks.push(enSynonyms(word).then((items) => postList(post, 'syn', items, 'en', s)));
    if (s.showAnt) tasks.push(enAntonyms(word).then((items) => postList(post, 'ant', items, 'en', s)).catch(() => post({ k: 'ants', items: [] })));
    if (prov) tasks.push(aiExamples(word, 'en', post, prov, false));
  }
  await Promise.allSettled(tasks);
  post({ k: 'done' });
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onConnect) {
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'lookup') return;
    let alive = true;
    port.onDisconnect.addListener(() => (alive = false));
    port.onMessage.addListener(async (msg) => {
      if (!msg || typeof msg.text !== 'string') return;
      const key = msg.text.toLowerCase().trim() + '|' + (msg.lang || 'auto') + (msg.light ? '|l' : '');
      const send = (m) => {
        if (!alive) return;
        try { port.postMessage(m); } catch {}
      };
      if (cache.has(key)) return cache.get(key).forEach(send);
      const log = [];
      const post = (m) => { log.push(m); send(m); };
      try {
        await run(msg.text, msg.lang, post, !!msg.light);
        if (!log.some((m) => m.k === 'aierr')) cache.set(key, log);
        if (cache.size > 300) cache.delete(cache.keys().next().value);
      } catch (e) {
        send({ k: 'err', message: String((e && e.message) || e) });
      }
    });
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'openOptions') chrome.runtime.openOptionsPage();
  });

  // Pronunciation: human recording (English, Free Dictionary) -> Google Translate voice -> browser voice.
  async function ensureOffscreen() {
    try {
      await chrome.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: ['AUDIO_PLAYBACK'],
        justification: 'Play word pronunciation',
      });
    } catch (e) {
      if (!/single offscreen/i.test(String(e && e.message))) throw e;
    }
  }
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== 'speak' || typeof msg.text !== 'string') return;
    const lang = msg.lang === 'de' ? 'de' : 'en';
    const urls = [];
    if (msg.audio && /^https:\/\//.test(msg.audio)) urls.push(msg.audio);
    urls.push(
      `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(msg.text.slice(0, 200))}`
    );
    ensureOffscreen()
      .then(() => chrome.runtime.sendMessage({ target: 'offscreen', urls, text: msg.text, lang }))
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true;
  });

  // Settings changed -> drop cached results.
  chrome.storage.onChanged.addListener(() => cache.clear());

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

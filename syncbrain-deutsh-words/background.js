// SyncBrain Words - service worker.
// Streams results to the page in small pieces so the card fills in progressively.

try { importScripts('i18n.js'); } catch {} // texts for the toolbar badge / tooltip

const TIMEOUT_MS = 8000;
const POS = { n: 'noun', v: 'verb', adj: 'adj.', adv: 'adv.', u: '' };
const cache = new Map(); // key -> array of messages (replayed instantly on repeat lookups)

// ---- Local database (IndexedDB): every answer of the dictionary / translation services is saved here, so the same
// data is never downloaded twice, not even after the browser was restarted. Key = request address.
const DB_TTL = 30 * 24 * 3600 * 1000; // answers are kept 30 days
const DB_MISS_TTL = 3 * 24 * 3600 * 1000; // "not found" answers 3 days
let dbPromise = null;
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const r = indexedDB.open('sbw-cache', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}
async function dbGet(key) {
  try {
    const d = await openDb();
    return await new Promise((resolve) => {
      const q = d.transaction('kv').objectStore('kv').get(key);
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => resolve(undefined);
    });
  } catch { return undefined; }
}
let dbPuts = 0;
async function dbPut(key, value) {
  try {
    const d = await openDb();
    await new Promise((resolve) => {
      const tx = d.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    });
    if (++dbPuts % 200 === 0) dbPrune();
  } catch {}
}
// keep the database small: drop expired answers, and the oldest ones when there are more than 20 000
async function dbPrune() {
  try {
    const d = await openDb();
    const tx = d.transaction('kv', 'readwrite');
    const st = tx.objectStore('kv');
    const all = [];
    st.openCursor().onsuccess = (e) => {
      const c = e.target.result;
      if (!c) {
        all.sort((a, b) => a.t - b.t);
        const drop = all.filter((x) => Date.now() - x.t > DB_TTL).concat(all.length > 20000 ? all.slice(0, all.length - 20000) : []);
        for (const x of drop) st.delete(x.k);
        return;
      }
      all.push({ k: c.key, t: (c.value && c.value.t) || 0 });
      c.continue();
    };
  } catch {}
}
async function dbInfo() {
  try {
    const d = await openDb();
    return await new Promise((resolve) => {
      const q = d.transaction('kv').objectStore('kv').count();
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => resolve(0);
    });
  } catch { return 0; }
}
async function dbClear() {
  try {
    const d = await openDb();
    await new Promise((resolve) => {
      const tx = d.transaction('kv', 'readwrite');
      tx.objectStore('kv').clear();
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    });
  } catch {}
  cache.clear();
}

// RAM layer in front of the database (fastest): filled from the database when the service worker wakes up
// (newest 1500 answers) and on every download / database read.
const mem = new Map();
const lineCache = new Map(); // sentence translations (filled from the database too)
const pending = new Map(); // in-flight request deduplication
const memPut = (k, v) => { if (mem.size > 4000) mem.delete(mem.keys().next().value); mem.set(k, v); };
async function dbWarm() {
  try {
    const d = await openDb();
    const rows = [];
    await new Promise((resolve) => {
      const q = d.transaction('kv').objectStore('kv').openCursor();
      q.onsuccess = (e) => {
        const c = e.target.result;
        if (!c) return resolve();
        const v = c.value;
        if (v && v.t && !v.miss && Date.now() - v.t < DB_TTL) rows.push([c.key, v]);
        c.continue();
      };
      q.onerror = () => resolve();
    });
    rows.sort((a, b) => b[1].t - a[1].t);
    for (const [k, v] of rows.slice(0, 1500).reverse()) {
      if (String(k).startsWith('line:')) lineCache.set(String(k).slice(5), v.v);
      else memPut(k, v);
    }
    if (typeof chrome !== 'undefined' && chrome.storage) {
      const { lastPrune = 0 } = await chrome.storage.local.get('lastPrune');
      if (Date.now() - lastPrune > 24 * 3600 * 1000) {
        await chrome.storage.local.set({ lastPrune: Date.now() });
        dbPrune();
      }
    }
  } catch {}
}

async function getJson(url) {
  const m = mem.get(url);
  if (m && Date.now() - m.t < DB_TTL) return m.v;
  const hit = await dbGet(url);
  if (hit && Date.now() - hit.t < (hit.miss ? DB_MISS_TTL : DB_TTL)) {
    if (hit.miss) throw new Error('HTTP ' + hit.miss);
    memPut(url, hit);
    return hit.v;
  }
  if (pending.has(url)) return pending.get(url);
  const p = (async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) {
      if (res.status === 404) dbPut(url, { t: Date.now(), miss: 404 });
      throw new Error('HTTP ' + res.status);
    }
    const v = await res.json();
    const rec = { t: Date.now(), v };
    memPut(url, rec);
    dbPut(url, rec);
    return v;
  })().finally(() => pending.delete(url));
  pending.set(url, p);
  return p;
}

const gtxUrl = (q, sl, tl) =>
  `https://translate.googleapis.com/translate_a/single?client=gtx&hl=en&sl=${sl}&tl=${tl}&dt=t&dt=bd&dt=at&q=${encodeURIComponent(q)}`;

const MAX_ALTS = 8; // alternatives shown per word
const MAX_SENSES = 4; // English meanings used to find Persian ones; later ones are rare and often wrong
const normTr = (s) => String(s || '').replace(/[\u200c\s.,،!?؟]+/g, '').toLowerCase();

function isNearDup(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  // Only treat as an inflectional near-duplicate when the stem matches and only the suffix (last 2 chars) differs.
  const stem = Math.min(a.length, b.length) - 2;
  if (stem < 3 || a.slice(0, stem) !== b.slice(0, stem)) return false;
  const tailA = a.slice(stem), tailB = b.slice(stem);
  let diff = 0, i = 0, j = 0;
  while (i < tailA.length && j < tailB.length) {
    if (tailA[i] === tailB[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (tailA.length > tailB.length) i++;
    else if (tailB.length > tailA.length) j++;
    else { i++; j++; }
  }
  return diff + (tailA.length - i) + (tailB.length - j) <= 1;
}

function mergeAlts(main, baseAlts, extraAlts, checkNear = false) {
  const out = [];
  const norms = [];
  const mainNorm = normTr(main);
  const add = (raw, near) => {
    const v = String(raw || '').trim();
    const nv = normTr(v);
    if (!v || !nv || nv === mainNorm) return;
    if (norms.some((n) => (near ? isNearDup(nv, n) : n === nv))) return;
    if (near && isNearDup(nv, mainNorm)) return;
    norms.push(nv);
    out.push(v);
  };
  for (const t of baseAlts) add(t, false);
  for (const t of extraAlts) add(t, checkNear);
  return out.slice(0, MAX_ALTS);
}

// One text -> main translation, alternatives, POS-tagged dictionary alternatives, detected source language.
async function gtx(q, sl, tl) {
  const json = await getJson(gtxUrl(q, sl, tl));
  const main = (json[0] || []).map((s) => s[0] || '').join('').trim();
  const bd = [];
  const posAlts = [];
  for (const e of json[1] || []) {
    const pos = String((e && e[0]) || '').toLowerCase();
    for (const t of e[1] || []) {
      const v = String(t || '').trim();
      if (!v) continue;
      bd.push(v);
      posAlts.push({ word: v, pos });
    }
  }
  let alts = mergeAlts(main, bd, [], false);
  // Only fall back to dt=at when the dictionary (dt=bd) returned nothing,
  // because dt=at often includes near-duplicate verb/conjugation variants.
  if (!alts.length) {
    const at = [];
    for (const e of json[5] || []) {
      for (const t of e[2] || []) if (t && t[0]) at.push(t[0]);
    }
    alts = mergeAlts(main, [], at, true);
  }
  return { main, alts, posAlts, src: json[2] };
}

// Expand Persian translations for a German word via its English dictionary senses,
// since Google Translate's direct de->fa dictionary (dt=bd) is sparse for many German words.
async function expandDeFa(fa, en) {
  const posAlts = en.posAlts || [];
  // the main meaning has no word type of its own: take it from the dictionary list
  const mainPos = (posAlts.find((p) => p.word.toLowerCase() === en.main.toLowerCase()) || posAlts[0])?.pos || '';
  const senses = [];
  for (const { word, pos } of [{ word: en.main, pos: mainPos }, ...posAlts, ...(en.alts || []).map((w) => ({ word: w, pos: '' }))]) {
    if (!word) continue;
    const verb = pos === 'verb' || /^to\s/i.test(word);
    const q = verb && !/^to\s/i.test(word) ? 'to ' + word : word;
    if (senses.some((x) => x.q.replace(/^to\s+/i, '').toLowerCase() === q.replace(/^to\s+/i, '').toLowerCase())) continue;
    senses.push({ q, verb });
    if (senses.length >= MAX_SENSES) break;
  }
  if (!senses.length) return fa.alts || [];
  const batch = await gtxBatch(senses.map((x) => x.q), 'en', 'fa');
  // Google often reads "to carry" as "in order to carry" («برای ...»): for verbs keep only real infinitives (they end in دن / تن).
  const clean = (w, verb) => {
    if (!verb) return w;
    const inf = w.replace(/^برای\s+/, '');
    return /[دت]ن$/.test(inf) ? inf : '';
  };
  const extra = batch.map((w, i) => clean(w, senses[i].verb));
  let merged = mergeAlts(fa.main, fa.alts || [], extra, true);
  if (merged.length < 4 && senses[0]) {
    try {
      const top = await gtx(senses[0].q, 'en', 'fa');
      merged = mergeAlts(fa.main, merged, [clean(top.main, senses[0].verb), ...top.alts], true);
    } catch {}
  }
  return merged;
}

// Google Translate often renders bare German verbs as 2nd-person plural imperatives ("حمل کنید", "مطلع شوید").
// When the matching infinitive ("حمل کردن", "مطلع شدن") is present in alts, promote it to main.
const IMP_TO_INF = [['کنید', 'کردن'], ['شوید', 'شدن'], ['دهید', 'دادن'], ['گیرید', 'گرفتن'], ['دارید', 'داشتن'], ['آورید', 'آوردن'], ['مانید', 'ماندن']];
function preferInfinitive(fa) {
  const main = String(fa?.main || '').trim();
  const alts = [...(fa?.alts || [])];
  const pair = IMP_TO_INF.find(([imp]) => main.endsWith(imp));
  if (!pair) return { main, alts };
  const infNorm = normTr(main.slice(0, -pair[0].length) + pair[1]);
  const idx = alts.findIndex((a) => normTr(a) === infNorm);
  if (idx < 0) return { main, alts };
  const [promoted] = alts.splice(idx, 1);
  return { main: promoted, alts };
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
// Word types (noun, verb, adverb ...) of a German word, from the German Wiktionary heading {{Wortart|Verb|Deutsch}}.
const DE_POS = { substantiv: 'noun', verb: 'verb', adjektiv: 'adjective', adverb: 'adverb', präposition: 'preposition', konjunktion: 'conjunction',
  subjunktion: 'conjunction', pronomen: 'pronoun', interjektion: 'interjection', artikel: 'article', partikel: 'particle', numerale: 'numeral',
  partizip: 'participle', 'partizip i': 'participle', 'partizip ii': 'participle', eigenname: 'proper noun', abkürzung: 'abbreviation',
  'possessivpronomen': 'pronoun', 'demonstrativpronomen': 'pronoun', 'personalpronomen': 'pronoun', 'reflexivpronomen': 'pronoun',
  'indefinitpronomen': 'pronoun', 'interrogativpronomen': 'pronoun', 'relativpronomen': 'pronoun', 'toponym': 'proper noun', 'vorname': 'proper noun',
  'nachname': 'proper noun', 'gradpartikel': 'particle', 'modalpartikel': 'particle', 'negationspartikel': 'particle', 'antwortpartikel': 'particle' };
async function dePos(word) {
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
      const out = [];
      for (const m of sec.matchAll(/\{\{Wortart\|([^|}]+)/g)) {
        const key = DE_POS[m[1].trim().toLowerCase()];
        if (key && !out.includes(key)) out.push(key);
      }
      if (out.length) return out;
    } catch {}
  }
  return [];
}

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
  const words = items.map((i) => {
    if (sl !== 'de') return i.word;
    const clean = i.word.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    return clean || i.word;
  });
  if (sl === 'de') {
    await Promise.all([
      s.showFa === false ? null : gtxBatch(words, 'de', 'fa').then((fa) => post({ k: key + 'fa', fa })),
      s.showEn === false ? null : gtxBatch(words, 'de', 'en').then((en) => post({ k: key + 'en', en })),
    ]);
  } else if (s.showFa !== false) {
    post({ k: key + 'fa', fa: await gtxBatch(words, 'en', 'fa') });
  }
}

async function run(raw, forcedLang, post, light = false) {
  const s = await getSettings();
  if (light) Object.assign(s, { showSyn: false, showAnt: false, langEn: true, langDe: true });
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

  let partialError = false;
  const tasks = [];
  if (lang === 'de') {
    const headFa = preferInfinitive(first);
    post({ k: 'head', word: text, lang, fa: headFa });
    tasks.push(
      gtx(text, 'de', 'en')
        .then(async (en) => {
          post({ k: 'en', en });
          if (s.showFa !== false) {
            const alts = await expandDeFa(first, en);
            const nextFa = preferInfinitive({ main: first.main, alts });
            if (nextFa.main !== headFa.main || nextFa.alts.length > headFa.alts.length) {
              post({ k: 'fa', fa: nextFa });
            }
          }
        })
        .catch(() => { partialError = true; })
    );
    tasks.push(dePos(text).then((items) => post({ k: 'pos', items })).catch(() => {}));
    if (s.showSyn) {
      tasks.push(deSynonyms(text).then((items) => postList(post, 'syn', items, 'de', s)).catch(() => { partialError = true; post({ k: 'syns', items: [] }); }));
    }
    if (s.showAnt) {
      tasks.push(deAntonyms(text).then((items) => postList(post, 'ant', items, 'de', s)).catch(() => { partialError = true; post({ k: 'ants', items: [] }); }));
    }
  } else {
    const word = text.toLowerCase();
    post({ k: 'head', word, lang, fa: first });
    tasks.push(dictionary(word).then((d) => post({ k: 'defs', phonetic: d.phonetic, meanings: d.meanings, audio: d.audio })));
    if (s.showSyn) tasks.push(enSynonyms(word).then((items) => postList(post, 'syn', items, 'en', s)));
    if (s.showAnt) tasks.push(enAntonyms(word).then((items) => postList(post, 'ant', items, 'en', s)).catch(() => { partialError = true; post({ k: 'ants', items: [] }); }));
  }
  await Promise.allSettled(tasks);
  post({ k: 'done' });
  return { partialError };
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
        const res = await run(msg.text, msg.lang, post, !!msg.light);
        if (!res?.partialError && !log.some((m) => m.k === 'aierr')) cache.set(key, log);
        if (cache.size > 300) cache.delete(cache.keys().next().value);
      } catch (e) {
        send({ k: 'err', message: String((e && e.message) || e) });
      }
    });
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'openOptions') chrome.runtime.openOptionsPage();
  });

  // Translation line at the bottom of the page: one sentence -> Persian and/or English (source language is skipped).
  dbWarm();
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== 'lineTr' || typeof msg.text !== 'string') return;
    const text = msg.text.slice(0, 1200);
    const key = (msg.fa ? 'f' : '-') + (msg.en ? 'e' : '-') + text;
    if (lineCache.has(key)) { sendResponse(lineCache.get(key)); return; }
    // already saved in the local database (even from an earlier browser session): answer from it, no download
    if (msg.cacheOnly) {
      dbGet('line:' + key).then((h) => {
        if (h && Date.now() - h.t < DB_TTL) { lineCache.set(key, h.v); sendResponse(h.v); } else sendResponse(null);
      }, () => sendResponse(null));
      return true;
    }
    (async () => {
      const hit = await dbGet('line:' + key);
      if (hit && Date.now() - hit.t < DB_TTL) { lineCache.set(key, hit.v); return hit.v; }
      const first = await gtx(text, 'auto', msg.fa ? 'fa' : 'en');
      const src = first.src || '';
      const out = { src, fa: '', en: '' };
      if (msg.fa && src !== 'fa') out.fa = first.main;
      if (msg.en && src !== 'en') out.en = msg.fa ? (await gtx(text, 'auto', 'en')).main : first.main;
      if (lineCache.size > 200) lineCache.clear();
      lineCache.set(key, out);
      dbPut('line:' + key, { t: Date.now(), v: out });
      return out;
    })().then(sendResponse, () => sendResponse(null));
    return true;
  });

  // Cut text into pieces of at most 190 characters, at sentence ends where possible, else at commas, else at spaces.
  function splitForTts(text) {
    const parts = [];
    let rest = text.replace(/\s+/g, ' ').trim();
    while (rest.length > 190) {
      const head = rest.slice(0, 190);
      let cut = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '), head.lastIndexOf('; '));
      if (cut < 60) cut = Math.max(head.lastIndexOf(', '), head.lastIndexOf(': '));
      if (cut < 60) cut = head.lastIndexOf(' ');
      if (cut < 1) cut = 189;
      parts.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) parts.push(rest);
    return parts;
  }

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
    // lang 'auto' (middle-click on a word): detect German / English first
    const langP = msg.lang === 'auto'
      ? (/[äöüßÄÖÜ]/.test(msg.text) ? Promise.resolve('de') : gtx(msg.text, 'auto', 'fa').then((r) => (r.src === 'de' ? 'de' : 'en')).catch(() => 'en'))
      : Promise.resolve(msg.lang === 'de' ? 'de' : 'en');
    langP
      .then((lang) => {
        const tts = (q) => `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(q)}`;
        const text = msg.text.slice(0, 1500);
        // Google's voice takes at most about 200 characters: longer text (a selected paragraph) is read in pieces, one after another
        if (text.length > 190) {
          const parts = splitForTts(text);
          return ensureOffscreen().then(() => chrome.runtime.sendMessage({ target: 'offscreen', parts: parts.map(tts), text, lang }));
        }
        const urls = [];
        if (msg.audio && /^https:\/\//.test(msg.audio)) urls.push(msg.audio);
        urls.push(tts(text));
        return ensureOffscreen().then(() => chrome.runtime.sendMessage({ target: 'offscreen', urls, text, lang }));
      })
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true;
  });

  // Settings changed -> drop the cached lookup results (they depend on the settings); the saved downloads stay.
  chrome.storage.onChanged.addListener(() => cache.clear());

  // Settings page: how many answers are saved locally / delete them all
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'cacheInfo') { dbInfo().then((n) => sendResponse({ n })); return true; }
    if (msg?.type === 'cacheClear') { dbClear().then(() => sendResponse({ n: 0 })); return true; }
  });

  // Translation of ONE word into Persian / English (all alternatives): used to mark the same word in the translated sentence.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type !== 'wordTr' || typeof msg.text !== 'string') return;
    const w = msg.text.slice(0, 60);
    const deHint = /[äöüßÄÖÜ]/.test(w);
    (async () => {
      const [f, e] = await Promise.all([
        msg.fa ? gtx(w, deHint ? 'de' : 'auto', 'fa').catch(() => null) : null,
        msg.en ? gtx(w, deHint ? 'de' : 'auto', 'en').catch(() => null) : null,
      ]);
      let faList = f && f.src !== 'fa' ? [f.main, ...f.alts].filter(Boolean) : [];
      if (msg.fa && f && (deHint || f.src === 'de')) {
        const enForDe = e || (await gtx(w, 'de', 'en').catch(() => null));
        if (enForDe) faList = [f.main, ...(await expandDeFa(f, enForDe))].filter(Boolean);
      }
      return {
        fa: faList,
        en: e && e.src !== 'en' ? [e.main, ...e.alts].filter(Boolean) : [],
      };
    })().then(sendResponse, () => sendResponse({ fa: [], en: [] }));
    return true;
  });

  // Toolbar icon = on/off switch.
  const setBadge = async (on) => {
    const { uiLang } = await chrome.storage.local.get('uiLang');
    const tt = (s) => (globalThis.SBI18N ? SBI18N.t(s, uiLang) : s);
    chrome.action.setBadgeText({ text: on ? '' : tt('OFF') });
    chrome.action.setBadgeBackgroundColor({ color: '#6b7280' });
    chrome.action.setTitle({ title: tt('SyncBrain Words (click to turn on/off)') });
  };
  const refreshBadge = async () => setBadge((await chrome.storage.local.get('enabled')).enabled !== false);
  chrome.storage.onChanged.addListener((c) => { if (c.uiLang) refreshBadge(); });
  chrome.runtime.onStartup.addListener(refreshBadge);
  chrome.runtime.onInstalled.addListener(refreshBadge);
  chrome.action.onClicked.addListener(async () => {
    const { enabled = true } = await chrome.storage.local.get('enabled');
    await chrome.storage.local.set({ enabled: !enabled });
    setBadge(!enabled);
  });
}

if (typeof module !== 'undefined') module.exports = { run };

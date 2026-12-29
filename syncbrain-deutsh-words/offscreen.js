// Plays pronunciation audio for the service worker (service workers cannot play audio, and page CSP
// would block it in a content script). Tries each URL in order, then falls back to the browser voice.
let current = null;
let playing = false;
let playingText = '';
let runId = 0;
function stopAudio() {
  runId++;
  playing = false;
  if (current) { current.pause(); current = null; }
  try { speechSynthesis.cancel(); } catch {}
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  // the same text again while it is still being read = stop
  if (playing && msg.text === playingText) {
    stopAudio();
    sendResponse({ ok: true, stopped: true });
    return;
  }
  const mine = ++runId;
  const job = msg.parts ? playParts(msg.parts, msg.text, msg.lang, mine) : play(msg.urls || [], msg.text, msg.lang);
  playingText = msg.text;
  playing = true;
  job.finally(() => { if (runId === mine) playing = false; })
    .then(() => sendResponse({ ok: true }))
    .catch((e) => sendResponse({ ok: false, error: String(e) }));
  return true;
});

function playUrl(url) {
  return new Promise((resolve, reject) => {
    const a = new Audio(url);
    current = a;
    a.onended = resolve;
    a.onpause = () => { if (!a.ended) resolve(); }; // stopped from outside
    a.onerror = () => reject(new Error('audio error'));
    a.play().catch(reject);
  });
}

async function play(urls, text, lang) {
  if (current) current.pause();
  try { speechSynthesis.cancel(); } catch {}
  for (const u of urls) {
    try {
      await playUrl(u);
      return;
    } catch {}
  }
  await new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'de' ? 'de-DE' : 'en-US';
    u.onend = resolve;
    u.onerror = resolve;
    speechSynthesis.speak(u);
  });
}

function speakBrowser(text, lang) {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'de' ? 'de-DE' : 'en-US';
    u.onend = resolve;
    u.onerror = resolve;
    speechSynthesis.speak(u);
  });
}

// Long text: play the pieces in order; if Google's voice fails, the browser voice reads the remaining pieces.
async function playParts(urls, text, lang, mine) {
  if (current) current.pause();
  try { speechSynthesis.cancel(); } catch {}
  for (let i = 0; i < urls.length; i++) {
    if (runId !== mine) return; // stopped or replaced
    try {
      await playUrl(urls[i]);
    } catch {
      const rest = urls.slice(i).map((u) => {
        try { return new URL(u).searchParams.get('q') || ''; } catch { return ''; }
      }).filter(Boolean).join(' ') || text;
      await speakBrowser(rest, lang);
      return;
    }
  }
}

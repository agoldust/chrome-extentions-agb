// Plays pronunciation audio for the service worker (service workers cannot play audio, and page CSP
// would block it in a content script). Tries each URL in order, then falls back to the browser voice.
let current = null;

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  play(msg.urls || [], msg.text, msg.lang)
    .then(() => sendResponse({ ok: true }))
    .catch((e) => sendResponse({ ok: false, error: String(e) }));
  return true;
});

function playUrl(url) {
  return new Promise((resolve, reject) => {
    const a = new Audio(url);
    current = a;
    a.onended = resolve;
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

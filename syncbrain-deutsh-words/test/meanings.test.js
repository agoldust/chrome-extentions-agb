// Persian meanings of German verbs, with saved answers instead of the network. Run: node test/meanings.test.js
const assert = require('assert');
const { run } = require('../background.js');

const tr = (text, bd) => [[[text]], bd ? [['verb', bd]] : null, 'de'];
const SAVED = {
  'de|fa|tragen': tr('حمل کنید'),
  'de|en|tragen': tr('carry', ['carry', 'support', 'sustain', 'shoulder', 'yield', 'produce']),
  'en|fa|to carry\nto support\nto sustain\nto shoulder': tr('حمل کردن\nبرای حمایت\nبرای حفظ کردن\nبه شانه'),
  'en|fa|to carry': tr('حمل کردن', ['بردن', 'حمل کردن', 'کشیدن', 'رساندن', 'داشتن', 'زدن', 'گرفتن', 'خوردن', 'دیدن', 'رفتن']),
  'de|fa|mitteilen': tr('ارتباط برقرار کنند'),
  'de|en|mitteilen': tr('communicate', ['inform', 'tell', 'notify', 'break']),
  'en|fa|to communicate\nto inform\nto tell\nto notify': tr('برای برقراری ارتباط\nبرای اطلاع رسانی\nبرای گفتن\nبرای اطلاع دادن'),
  'en|fa|to communicate': tr('برای برقراری ارتباط'),
};
global.fetch = async (url) => {
  const p = new URL(url).searchParams;
  const v = SAVED[`${p.get('sl')}|${p.get('tl')}|${p.get('q')}`];
  return v ? { ok: true, json: async () => v } : { ok: false, status: 500 };
};
async function meanings(word) {
  let fa;
  await run(word, 'de', (m) => { if (m.fa && !Array.isArray(m.fa)) fa = m.fa; }, true);
  return fa;
}

(async () => {
  const t = await meanings('tragen');
  assert.strictEqual(t.main, 'حمل کردن'); // infinitive, not the command form
  assert(t.alts.includes('حفظ کردن')); // «برای» removed
  assert(!t.alts.some((a) => a.startsWith('برای') || a === 'به شانه' || a === 'حمایت'));
  assert(t.alts.length <= 8);
  const m = await meanings('mitteilen');
  assert(m.alts.includes('گفتن') && m.alts.includes('اطلاع دادن'));
  assert(!m.alts.includes('شکستن') && !m.alts.some((a) => a.startsWith('برای')));
  console.log('ok');
})().catch((e) => { console.error(e); process.exit(1); });

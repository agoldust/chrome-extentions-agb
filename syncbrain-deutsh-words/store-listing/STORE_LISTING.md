# Chrome Web Store listing — SyncBrain Words

Version prepared: 1.3.76. Nothing has been submitted.

## Name
SyncBrain Words

## Summary (max 132 characters)
Click or select a German or English word or sentence: synonyms, antonyms, Persian/English meanings and a live translation line.

## Category
Productivity (alternative: Education)

## Language
English (add Persian and German descriptions later if wanted)

## Detailed description
SyncBrain Words helps you read German and English pages faster.

Click a word on any page, or select it, and a small card appears next to it:
- Synonyms and antonyms (English: Datamuse; German: OpenThesaurus and German Wiktionary)
- Persian and English meanings
- Speaker buttons for pronunciation
- Click any synonym to see its own meaning
- Double-click a word to translate its whole sentence

A translation line at the bottom of the page translates the sentence under the mouse, and any text you select with the mouse, as you read. The line steps aside or moves to the top when the card would cover it. Selected text gets its own highlight, so it is easy to see.

Highlights show which sentence a word belongs to, and a bracket links the card to the word. The card and the translation line sit above the pop-ups of other extensions.

Make it yours in Settings: switch Persian meanings, English meanings, synonyms, antonyms, click-to-translate and each highlight on or off; choose a colour theme or your own colours; set font, size, colour and background of the translation line; set the animation speed; and choose the interface language (English, Persian or German).

Privacy: the extension has no server and no analytics. Only the word or sentence you look up is sent to the dictionary and translation services listed in the privacy policy. Settings stay in your browser.

## Single purpose (Privacy tab)
Show synonyms, antonyms and Persian/English translations for a word or sentence that the user selects or clicks on a web page.

## Permission justifications (Privacy tab)
| Permission | Justification |
|---|---|
| storage | Saves the user's settings in the browser. |
| offscreen | Plays pronunciation audio from an offscreen document, because service workers cannot play audio. |
| Content script on all URLs (all frames) | The user can select or click a word on any site, including pages inside frames. The script reads only the selected word or clicked word/sentence and draws the card. |
| api.datamuse.com | English synonyms and antonyms for the looked-up word. |
| api.dictionaryapi.dev | English definitions for the looked-up word. |
| www.openthesaurus.de | German synonyms for the looked-up word. |
| de.wiktionary.org | German antonyms for the looked-up word. |
| translate.googleapis.com, translate.google.com | Persian/English translation and pronunciation audio for the looked-up text. |

## Data usage declarations (Privacy tab)
- Remote code: No.
- Data collected: only the text the user selects/clicks (website content), sent to the dictionary/translation services to get the result. Nothing is stored remotely.
- Not sold, not used for unrelated purposes, not used for creditworthiness or lending.
- Tick the three certifications (no sale; no unrelated use; no creditworthiness use).
- Privacy policy URL: <host PRIVACY_POLICY.md as a web page, e.g. on goldoust.de, then paste the URL here>

## Developer account notes
- One-time registration fee; use a dedicated email address (it cannot be changed later).
- Trader / non-trader (EU Digital Services Act): free, non-commercial extension, so non-trader is likely, but read the question at registration and answer for your own situation. Trader status makes address and phone public.
- Consider "Unlisted" distribution for the first release.

## Assets still to produce
- [ ] 1–5 screenshots, 1280x800 (card on a German page; sentence mode; Settings page)
- [ ] Small promo tile 440x280 (optional but recommended)
- [ ] Privacy policy hosted at a public URL, with the contact email filled in
- [ ] Support/contact email or site

## Pre-submission checklist
- [ ] Test in real Chrome: select, click, double-click, glide, fades, audio, all toggles
- [ ] Build the ZIP with `store-listing/build-zip.sh` (excludes `.git`, `API Key.txt`, `store-listing/`)
- [ ] Open the ZIP and confirm there is no key file inside

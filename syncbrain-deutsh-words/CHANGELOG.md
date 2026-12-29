# SyncBrain Words — changelog

Every change is one git commit; the commit message starts with the version and has a short description.

## 1.3.106
Review fixes: (1) Persian meanings of German words: only the 4 main English meanings are used and only real infinitives are kept for verbs, so wrong entries such as "for support" or "to the shoulder" are gone. (2) Switching FA or EN on in the open card loads the missing texts, for German and English words. (3) The card takes its new size after switching a language. (4) The copy check mark appears only when the text was really copied. (5) At most 8 alternatives per word. (6) Unused texts removed; first test: node test/meanings.test.js.

## 1.3.105
Summary of 1.3.91 - 1.3.105 (made without separate commits): card with a sticky title bar and a sticky bottom bar (FA / EN buttons, Settings, version); meanings are small buttons that copy on click; synonyms and antonyms show 3 rows with "Show all"; card theme setting (system / page / light / dark); more Persian meanings for German words, found through their English meanings; infinitive instead of the command form; identical requests at the same time are sent once; incomplete lookups are not kept in memory; long text is read aloud again (it played nothing in 1.3.90); lighter scrolling.

## 1.3.90
Sentence card: with the English translation switched off, the empty English strip (with its background) under the Persian translation is gone. The whole translation block disappears when nothing is left in it; only the English line is hidden, a German line (for English sentences) stays.

## 1.3.89
Rows of the translation line now fade out as a whole (text and background together, the row collapses smoothly) instead of vanishing at once, and fade in when they return. Applies to the hovered and the fixed row, also when a language is switched off and nothing is left to show.

## 1.3.88
The word pair mark in the translated sentence now follows the SELECTED word only (a clicked word or a one-word selection), in the fixed row. Hovering a word no longer marks anything and the hover row is never marked.

## 1.3.87
Faster lookups: a RAM layer sits in front of the local database. When the service worker wakes up it loads the 1500 newest saved answers (words and sentences) into memory, so repeated lookups no longer touch the database. The page-side sentence memory grew from 100 to 600 entries.

## 1.3.86
Sentence translations are saved in the local database too. When a hovered sentence was translated before (also in an earlier browser session) its row is filled straight from the database - no loading wait, no download. Only unknown sentences are requested.

## 1.3.85
Hovering a sentence adds its row to the bottom translation line at once, in a loading state (spinner + shimmer bar); the translation replaces it when it arrives. Already-known sentences show instantly; if the translation fails the row disappears.

## 1.3.84
Sentence detection fix: a line break (<br>) or a different block element (list item, table cell, nested div, heading) now always ends a sentence, so the highlighted sentence no longer swallows the previous or the next one.

## 1.3.83
(1) Word pair: when the mouse is on a word of the original text, the matching word in the translated sentence (bottom line, Persian and English) is marked. The word's own translations are looked up and found in the sentence (plural and verb endings are tolerated). (2) Local database: every answer of the dictionary / translation services is saved in IndexedDB for 30 days (not-found answers 3 days; at most 20 000 entries), so the same data is never downloaded twice, also after a browser restart. Settings > About shows how many answers are saved and has a button to delete them.

## 1.3.82
The card shows the word type (noun, verb, adjective, adverb, preposition ...) as small chips under the word, in the interface language. English: from the dictionary data; German: from the German Wiktionary (Wortart). A word with several types shows all of them.

## 1.3.81
Everything follows the interface language: (1) changing the language now rebuilds the card and the translation line at once, so no text of the old language (for example the Persian note about synonyms) stays on screen; (2) the Synonyms / Antonyms headings show only the interface language, no second Persian label; (3) the Settings switches no longer carry Persian/German words in brackets; (4) the toolbar badge (OFF) and the icon tooltip are translated too.

## 1.3.80
Offscreen audio: the stop function is renamed so it no longer replaces the browser's own window.stop().

## 1.3.79
Review fixes:
- Read aloud of long text: Google's voice stops after about 200 characters, so a selected paragraph was cut off. Long text is now read in pieces (split at sentence ends, commas or spaces), up to 1500 characters. Clicking a speaker again while the same text is being read stops it.
- Card, translation line and brackets are put back on the page (and into the top layer) when a single-page site re-renders and removes them; the card is raised above other top-layer overlays each time it opens.
- Turning the extension off now also removes the translation of the selected text and gives the page its normal selection colour back.
- Settings: the 'Translation text' grid no longer squeezes the font menu in a narrow column (headings on their own row); the translation-line switch and the sources note describe the current behaviour (selection is translated too; the name with the sources is at the top of the card).

## 1.3.78
Three changes. (1) Bottom translation line: the row of the selected / clicked text has a read-aloud button (🔊) that speaks that text; clicking it keeps the selection and does not open the card. (2) Sentence pop-up: the title strip and the translations now have a tinted background (colour of the sentence highlight, with a stripe on the left), so it is clear they belong to the sentence. (3) Synonyms and antonyms each sit in their own card; a card with no content is hidden.

## 1.3.77
Pop-up card layout: the top strip (icon, extension name + version, spinner, settings, close) is now its own small card; the word itself sits centred on the next line with the speaker and pronunciation; below it the English meaning is on the left and the Persian meaning on the right, on one line.

## 1.3.76
Description updated to what the extension does now: manifest description, store listing (summary and detailed description: sentence translation, live translation line, own selection highlight, top-layer card, style settings, interface language) and the settings list in the privacy policy.

## 1.3.75
Interface language: new switch at the top of Settings (English, Persian, German). It translates the whole Settings page and the fixed texts of the pop-up card (tooltips, headings, messages). New file i18n.js holds the texts; the choice is saved and applies to open pages at once.

## 1.3.74
Settings, Animation speed: the Milliseconds box is only visible and usable when 'Custom' is selected; otherwise it fades out completely and cannot be clicked or focused (before, it stayed visible because Bootstrap's d-flex class overrode display:none).

## 1.3.73
Settings: new card 'Translation text' to style the translation line at the bottom/top of the page: font, size, weight and colour for the Persian and the English text, background colour and opacity, row tint (zebra) and corner radius, with a live preview and a Reset button. Changes apply to open pages at once.

## 1.3.72
Bottom/top translation line uses as much width as it can: no 900 px limit any more, it grows with the text up to the full page width (less 12 px each side), or up to the whole free space when it sits beside the card.

## 1.3.71
Bottom line is easier to read: nearly opaque dark background, larger text (Persian 16.5 px semi-bold in white, English in bright sky blue), slightly stronger row tint.

## 1.3.70
The bottom line stays at the bottom centre as long as it does not touch the card: the card is compared with the box the line would occupy there (width follows the text length), not just with the bottom strip of the page. It moves aside only on a real overlap and comes back as soon as there is none; it is also re-checked when its text changes.

## 1.3.69
Fix: the bottom line did not change place any more. Every resize of the card restarted its waiting timer, so a card that keeps resizing blocked the decision forever. Now the timer is not restarted: it checks every 300 ms whether the card has settled (same place and size, data loaded) and decides at the latest after about 4 s.

## 1.3.68
Settings page uses the full window width: the cards flow into several columns (about 440 px each, up to 1500 px wide) instead of one narrow column; a narrow window still shows one column.

## 1.3.67
The bottom line chooses its place only after the pop-up card has its final size: it waits until the data has loaded and the card's size animation is over (at least half a second after the last change), then decides from the card's final position.

## 1.3.66
The bottom line waits half a second before it changes place (left, right, top or back to the bottom); then it decides where to go from the card's latest position.

## 1.3.65
Bottom line side: when the card is in the left half of the page the line moves to the right of it, when the card is in the right half the line moves to the left of it (the other side is only the fallback when there is no room, then the top).

## 1.3.64
Bottom line row order: with the line at the bottom the selected/clicked text is the lowest row and the hovered sentence appears above it; with the line at the top the selected text is the top row and the hovered sentence appears below it.

## 1.3.63
Bottom translation line: every row now has a soft background in the same colour as its left stripe (zebra look), so the selected/clicked row and the hovered row are easy to tell apart.

## 1.3.62
When the pop-up card reaches the area of the bottom translation line, the line first moves sideways into the free space left (or right) of the card, so both stay at the bottom; only if neither side has 260 px of room it slides to the top.

## 1.3.61
The bottom translation line now slides between the bottom and the top of the page (smooth transition) instead of disappearing and showing up again.

## 1.3.60
When the pop-up card reaches down into the area of the bottom translation line, the line moves to the top of the page; it goes back to the bottom when the card closes or sits higher.

## 1.3.59
Bottom line: a sentence is never translated twice. The hovered sentence is hidden when the fixed row (selected text or clicked sentence) already contains it, also when the selection was made after hovering, and it comes back when the selection is cleared.

## 1.3.58
Any text selected with the mouse, a single word included, is translated in the bottom line (before, only selections of two or more words were).

## 1.3.57
Pop-up card: the word 'Sentence' is no longer shown as the title of a sentence translation; the name and version of the extension moved from the bottom right to the top left, next to the icon; the speaker now sits right after the word in the title instead of at the far right.

## 1.3.56
Text selected with the mouse is now drawn with our own highlight (follows the drag) and the default blue browser selection colour is hidden while it exists; two or more selected words are translated in the bottom line. Selections in input fields are left alone.

## 1.3.55
When two or more words are selected, the whole selected text (up to 1200 characters) is translated in the bottom line and stays there until the selection is cleared.

## 1.3.54
Pop-up card, bottom translation line and sentence brackets now live in the browser top layer (Popover API), so they always show above the pop-ups and overlays of other extensions, whatever z-index those use.

## 1.3.53
Settings: cursor opacity slider (0-100%, default 15%) for the arrow shown over sentences.

## 1.3.52
Settings: highlight opacity slider (10-200%) that makes all highlights more or less see-through; replaces the old per-theme Strength slider (themes keep their own tuning).

## 1.3.51
Bottom translation line has two rows: the selected/clicked sentence stays fixed, and the sentence under the mouse is shown below it only while the mouse is on it.

## 1.3.50
Settings page redesigned: dark theme (Bootstrap 5.3 dark mode, bundled locally, no network), settings grouped into cards (Languages, What to show, Highlights, Colours, Animation, About) with switches and a quick-jump menu.

## 1.3.49
Translation line at the bottom of the page: hovering a sentence shows its Persian and/or English translation (follows the Persian/English switches; the source language is skipped). Can be switched off in Settings (lineTr).

## 1.3.48
A small spinner in the card header while the data is loading; it fades in and out in 50 ms (independent of the animation speed setting). Settings: unknown theme ids are ignored safely.

## 1.3.47
Highlight themes reworked: two Auto themes that switch between a light-page and a dark-page palette by looking at the page background, five more themes for light pages (Sunset, Forest, Lavender, Sand, High contrast) and five for dark pages (Midnight, Ember, Aurora, Neon, Rose, Mono). New strength slider; each palette has its own strength (pale colours stronger, bright colours on dark pages softer).

## 1.3.46
The cursor over a sentence or word is a Windows-style arrow at 5% opacity (almost invisible); the highlight shows where the mouse is.

## 1.3.45
The cursor over sentences is a thin horizontal line (faded, with a soft shadow) instead of a vertical one.

## 1.3.44
Fix: the card now also shrinks smoothly (the maximum height used to cut it short at once).

## 1.3.43
The dot cursor is now a thin vertical line, a little faded, with a soft shadow.

## 1.3.42
Fix: while the next word loads, the card really keeps its size (the maximum height no longer shrinks it); it resizes once synonyms, antonyms and meanings have arrived.

## 1.3.41
Settings: highlight colours. Six themes (Default, Ocean, Sunset, Forest, Pastel, Neon) or custom colours for each highlight. Brackets and the dot cursor follow the colours.

## 1.3.40
Sentence hover area is 5 px larger above the text, so the highlight does not drop away too quickly.

## 1.3.39
Dot cursor is smaller and has a soft shadow so it is easier to see.

## 1.3.38
Card keeps its size while the next word is loading, then morphs to the new size.

## 1.3.37
Mouse over a sentence: the cursor becomes a dot and the word under it is highlighted (darker orange).

## 1.3.36
Middle-click on a word reads it aloud (German or English detected automatically). No card opens.

## 1.3.35
Speaker button sits right after the title; settings and close stay on the right.

## 1.3.34
EN/DE switch removed from the card (language is detected automatically).

## 1.3.33
AI provider feature removed (settings, `ai.js`, `api.x.ai` and optional host permissions). Only the free dictionary and translation services remain.

## 1.3.32
Settings: animation speed (Fast 120 ms, Normal 250 ms, Custom 0–2000 ms) for the card and the highlights.

## 1.3.31
Card size animates between words; the old content fades out and the new content fades in.

## 1.3.30
Card keeps working in a tab that was open while the extension was reloaded (shows "refresh the page" instead of failing silently).

## 1.3.29
Card fades in and out (about 1/4 second).

## 1.3.28
Yellow border removed from the sentence card.

## 1.3.27
Scrollbar hidden on the card; card may be taller (85% of the window).

## 1.3.26
Settings: each highlight can be switched on or off (hover sentence, clicked word's sentence, clicked word, sentence being translated).

## 1.3.25
Moving to another word in the same sentence: the sentence highlight stays, the card, bracket and wire glide to the new word.

## Up to 1.3.24 (summary)
Synonyms and antonyms (English and German) with Persian and English meanings; speaker buttons; word info panel; settings page and logo; click a word to translate; double-click for the whole sentence; sentence hover highlight with multi-line bracket; two sentences highlighted at once; fades; German antonyms from German Wiktionary.

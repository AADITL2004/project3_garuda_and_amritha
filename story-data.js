/* The story's words live in data/story.json, made from the spreadsheet story.xlsx (tools/xlsx_to_json.py).
   No page has the words written into it: each one asks for the data while its drawings load, and puts the words
   into its story cards once they arrive. The data file is requested once per page with fetch().
   The story can be read in English, Hindi or Marathi: the language is chosen in Settings (music.js) and remembered
   in localStorage, and every page shows its words in that language. */
const STORY_URL = new URL('data/story.json', document.currentScript.src).href;
const FONT_URL = new URL('fonts/yatra-one-devanagari-400-normal.woff2', document.currentScript.src).href;
let storyRequest = null;

/* ---- the reading language: en, hi (Hindi) or mr (Marathi) ---- */
const STORY_LANGS = ['en', 'hi', 'mr'];
const STORY_LANG = (() => {
  try {
    const lang = JSON.parse(localStorage.getItem('garuda-settings') || '{}').lang;
    return STORY_LANGS.includes(lang) ? lang : 'en';
  } catch (e) { return 'en'; }
})();
document.documentElement.lang = STORY_LANG;

// Hindi and Marathi are written in Devanagari: Yatra One's Devanagari letters come from their own font file,
// which the browser only downloads when a page has Devanagari text on it
(() => {
  const style = document.createElement('style');
  style.textContent = `@font-face { font-family: "Yatra One"; src: url("${FONT_URL}") format("woff2"); font-display: swap;
    unicode-range: U+0900-097F, U+1CD0-1CF9, U+200C-200D, U+20A8, U+20B9, U+25CC, U+A830-A839, U+A8E0-A8FF; }`;
  document.head.appendChild(style);
})();

// the few words on the pages that are not part of the story
const UI_TEXT = {
  en: {
    characters: 'The Characters', close: 'Close', gathering: 'Gathering the characters…', tap: 'Tap to continue',
    storyFailed: 'The story couldn’t load. Check your connection and refresh the page to try again.',
    castFailed: 'The characters couldn’t load. Refresh the page to try again.',
  },
  hi: {
    characters: 'पात्र', close: 'बंद करें', gathering: 'पात्रों को बुलाया जा रहा है…', tap: 'आगे बढ़ने के लिए टैप करें',
    storyFailed: 'कहानी लोड नहीं हो सकी। अपना कनेक्शन जाँचें और फिर से कोशिश करने के लिए पेज रीफ़्रेश करें।',
    castFailed: 'पात्र लोड नहीं हो सके। फिर से कोशिश करने के लिए पेज रीफ़्रेश करें।',
  },
  mr: {
    characters: 'पात्रे', close: 'बंद करा', gathering: 'पात्रांना बोलावत आहोत…', tap: 'पुढे जाण्यासाठी टॅप करा',
    storyFailed: 'गोष्ट लोड होऊ शकली नाही. तुमचे कनेक्शन तपासा आणि पुन्हा प्रयत्न करण्यासाठी पेज रिफ्रेश करा.',
    castFailed: 'पात्रे लोड होऊ शकली नाहीत. पुन्हा प्रयत्न करण्यासाठी पेज रिफ्रेश करा.',
  },
};
function uiText(key) { return UI_TEXT[STORY_LANG][key] ?? UI_TEXT.en[key]; }

// one field in the reading language: line.text_hi for Hindi, line.text_mr for Marathi, the English if that cell is empty
function inLang(row, key) { return (STORY_LANG !== 'en' && row[`${key}_${STORY_LANG}`]) || row[key]; }

// the whole story with every title, line, name and description already in the reading language
function localise(story) {
  const pages = {};
  for (const [id, page] of Object.entries(story.pages ?? {})) {
    pages[id] = { ...page, title: inLang(page, 'title'),
                  lines: page.lines.map(line => ({ ...line, text: inLang(line, 'text') })) };
  }
  const characters = (story.characters ?? []).map(c => ({ ...c, name: inLang(c, 'name'), about: inLang(c, 'about') }));
  return { ...story, pages, characters };
}

// load the whole story (all pages, all characters) and hand back the parsed JSON
async function loadStory() {
  storyRequest ??= (async () => {
    const response = await fetch(STORY_URL);
    if (!response.ok) throw new Error(`Couldn't load the story data (${response.status} ${response.statusText})`);
    return localise(await response.json());
  })();
  try {
    return await storyRequest;
  } catch (err) {
    storyRequest = null;           // let a later call try again
    throw err;
  }
}

// one page of the story: its title and its lines, in order
async function storyPage(id) {
  const story = await loadStory();
  const page = story.pages?.[id];
  if (!page) throw new Error(`The story data has no page called "${id}"`);
  return page;
}

// the page's lines hold only where the camera and the card go; the words and scene descriptions come from the data
let storyLines = [];
function fillLines(lines, page) {
  if (page.lines.length !== lines.length)
    console.warn(`story.json has ${page.lines.length} lines for this page, but its animation has ${lines.length} moments`);
  lines.forEach((line, i) => {
    const row = page.lines[i] ?? {};
    line.text = row.text ?? '';
    line.scene = row.scene ?? '';
  });
  storyLines = lines;
  describeScene();
}

// screen readers: the picture's description follows the line that is showing (the counter reads "2 / 3")
function describeScene() {
  const scene = document.getElementById('scene'), count = document.getElementById('count');
  if (!scene || !count) return;
  const i = parseInt(count.textContent, 10) - 1;
  const desc = storyLines[i]?.scene;
  if (desc) scene.setAttribute('aria-label', `Scene: ${desc}`);
}
addEventListener('DOMContentLoaded', () => {
  const count = document.getElementById('count');
  if (count) new MutationObserver(describeScene).observe(count, { childList: true, characterData: true, subtree: true });
});

// if the data can't be loaded, say so on the card rather than leaving an empty scene
function storyFailed(err) {
  console.error(err);
  const text = document.getElementById('text'), card = document.getElementById('card');
  if (text) {
    text.setAttribute('role', 'alert');
    text.textContent = uiText('storyFailed');
  }
  if (card) {
    if (window.gsap) gsap.set(card, { y: 0, rotation: 0 });
    Object.assign(card.style, { left: '50%', top: '50%', right: 'auto', transform: 'translate(-50%, -50%)' });
  }
}

// the home page's characters panel: its heading and buttons in the reading language
addEventListener('DOMContentLoaded', () => {
  if (STORY_LANG === 'en') return;
  const set = (id, fn) => { const el = document.getElementById(id); if (el) fn(el); };
  set('castTitle', el => { el.textContent = uiText('characters'); });
  set('castClose', el => el.setAttribute('aria-label', uiText('close')));
  set('info', el => el.setAttribute('aria-label', uiText('characters')));
  document.querySelectorAll('.cast-note').forEach(el => { el.textContent = uiText('gathering'); });
});

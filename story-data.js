/* The story's words live in data/story.json, made from the spreadsheet story.xlsx (tools/xlsx_to_json.py).
   No page has the words written into it: each one asks for the data while its drawings load, and puts the words
   into its story cards once they arrive. The data file is requested once per page with fetch(). */
const STORY_URL = new URL('data/story.json', document.currentScript.src).href;
let storyRequest = null;

// load the whole story (all pages, all characters) and hand back the parsed JSON
async function loadStory() {
  storyRequest ??= (async () => {
    const response = await fetch(STORY_URL);
    if (!response.ok) throw new Error(`Couldn't load the story data (${response.status} ${response.statusText})`);
    return await response.json();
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
    text.textContent = 'The story couldn’t load. Check your connection and refresh the page to try again.';
  }
  if (card) {
    if (window.gsap) gsap.set(card, { y: 0, rotation: 0 });
    Object.assign(card.style, { left: '50%', top: '50%', right: 'auto', transform: 'translate(-50%, -50%)' });
  }
}

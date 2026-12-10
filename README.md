# Garuda and Amrita

Interactive Madhubani story. Plain HTML + JavaScript (GSAP), no build step.

Pages: home.html → prologue.html → screen2.html → screen3.html → story3.html → screen4.html → screen5.html → screen6.html
→ screen7.html → screen8.html → screen9.html → screen10.html → screen11.html → story11.html → screen12.html → story12.html
→ screen13.html → screen14.html → story14.html → back to home.html

The storyN.html pages are text-only story pages (the hand-drawn panel on an orange background) that fill in parts of the
original tale between scenes.

Mobile version: mobile/ (same pages, tap or swipe to move through the story, portrait framing).
Phones that open the home page are sent to mobile/ automatically; add ?desktop to the address to stay on the desktop version.
The mobile pages use the drawings from the main folders (../art, ../s2 …), so there is only one copy of the art.

Folders:
- art/ home page drawings · pro/ prologue drawings + story card
- s2/ … s14/ drawings for screens 2–14
- ui/ the hand-drawn story card, story-page panel, buttons and the character portraits for the home page's characters panel
- fonts/ Yatra One (Latin letters, and Devanagari letters for Hindi and Marathi) · vendor/ gsap.min.js
- mobile/ the phone pages + mobile.js / mobile.css
- audio/music.mp3 the background music · music.js the player, voice-over and the settings panel
- mudra.js the mudra camera · mp/ hand tracking files and the two mudra guide pictures

Story data: every word of the story (the cards, the scene descriptions read to screen readers, the story pages and the
characters) lives in story.xlsx. tools/xlsx_to_json.py turns it into data/story.json:

    python tools/xlsx_to_json.py story.xlsx data/story.json

Each page loads data/story.json with fetch() and async/await (story-data.js), waits for both the words and its drawings,
then starts its scene. If the data can't be loaded, the card says so instead of showing an empty scene.
Because the pages fetch a file, open the site through a web server (GitHub Pages, or `python -m http.server`),
not by double-clicking the HTML files.

Put everything at the top level of the repository (index.html must be in the root) and turn on GitHub Pages.

Background music: index.html is a small player page. It plays audio/music.mp3 on a seamless loop and shows the
story pages inside it, so the music carries on from page to page. Browsers only allow sound after the first
click, tap or key press, so the music starts then. Any page opened on its own address jumps into the player.

Mudra camera (Screen 5, "That night, Kadru gathered her sons…"): the page offers to turn on the camera; the visitor
raises one finger (Kadru's word) and then makes a thumb-up fist on a flat palm (no choice) to command her sons.
Saying no, or having no camera, plays the line as normal. Hand tracking is MediaPipe Hands, served from mp/
(model files end in .wasm so any static host serves them) and runs in the browser: nothing is recorded or sent.
The camera only works over https (GitHub Pages is) or on localhost.

Languages: the story can be read and heard in English, Hindi (हिन्दी) or Marathi (मराठी), chosen at the top of the
settings panel. The story cards, story pages, page titles, characters panel, the settings panel itself and the voice-over
all switch; the page reloads in the new language and the choice is remembered. The translations sit in story.xlsx, in a
Hindi and a Marathi column beside each English text column (an empty cell shows the English). Hindi uses a Hindi
(hi-IN) voice; Marathi uses a Marathi (mr-IN) voice where the device has one, and a Hindi voice otherwise. If the browser
has neither, the panel says so. Chrome, Edge and Android have Hindi voices; Edge and Android also have Marathi.
The scene descriptions for screen readers and the portrait descriptions stay in English.

Settings button: top right on every page. It opens sliders for voice-over volume and speed,
background music volume, and playback speed (how fast the animations and transitions run), and a Bionic reading
switch that bolds the start of each word on the story cards, story pages and characters panel. The choices are remembered.
While the voice-over is speaking, the background music dips to a quarter of its level and comes back up when it stops.

Characters: the i button on the home page (top right, beside settings) opens a panel of everyone in the story.

Accessibility: every button has a spoken label, the character portraits have full descriptions, and each scene's
picture is described for screen readers, changing with each line of the story.
Voice-over reads each story card aloud with the browser's own voice (it prefers an Indian English voice when the device has one).

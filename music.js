/* The player page around the story: background music, voice-over and the settings panel.
   The story pages play inside an iframe on this page, so the music, the voice and the settings carry on
   when the story moves from one page to the next.
   - Music streams and loops with no gap: two players take turns, crossfading at the loop point.
   - Voice-over reads each story card aloud as it appears (the browser's own voice for now).
   - While the voice-over speaks, the music dips to a quieter level and comes back up when it stops.
   - Settings (top right): language (English, Hindi, Marathi), voice-over volume and speed, music volume, playback speed,
     bionic reading. They are remembered. */
(function () {
  const script = document.currentScript;
  const SRC = script.dataset.src;                                  // the mp3
  const BASE = script.src.replace(/music\.js(\?.*)?$/, '');        // folder this script lives in (fonts sit beside it)
  const FADE_IN = 2.5;                                             // seconds, the music's very first start
  const XFADE = 2;                                                 // seconds of overlap at the loop point

  /* ---- settings, remembered between visits ---- */
  const KEY = 'garuda-settings';
  const DEFAULTS = { lang: 'en', voiceVol: 0.8, voiceRate: 1, musicVol: 0.6, speed: 1, bionic: 0 };
  const S = { ...DEFAULTS };
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  if (!['en', 'hi', 'mr'].includes(S.lang)) S.lang = 'en';
  document.documentElement.lang = S.lang;

  const frame = document.getElementById('story');

  // which page to show: index.html#p=screen3.html opens screen 3, otherwise the home page
  const m = location.hash.match(/^#p=(.+)$/);
  const first = m ? decodeURIComponent(m[1]) : 'home.html';
  frame.src = /^[\w-]+\.html(#[\w-]*)?$/.test(first) ? first : 'home.html';

  frame.addEventListener('load', () => {
    const w = frame.contentWindow, d = frame.contentDocument;
    const page = w.location.pathname.split('/').pop() + w.location.hash;
    // keep the address bar pointing at the current page, so a refresh comes back to it
    history.replaceState(null, '', page === 'home.html' ? location.pathname + location.search : '#p=' + encodeURIComponent(page));
    document.title = d.title;
    w.focus();                                                     // so the arrow keys reach the story straight away
    listen(d);
    applySpeed();
    narrate(d, w);
    bionicPage(d, w);
  });

  /* ---- playback speed: every animation on the page runs through GSAP's global timeline ---- */
  function applySpeed() {
    const w = frame.contentWindow;
    try { if (w && w.gsap) w.gsap.globalTimeline.timeScale(S.speed); } catch (e) {}
  }

  /* ---- voice-over: read each story card aloud as its words change, in the reading language ----
     English prefers an Indian English voice. Hindi uses a Hindi (hi-IN) voice. Marathi uses a Marathi (mr-IN) voice,
     and if the browser has none, a Hindi voice, which reads the same Devanagari letters. */
  const synth = window.speechSynthesis;
  const SPEECH_LANG = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN' };
  let voice = null, voiceFits = true, lastLine = '', panelReady = false;
  function pickVoice() {
    if (!synth) return;
    const vs = synth.getVoices(), find = re => vs.find(v => re.test(v.lang));
    if (S.lang === 'hi') voice = find(/^hi\b/i);
    else if (S.lang === 'mr') voice = find(/^mr\b/i) || find(/^hi\b/i);
    else voice = find(/^en[-_]IN/i) || find(/^en[-_]GB/i) || find(/^en/i);
    voice = voice || null;
    voiceFits = !!voice || S.lang === 'en' || !vs.length;
    if (panelReady) paintVoiceNote();          // the settings panel is built further down
  }
  if (synth) { pickVoice(); synth.addEventListener && synth.addEventListener('voiceschanged', pickVoice); }
  function speak(text) {
    if (!synth) return;
    synth.cancel();
    lastLine = text;
    if (!text || S.voiceVol <= 0) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = SPEECH_LANG[S.lang];
    if (voice) { u.voice = voice; u.lang = voice.lang; }
    u.volume = S.voiceVol; u.rate = S.voiceRate;
    synth.speak(u);
  }
  function narrate(d, w) {
    if (synth) synth.cancel();
    lastLine = '';
    const el = d.getElementById('text');
    if (!el) return;
    let t = 0;
    new w.MutationObserver(() => {
      // wait a beat so the card has dropped in before the voice starts
      clearTimeout(t);
      const line = el.textContent.trim();
      t = setTimeout(() => { if (line && line !== lastLine) speak(line); }, 450);
    }).observe(el, { childList: true, characterData: true, subtree: true });
    w.addEventListener('pagehide', () => { clearTimeout(t); if (synth) synth.cancel(); });
  }

  /* ---- the music ---- */
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = AC && SRC ? new AC() : null;
  let master = null, duck = null, decks = [], cur = 0, started = false, handing = false;
  if (ctx) {
    duck = ctx.createGain(); duck.gain.value = 1; duck.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = S.musicVol; master.connect(duck);
    decks = [0, 1].map(i => {
      const el = new Audio(); el.preload = i === 0 ? 'auto' : 'none'; el.src = SRC;
      const g = ctx.createGain(); g.gain.value = 0;
      ctx.createMediaElementSource(el).connect(g); g.connect(master);
      return { el, g };
    });
    decks.forEach(d => {
      d.el.addEventListener('timeupdate', watch);
      // a safety net: if a player ever reaches its end anyway, carry straight on with the other
      d.el.addEventListener('ended', () => { if (decks[cur] === d) { handing = false; d.el.currentTime = d.el.duration; watch(); } });
    });
    setInterval(watch, 100);
  }
  function fade(g, to, secs) {
    const t = ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(to, t + secs);
  }
  function start() {
    if (!ctx || started) return;
    started = true;
    const d = decks[cur];
    d.el.play().then(() => fade(d.g, 1, FADE_IN), () => { started = false; });
    decks[1 - cur].el.preload = 'auto';
  }
  // near the end of the track, the other player starts from the top and the two crossfade
  function watch() {
    const d = decks[cur], dur = d.el.duration;
    if (!started || handing || !isFinite(dur) || d.el.currentTime < dur - XFADE - .05) return;
    handing = true;
    const next = decks[1 - cur];
    next.el.currentTime = 0;
    next.el.play().then(() => {
      fade(next.g, 1, XFADE); fade(d.g, 0, XFADE);
      setTimeout(() => { d.el.pause(); d.el.currentTime = 0; handing = false; }, XFADE * 1000 + 150);
      cur = 1 - cur;
    }, () => { handing = false; });
  }
  // browsers only let sound start after the visitor clicks, taps or presses a key,
  // so the music starts on the first one (on this page or inside the story)
  function unlock() {
    if (!ctx) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    start();
  }
  function listen(target) {
    ['pointerdown', 'touchend', 'keydown', 'click'].forEach(ev => target.addEventListener(ev, unlock, true));
  }
  listen(document);
  if (ctx) {
    ctx.onstatechange = () => { if (ctx.state === 'running') start(); };
    if (ctx.state === 'running') start();                       // if the browser already allows sound, start straight away
  }

  /* ---- the music dips under the voice-over ----
     The browser's speech can be cut off without telling us, so rather than trusting its start and end events
     we check a few times a second whether it is speaking, and glide the music down or back up. */
  const DUCK = 0.25;                       // the music plays at a quarter of its level while the voice speaks
  let ducked = false;
  function duckCheck() {
    if (!duck) return;
    const talking = !!(synth && (synth.speaking || synth.pending)) && S.voiceVol > 0;
    if (talking === ducked) return;
    ducked = talking;
    const t = ctx.currentTime;
    duck.gain.cancelScheduledValues(t); duck.gain.setValueAtTime(duck.gain.value, t);
    duck.gain.linearRampToValueAtTime(talking ? DUCK : 1, t + (talking ? .35 : .9));
  }
  setInterval(duckCheck, 120);

  /* ---- bionic reading: the first part of each word in bold, to guide the eye along the line ----
     The story pages keep their own words; this only wraps the start of each word in <b> while it is turned on. */
  const BIONIC_CSS = '.bionic b { font-weight: 700; -webkit-text-stroke: .035em currentColor; } .bionic { letter-spacing: .01em; }';
  // Hindi and Marathi words are counted in whole letters with their vowel signs (क + ि = कि), never split inside one,
  // and never just after a virama (्), so a joined letter like क्ष stays whole
  const graphemes = window.Intl && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  const splitLetters = w => graphemes ? [...graphemes.segment(w)].map(g => g.segment) : w.match(/\P{M}\p{M}*/gu) || [];
  function bionicHTML(text) {
    const esc = t => t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    return text.split(/(\s+)/).map(part => {
      const m = part.match(/^([^\p{L}]*)([\p{L}\p{M}\u200C\u200D’'-]+)(.*)$/u);
      if (!m) return esc(part);
      const word = m[2], parts = splitLetters(word);
      const letters = parts.filter(g => /\p{L}/u.test(g)).length;
      const n = letters <= 3 ? 1 : Math.ceil(letters / 2);
      let i = 0, k = 0;
      while (i < parts.length && (k < n || /\u094D[\u200C\u200D]?$/.test(parts[i - 1] || ''))) { if (/\p{L}/u.test(parts[i])) k++; i++; }
      const head = parts.slice(0, i).join('');
      return esc(m[1]) + '<b>' + esc(head) + '</b>' + esc(word.slice(head.length)) + esc(m[3]);
    }).join('');
  }
  // the blocks of reading text on a page: the story card, the story pages' paragraphs, the characters panel
  const READING = '#text, .cast li p';
  function bionicPage(d, w) {
    if (!d || !d.body) return;
    if (!d.getElementById('bionic-css')) { const st = d.createElement('style'); st.id = 'bionic-css'; st.textContent = BIONIC_CSS; d.head.appendChild(st); }
    // the characters panel fills in once its data arrives: catch those paragraphs too
    const cast = d.getElementById('castList');
    if (cast && !cast.bionicWatch) {
      cast.bionicWatch = new w.MutationObserver(() => bionicPage(d, w));
      cast.bionicWatch.observe(cast, { childList: true });
    }
    d.querySelectorAll(READING).forEach(el => {
      if (!el.bionicWatch) {
        // when the page puts new words in, redo the bold if bionic reading is on
        el.bionicWatch = new w.MutationObserver(() => { if (!el.bionicBusy) paintBionic(el); });
        el.bionicWatch.observe(el, { childList: true, characterData: true, subtree: true });
      }
      paintBionic(el);
    });
  }
  function paintBionic(el) {
    const plain = el.textContent;
    el.bionicBusy = true;
    if (S.bionic) { el.innerHTML = bionicHTML(plain); el.classList.add('bionic'); }
    else if (el.querySelector('b')) { el.textContent = plain; el.classList.remove('bionic'); }
    else el.classList.remove('bionic');
    // let the observer see our own change go by before listening again
    Promise.resolve().then(() => { el.bionicBusy = false; });
  }

  /* ---- the settings button and panel, top right, styled like the home button and the story cards ---- */
  const style = document.createElement('style');
  style.textContent = `
    @font-face { font-family: "Yatra One"; src: url("${BASE}fonts/yatra-one-latin-400-normal.woff2") format("woff2"); font-display: swap; }
    @font-face { font-family: "Yatra One"; src: url("${BASE}fonts/yatra-one-devanagari-400-normal.woff2") format("woff2"); font-display: swap;
      unicode-range: U+0900-097F, U+1CD0-1CF9, U+200C-200D, U+20A8, U+20B9, U+25CC, U+A830-A839, U+A8E0-A8FF; }
    .set-btn { position: fixed; z-index: 21; top: max(16px, calc(env(safe-area-inset-top, 0px) + 12px)); right: max(16px, calc(env(safe-area-inset-right, 0px) + 12px));
      width: 46px; height: 46px; border-radius: 50%; border: 0; box-sizing: border-box; padding: 0;
      background: #9b2a2a url("${BASE}ui/settings.webp") center / 100% 100% no-repeat; color: #fff7e6; cursor: pointer; display: grid; place-items: center;
      transition: transform .25s cubic-bezier(.3,1.7,.5,1); -webkit-tap-highlight-color: transparent; }
    .set-btn:hover, .set-btn:focus-visible { transform: scale(1.12); }
    .set-btn { transition: transform .35s cubic-bezier(.3,1.7,.5,1); } .set-btn[aria-expanded="true"] { transform: rotate(60deg); }
    .set-btn svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; transition: transform .35s; }
    .set-btn:focus-visible, .set-panel :focus-visible { outline: 3px solid #f8e25a; outline-offset: 3px; }
    .set-panel { position: fixed; z-index: 20; top: calc(max(16px, calc(env(safe-area-inset-top, 0px) + 12px)) + 56px); right: max(16px, calc(env(safe-area-inset-right, 0px) + 12px));
      width: min(300px, calc(100vw - 32px)); box-sizing: border-box; padding: 16px 18px 12px;
      font-family: "Yatra One", Georgia, serif; color: #fff7e6; background: #9b2a2a;
      border: 3px solid #fff7e6; outline: 6px solid #9b2a2a; border-radius: 6px; box-shadow: 0 14px 40px rgba(0,0,0,.45);
      transform-origin: top right; transform: scale(.85) translateY(-10px); opacity: 0; pointer-events: none;
      transition: opacity .2s, transform .3s cubic-bezier(.3,1.6,.5,1); max-height: calc(100vh - 110px); overflow: auto; }
    .set-panel.on { opacity: 1; transform: none; pointer-events: auto; }
    .set-panel h2 { margin: 0 0 8px; font-size: 20px; font-weight: 400; letter-spacing: .03em; }
    .set-panel h3 { margin: 12px 0 2px; font-size: 15px; font-weight: 400; color: #f8e25a; letter-spacing: .04em; }
    .set-row { display: grid; grid-template-columns: 62px 1fr 46px; align-items: center; gap: 8px; font-size: 14px; min-height: 34px; }
    .set-row output { text-align: right; font-variant-numeric: tabular-nums; }
    .set-row input[type=range] { -webkit-appearance: none; appearance: none; width: 100%; height: 28px; background: transparent; margin: 0; cursor: pointer; }
    .set-row input[type=range]::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: linear-gradient(90deg, #f8e25a var(--fill, 50%), rgba(255,247,230,.35) var(--fill, 50%)); }
    .set-row input[type=range]::-moz-range-track { height: 6px; border-radius: 3px; background: rgba(255,247,230,.35); }
    .set-row input[type=range]::-moz-range-progress { height: 6px; border-radius: 3px; background: #f8e25a; }
    .set-row input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 20px; height: 20px; margin-top: -7px; border-radius: 50%; background: #fff7e6; border: 3px solid #f8e25a; }
    .set-row input[type=range]::-moz-range-thumb { width: 14px; height: 14px; border-radius: 50%; background: #fff7e6; border: 3px solid #f8e25a; }
    .set-note { margin: 2px 0 0; font-size: 12px; opacity: .75; font-family: Georgia, serif; }
    .set-check { display: flex; align-items: center; gap: 10px; font-size: 15px; min-height: 34px; cursor: pointer; }
    .set-check input { width: 20px; height: 20px; margin: 0; accent-color: #f8e25a; cursor: pointer; }
    .set-langs { display: flex; gap: 6px; margin: 4px 0 2px; border: 0; padding: 0; }
    .set-langs label { flex: 1; position: relative; cursor: pointer; }
    .set-langs input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
    .set-langs span { display: block; text-align: center; font-size: 15px; padding: 4px 4px 5px; border: 2px solid #fff7e6; border-radius: 999px; }
    .set-langs input:checked + span { background: #f8e25a; border-color: #f8e25a; color: #5a0b0b; }
    .set-langs input:focus-visible + span { outline: 3px solid #f8e25a; outline-offset: 3px; }
    .set-reset { margin-top: 12px; font: inherit; font-size: 13px; color: #fff7e6; background: transparent; border: 2px solid #fff7e6; border-radius: 999px; padding: 3px 12px 4px; cursor: pointer; }
    @media (orientation: landscape) and (max-height: 520px) { .set-btn { width: 38px; height: 38px; } .set-panel { top: 62px; } }
    @media (prefers-reduced-motion: reduce) { .set-btn, .set-btn svg, .set-panel { transition: none; } }`;
  document.head.appendChild(style);

  const GEAR = '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8"/><circle cx="12" cy="12" r="6.4"/>';
  const btn = document.createElement('button');
  btn.className = 'set-btn'; btn.type = 'button';
  btn.setAttribute('aria-label', 'Settings'); btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'set-panel');
  btn.innerHTML = '';   // the hand-drawn settings icon is the button's background

  // the panel's own words, in the reading language
  const WORDS = {
    en: { settings: 'Settings', language: 'Language', voice: 'Voice-over', music: 'Background music', playback: 'Playback',
          volume: 'Volume', speed: 'Speed', reading: 'Reading', bionic: 'Bionic reading', reset: 'Reset',
          playbackNote: 'How fast the animations and transitions play.',
          bionicNote: 'Bolds the start of each word to guide your eye along the line.',
          noVoice: 'This browser has no voice for read-aloud.', noLangVoice: '' },
    hi: { settings: 'सेटिंग्स', language: 'भाषा', voice: 'वॉइस-ओवर', music: 'पार्श्व संगीत', playback: 'प्लेबैक',
          volume: 'आवाज़', speed: 'गति', reading: 'पढ़ना', bionic: 'बायोनिक रीडिंग', reset: 'रीसेट',
          playbackNote: 'एनिमेशन और बदलाव कितनी तेज़ी से चलें।',
          bionicNote: 'हर शब्द का शुरुआती हिस्सा मोटा करता है, ताकि नज़र पंक्ति पर आसानी से चले।',
          noVoice: 'इस ब्राउज़र में पढ़कर सुनाने के लिए कोई आवाज़ नहीं है।',
          noLangVoice: 'इस ब्राउज़र में हिंदी आवाज़ नहीं मिली, इसलिए वॉइस-ओवर शायद न चले। Chrome या Edge आज़माएँ।' },
    mr: { settings: 'सेटिंग्ज', language: 'भाषा', voice: 'व्हॉइस-ओव्हर', music: 'पार्श्वसंगीत', playback: 'प्लेबॅक',
          volume: 'आवाज', speed: 'वेग', reading: 'वाचन', bionic: 'बायोनिक रीडिंग', reset: 'रीसेट',
          playbackNote: 'अ‍ॅनिमेशन आणि बदल किती वेगाने चालावेत.',
          bionicNote: 'प्रत्येक शब्दाचा सुरुवातीचा भाग ठळक करते, जेणेकरून नजर ओळीवरून सहज फिरेल.',
          noVoice: 'या ब्राउझरमध्ये वाचून दाखवण्यासाठी आवाज नाही.',
          noLangVoice: 'या ब्राउझरमध्ये मराठी किंवा हिंदी आवाज सापडला नाही, त्यामुळे व्हॉइस-ओव्हर कदाचित चालणार नाही. Chrome किंवा Edge वापरून पाहा.' },
  };
  const W = k => WORDS[S.lang][k] ?? WORDS.en[k];
  // each language is named in its own script, so a reader can always find theirs
  const LANGS = [['en', 'English', 'English'], ['hi', 'हिन्दी', 'Hindi'], ['mr', 'मराठी', 'Marathi']];

  // each slider: [setting, label, min, max, step, how to show the value]
  const pct = v => Math.round(v * 100) + '%', times = v => v.toFixed(2).replace(/0$/, '') + '×';
  const sections = () => [
    [W('voice'), [['voiceVol', W('volume'), 0, 1, .05, pct], ['voiceRate', W('speed'), .5, 2, .05, times]],
      synth ? '<span data-voice-note></span>' : W('noVoice')],
    [W('music'), [['musicVol', W('volume'), 0, 1, .05, pct]], ''],
    [W('playback'), [['speed', W('speed'), .5, 2, .05, times]], W('playbackNote')],
  ];
  const panel = document.createElement('div');
  panel.className = 'set-panel'; panel.id = 'set-panel'; panel.setAttribute('role', 'dialog');
  function build() {
    panel.setAttribute('aria-label', W('settings'));
    btn.setAttribute('aria-label', W('settings'));
    panel.innerHTML = `<h2>${W('settings')}</h2>`
      + `<h3 id="set-lang-h">${W('language')}</h3><div class="set-langs" role="radiogroup" aria-labelledby="set-lang-h">`
      + LANGS.map(([code, name, english]) =>
          `<label lang="${code}"><input type="radio" name="set-lang" data-k="lang" value="${code}" aria-label="${name === english ? name : name + ' (' + english + ')'}"><span>${name}</span></label>`).join('')
      + '</div>'
      + sections().map(([title, rows, note]) =>
        `<h3>${title}</h3>` + rows.map(([k, label, min, max, step]) =>
          `<label class="set-row"><span>${label}</span><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" aria-label="${title}: ${label}"><output data-o="${k}"></output></label>`).join('')
        + (note ? `<p class="set-note">${note}</p>` : '')).join('')
      + `<h3>${W('reading')}</h3><label class="set-check"><input type="checkbox" data-k="bionic"><span>${W('bionic')}</span></label>`
      + `<p class="set-note">${W('bionicNote')}</p>`
      + `<button class="set-reset" type="button">${W('reset')}</button>`;
    panel.querySelector('.set-reset').addEventListener('click', () => {
      Object.assign(S, DEFAULTS, { lang: S.lang }); paint(); Object.keys(S).forEach(apply); save();   // the language stays
    });
    paintVoiceNote();
  }
  // under the voice-over sliders: say so if the browser has no voice for the chosen language
  function paintVoiceNote() {
    const note = panel.querySelector('[data-voice-note]');
    if (!note) return;
    note.textContent = voiceFits ? '' : W('noLangVoice');
    note.parentElement.hidden = voiceFits;
  }
  build(); panelReady = true;
  document.body.append(panel, btn);

  const FMT = {}; sections().forEach(([, rows]) => rows.forEach(([k, , , , , f]) => { FMT[k] = f; }));
  function paint() {
    panel.querySelectorAll('input[type=radio]').forEach(inp => { inp.checked = S[inp.dataset.k] === inp.value; });
    panel.querySelectorAll('input[type=checkbox]').forEach(inp => { inp.checked = !!S[inp.dataset.k]; });
    panel.querySelectorAll('input[type=range]').forEach(inp => {
      const k = inp.dataset.k; inp.value = S[k];
      inp.style.setProperty('--fill', ((S[k] - inp.min) / (inp.max - inp.min) * 100) + '%');
      panel.querySelector(`output[data-o="${k}"]`).textContent = FMT[k](S[k]);
    });
  }
  function apply(k) {
    if (k === 'musicVol' && master) {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(S.musicVol, t + .15);
    }
    if (k === 'speed') applySpeed();
    if (k === 'bionic') { try { bionicPage(frame.contentDocument, frame.contentWindow); } catch (e) {} }
  }
  // a new language: the panel and the voice switch over, and the story page reloads with its words in that language
  function setLang(lang) {
    if (lang === document.documentElement.lang) return;
    document.documentElement.lang = lang;
    if (synth) synth.cancel();
    lastLine = '';
    pickVoice(); build(); paint();
    const first = panel.querySelector(`input[value="${lang}"]`); first && first.focus({ preventScroll: true });
    try { frame.contentWindow.location.reload(); } catch (e) {}
  }
  panel.addEventListener('input', e => {
    const k = e.target.dataset && e.target.dataset.k; if (!k) return;
    const t = e.target.type;
    S[k] = t === 'checkbox' ? (e.target.checked ? 1 : 0) : t === 'radio' ? e.target.value : +e.target.value;
    save(); paint(); apply(k);
    if (k === 'lang') setLang(S.lang);
  });
  // once a voice slider is let go, say the current line again so the change can be heard
  panel.addEventListener('change', e => {
    const k = e.target.dataset && e.target.dataset.k;
    if ((k === 'voiceVol' || k === 'voiceRate') && lastLine) speak(lastLine);
  });
  function setOpen(on) {
    panel.classList.toggle('on', on);
    btn.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (on) { paint(); const f = panel.querySelector('input'); f && f.focus({ preventScroll: true }); }
    else { const w = frame.contentWindow; w && w.focus(); }    // the arrow keys go back to the story
  }
  btn.addEventListener('click', () => setOpen(!panel.classList.contains('on')));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && panel.classList.contains('on')) { setOpen(false); btn.focus(); } });
  // a click or tap back in the story closes the panel
  frame.addEventListener('load', () => frame.contentDocument.addEventListener('pointerdown', () => panel.classList.contains('on') && setOpen(false)));
  paint();

  // a handle for testing
  window.storySettings = { S, get playing() { return started; }, master, duck, decks, speak };
})();

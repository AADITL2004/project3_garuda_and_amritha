/* Kadru's command, made with the visitor's own hands.
   On the line where Kadru orders her sons, the page offers to turn on the camera. The visitor makes two
   mudras: (1) one finger raised, "this is my word"; (2) a thumb-up fist resting on a flat palm,
   "you have no choice" (the fist is what the camera checks for). The first draws her sons in, the second makes them bow and the story moves on.
   Saying no, or a camera that isn't available, leaves the line exactly as it was.
   Hand tracking is MediaPipe Hands, served from the mp/ folder and run entirely in the browser:
   nothing from the camera is recorded or sent anywhere. */
(function () {
  const MP = document.currentScript.src.replace(/mudra\.js(\?.*)?$/, '') + 'mp/'; // the hand tracking files sit beside this script
  const LINE = 1;          // "That night, Kadru gathered her sons…"
  const HOLD = 0.8;        // seconds a mudra must be held
  const ASK_AFTER = 1.4;   // seconds after the card lands

  const $ = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
  const ask = $(`<div class="mudra-ask" role="dialog" aria-labelledby="mudra-ask-t" hidden>
      <p id="mudra-ask-t">Kadru gives her sons an order.<br>Will you give it with her? Turn on your camera and make two mudras.</p>
      <div class="mudra-row"><button class="mudra-yes">Turn on camera</button><button class="mudra-no">No, continue</button></div>
      <p class="mudra-small">The camera stays on this device: nothing is recorded or sent.</p>
    </div>`);
  const panel = $(`<div class="mudra-panel" hidden>
      <div class="mudra-cam"><video playsinline muted></video><div class="mudra-msg">Starting camera…</div></div>
      <ol class="mudra-steps">
        <li data-step="0"><img src="${MP}mudra1.webp" alt=""><span><b>1</b> Raise one finger: <i>my word</i></span><em></em></li>
        <li data-step="1"><img src="${MP}mudra2.webp" alt=""><span><b>2</b> Thumb-up fist on a flat palm: <i>no choice</i></span><em></em></li>
      </ol>
      <button class="mudra-skip">Skip</button>
    </div>`);
  document.body.append(ask, panel);
  const video = panel.querySelector('video'), msg = panel.querySelector('.mudra-msg');
  const steps = [...panel.querySelectorAll('li')];

  let asked = false, state = 'idle', stream = null, hands = null, raf = 0, step = 0, held = 0, last = 0, sent = false;

  // called by the page when the line starts: true means "I'm handling the snakes on this line"
  window.mudraLine = function () {
    if (asked) return false;
    asked = true; state = 'asking';
    setTimeout(() => { if (state === 'asking') { ask.hidden = false; requestAnimationFrame(() => ask.classList.add('on')); ask.querySelector('.mudra-yes').focus({ preventScroll: true }); } }, ASK_AFTER * 1000);
    return true;
  };
  // called by the page whenever the line changes
  window.mudraClose = function () {
    if (state === 'idle') return;
    const hadSnakes = step > 0;
    finish();
    if (!hadSnakes) gather(true);
  };
  window.mudraBusy = () => state !== 'idle';

  ask.querySelector('.mudra-no').addEventListener('click', () => { finish(); gather(true); });
  ask.querySelector('.mudra-yes').addEventListener('click', start);
  panel.querySelector('.mudra-skip').addEventListener('click', () => { const s = step; finish(); if (!s) gather(true); });
  [ask, panel].forEach(el => el.addEventListener('keydown', e => e.stopPropagation()));

  function hideAsk() { ask.classList.remove('on'); setTimeout(() => { ask.hidden = true; }, 300); }
  function finish() {
    state = 'idle'; hideAsk();
    panel.classList.remove('on'); setTimeout(() => { panel.hidden = true; }, 350);
    cancelAnimationFrame(raf);
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    video.srcObject = null;
  }
  function say(t) { msg.textContent = t; msg.hidden = !t; }
  function unavailable(why) {
    say(why);
    setTimeout(() => { if (state === 'camera') { finish(); gather(true); } }, 2600);
  }

  async function start() {
    hideAsk(); state = 'camera'; step = 0; held = 0;
    steps.forEach(s => s.className = ''); steps[0].className = 'now';
    panel.hidden = false; requestAnimationFrame(() => panel.classList.add('on'));
    say('Starting camera…');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return unavailable('This browser can’t use a camera here. Carrying on…');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    } catch (e) {
      return unavailable(e && e.name === 'NotAllowedError' ? 'The camera wasn’t allowed. Carrying on…' : 'No camera found. Carrying on…');
    }
    if (state !== 'camera') { stream.getTracks().forEach(t => t.stop()); stream = null; return; }
    video.srcObject = stream; await video.play().catch(() => {});
    say('Loading hand tracking…');
    try { await loadHands(); } catch (e) { return unavailable('Hand tracking couldn’t load. Carrying on…'); }
    if (state !== 'camera') return;
    say('Show your hands to the camera');
    last = performance.now(); loop();
  }

  function loadHands() {
    if (hands) return Promise.resolve();
    return new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = MP + 'hands.js';
      s.onload = async () => {
        try {
          // model files are stored with a .wasm ending so any static host serves them as plain binary
          hands = new Hands({ locateFile: f => MP + f + (/\.(tflite|binarypb|data)$/.test(f) ? '.wasm' : '') });
          hands.setOptions({ maxNumHands: 2, modelComplexity: 0, minDetectionConfidence: 0.6, minTrackingConfidence: 0.5 });
          hands.onResults(onResults);
          await hands.initialize(); ok();
        } catch (e) { no(e); }
      };
      s.onerror = no; document.head.appendChild(s);
    });
  }
  async function loop() {
    if (state !== 'camera') return;
    if (video.readyState >= 2 && !sent) { sent = true; try { await hands.send({ image: video }); } catch (e) {} sent = false; }
    raf = requestAnimationFrame(loop);
  }

  /* ---- reading the hand ---- */
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const FINGERS = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]]; // index, middle, ring, little: knuckle, middle joint, tip
  function fingers(h) {
    const w = h[0];
    return FINGERS.map(([k, p, t]) => {
      const r = d(w, h[t]) / d(w, h[p]);
      return r > 1.25 ? 'out' : r < 1.0 ? 'in' : '?';
    });
  }
  const size = h => d(h[0], h[9]);
  // thumb sticks out: its tip is well away from the index knuckle and further from the wrist than its own joint
  const thumbOut = h => d(h[4], h[5]) > size(h) * 0.75 && d(h[0], h[4]) > d(h[0], h[3]);
  function suchi(h) { const f = fingers(h); return f[0] === 'out' && f[1] === 'in' && f[2] === 'in' && f[3] === 'in'; }
  function fist(h) { const f = fingers(h); return f.every(x => x !== 'out') && f.filter(x => x === 'in').length >= 3; }
  // the flat palm underneath is seen edge-on by a webcam, so the camera rarely finds it:
  // the thumb-up fist on top is what's recognised (with or without the lower hand in view)
  function shikhara(list) { return list.some(h => fist(h) && thumbOut(h)); }

  function onResults(res) {
    if (state !== 'camera') return;
    const now = performance.now(), dt = Math.min(.2, (now - last) / 1000); last = now;
    const list = res.multiHandLandmarks || [];
    if (!list.length) { say(step === 0 ? 'Show your hand to the camera' : 'Now both hands…'); held = Math.max(0, held - dt * 2); return mark(); }
    say('');
    const ok = step === 0 ? list.some(suchi) : shikhara(list);
    held = ok ? held + dt : Math.max(0, held - dt * 1.5);
    mark();
    if (held >= HOLD) done();
  }
  function mark() { steps[step].style.setProperty('--p', Math.min(1, held / HOLD)); }
  function done() {
    held = 0; steps[step].className = 'done'; steps[step].style.setProperty('--p', 1);
    if (step === 0) {
      gather(true);                                   // her sons slither in to her
      step = 1; steps[1].className = 'now';
      return;
    }
    // her sons bow their heads, she nods, and the story moves on
    SNAKES.forEach((n, j) => gsap.to(P[n], { scale: .82, duration: .35, delay: j * .06, ease: 'sine.out', yoyo: true, repeat: 1 }));
    nod(kadru, -5);
    say('Her sons obey.');
    state = 'leaving';
    cancelAnimationFrame(raf);
    setTimeout(() => { if (state !== 'leaving') return; finish(); show(index + 1); }, 1900);
  }
})();

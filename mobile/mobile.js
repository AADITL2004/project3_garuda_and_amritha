/* Mobile layer shared by every story page.
   - Portrait phones get their own camera: the scene fits the width and zooms from there,
     and the flat sky colour fills the space above it.
   - Navigation is by tapping (right side = next, left edge = back) or swiping. */
const PORTRAIT = () => innerWidth < innerHeight;
const IS_PORTRAIT = PORTRAIT();
const PMIN = 2.2; // never zoom out so far in portrait that the scene becomes a thin strip

// rewrite each line's camera for portrait: line.p = {x, y, z} overrides; z is in "fit the width" units
function portraitLines(lines) {
  if (!IS_PORTRAIT) return lines;
  lines.forEach(l => {
    const p = l.p || {};
    l.cam = { x: p.x ?? l.cam.x, y: p.y ?? l.cam.y, z: p.z ?? Math.max(PMIN + .2, l.cam.z * 2.1) };
  });
  return lines;
}
function portraitCam(c, p = {}) {
  if (!IS_PORTRAIT) return c;
  Object.assign(c, { x: p.x ?? c.x, y: p.y ?? c.y, z: p.z ?? PMIN });
  return c;
}
function cardBand() {
  const card = document.getElementById('card');
  return card ? card.offsetTop + card.offsetHeight + 10 : 0;
}
function mobileView(c, W, H) {
  const vw = innerWidth, vh = innerHeight;
  if (!IS_PORTRAIT) {
    const s = Math.max(vh / H, vw / W) * c.z;
    let tx = vw / 2 - c.x * s, ty = vh / 2 - c.y * s;
    tx = Math.min(0, Math.max(vw - W * s, tx)); ty = Math.min(0, Math.max(vh - H * s, ty));
    return { s, tx, ty };
  }
  const s = vw / W * Math.max(c.z, PMIN), band = cardBand();
  let tx = vw / 2 - c.x * s;
  tx = Math.min(0, Math.max(vw - W * s, tx));
  let ty;
  if (H * s <= vh) ty = vh - H * s;                        // short scene: it stands on the bottom edge, sky above
  else {
    ty = (band + vh) / 2 - c.y * s;                         // tall scene: the subject sits in the space below the card
    ty = Math.min(0, Math.max(vh - H * s, ty));
  }
  return { s, tx, ty };
}
// a turn of the phone gets the other layout
addEventListener('resize', () => { if (PORTRAIT() !== IS_PORTRAIT) location.reload(); });

/* ---- Taps and swipes ---- */
(function () {
  let sx = null, sy = 0, idle;
  const press = id => { const b = document.getElementById(id); if (b && !b.disabled) b.click(); };
  const hint = document.createElement('div');
  hint.className = 'taphint';
  addEventListener('DOMContentLoaded', () => {
    // in the reading language: story-data.js has loaded by now
    hint.textContent = typeof uiText === 'function' ? uiText('tap') : 'Tap to continue';
    document.body.appendChild(hint);
  });
  function nudge() {
    hint.classList.remove('on'); clearTimeout(idle);
    idle = setTimeout(() => {
      if (typeof busy !== 'undefined' && busy) return nudge();
      hint.classList.add('on');
    }, 4500);
  }
  addEventListener('load', nudge);
  addEventListener('pointerdown', e => {
    if (e.target.closest('a, button, .mudra-ask, .mudra-panel')) { sx = null; return; }
    sx = e.clientX; sy = e.clientY;
  });
  addEventListener('pointerup', e => {
    if (sx === null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
    nudge();
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) return press(dx < 0 ? 'next' : 'prev');
    if (Math.hypot(dx, dy) < 24) press(e.clientX < innerWidth * 0.28 ? 'prev' : 'next');
  });
  addEventListener('keydown', nudge);
})();

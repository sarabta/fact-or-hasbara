/* The 3D exhibition hall: a room the visitor walks around in first person,
   dressed the way a small team dresses a borrowed hall. Four screens stand in
   the space with a Y+ guide beside each, attendees wander and chat, and the
   walls carry Y+'s Instagram posts, printed sheet by sheet and pasted up.
   The page (index.html) opens its panels when the visitor steps up to a screen.
   Uses three.js (vendor/three.min.js, MIT licence), loaded before this file. */
(function () {
'use strict';
const THREE = window.THREE;
if (!THREE) { window.CP_HALL3D_FAILED = 'three.js did not load'; window.dispatchEvent(new Event('cp-hall3d-failed')); return; }

const PLUS = 'M59.8 14h22L70.8 40.5h26.7l-11 19H59.9L44.6 86h-22l15.3-26.5H2.5l11-19h35.4z';
const HALL = { x0: -14, x1: 14, z0: -7.5, z1: 7.5, h: 5.2 };
const NAVY = 0x002856, TEAL = 0x00AEAC, CREAM = 0xF4F1EA;
const EYE = 1.62;

/* Where everything stands. Index 0 is the entrance, 1 to 4 the rooms, 5 the exit.
   yaw: 0 looks toward -z, PI toward +z, -PI/2 toward +x. */
const ST = [
  { spot: [-12.6, 0], yaw: -Math.PI / 2, guide: [-8.6, 2.3] },
  { screen: [-6.5, -5.4], flip: false, spot: [-6.5, -2.3], yaw: 0, guide: [-4.3, -4.2] },
  { screen: [-0.5, 5.4], flip: true, spot: [-0.5, 2.3], yaw: Math.PI, guide: [-2.7, 4.2] },
  { screen: [5.5, -5.4], flip: false, spot: [5.5, -2.3], yaw: 0, guide: [7.7, -4.2] },
  { screen: [10.2, 5.4], flip: true, spot: [10.2, 2.3], yaw: Math.PI, guide: [8.0, 4.2] },
  { desk: [12.7, -3.2], spot: [10.7, -3.2], yaw: -Math.PI / 2, guide: [13.3, -3.2] }
];

function supported() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
  catch (e) { return false; }
}

function create(o) {
  const mobile = Math.min(window.innerWidth, window.innerHeight) < 700;
  /* on an upright phone the view is narrow, so the visitor stands further back from each screen */
  if (window.innerWidth / window.innerHeight < 0.8) ST.forEach((s) => { if (s.screen) s.spot = [s.spot[0], s.screen[1] > 0 ? 0.9 : -0.9]; });
  const renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !mobile; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xF6F4EF);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 80);
  const clock = new THREE.Clock();
  const clickable = [], obstacles = [], redraw = [];
  const logo = new Image(); let logoOk = false;

  /* ---------- helpers ---------- */
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const paint = () => { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); g.direction = 'ltr'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.globalAlpha = 1; draw(g, w, h); tex.needsUpdate = true; };
    paint(); return { tex, paint };
  }
  function mat(color, extra) { return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.9, metalness: 0 }, extra || {})); }
  function flat(color, extra) { return new THREE.MeshBasicMaterial(Object.assign({ color }, extra || {})); }
  function box(w, h, d, m, x, y, z, parent) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; (parent || scene).add(b); return b; }
  function plane(w, h, m, x, y, z, ry, parent) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(x, y, z); p.rotation.y = ry || 0; (parent || scene).add(p); return p; }
  const rtl = () => o.lang() === 'ar';
  function font(g, px, weight, mono) {
    g.font = (weight || 600) + ' ' + px + 'px ' + (mono && !rtl() ? '"IBM Plex Mono", monospace' : (rtl() ? '"IBM Plex Sans Arabic", ' : '') + '"IBM Plex Sans", system-ui, sans-serif');
  }
  function wrap(g, text, x, y, maxW, lh, maxLines) {
    const words = String(text).split(' '); let line = '', n = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + ' ' + words[i] : words[i];
      if (g.measureText(test).width > maxW && line) { g.fillText(line, x, y + n * lh); n++; line = words[i]; if (maxLines && n >= maxLines) return n; }
      else line = test;
    }
    if (line) { g.fillText(line, x, y + n * lh); n++; } return n;
  }
  function drawPlus(g, x, y, size, fill, stroke, lw) {
    g.save(); g.translate(x, y); g.scale(size / 100, size / 100); const p = new Path2D(PLUS);
    if (fill) { g.fillStyle = fill; g.fill(p); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 6; g.lineJoin = 'round'; g.stroke(p); } g.restore();
  }
  function drawLogo(g, x, y, h) { if (!logoOk) return 0; const w = h * logo.naturalWidth / logo.naturalHeight; g.drawImage(logo, x, y, w, h); return w; }
  function textDir(g, x0, xr, w) { g.direction = rtl() ? 'rtl' : 'ltr'; g.textAlign = 'start'; return rtl() ? w - xr : x0; }

  /* ---------- light ---------- */
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe6dfd0, 1.9)); scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.7); sun.position.set(-6, 12, 9); sun.castShadow = !mobile;
  sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -18; sc.right = 18; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 40; sun.shadow.bias = -0.0006; sun.shadow.radius = 4;
  scene.add(sun);

  /* ---------- the room ---------- */
  const W = HALL.x1 - HALL.x0, D = HALL.z1 - HALL.z0;
  const floorTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#E9E2D3'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.10)' : 'rgba(120,96,60,.05)'; g.fillRect(0, i * 128, w, 128); }
    g.strokeStyle = 'rgba(0,40,86,.07)'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * 128); g.lineTo(w, i * 128); g.stroke(); }
    g.beginPath(); g.moveTo(170, 0); g.lineTo(170, 128); g.moveTo(400, 128); g.lineTo(400, 256); g.moveTo(90, 256); g.lineTo(90, 384); g.moveTo(310, 384); g.lineTo(310, 512); g.stroke();
  }).tex; floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(W / 5, D / 5);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(0xffffff, { map: floorTex, roughness: 0.7 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), flat(0xFAF8F3)); ceil.rotation.x = Math.PI / 2; ceil.position.y = HALL.h; scene.add(ceil);
  const wallM = mat(CREAM);
  function wall(w, x, z, ry) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, HALL.h), wallM); m.position.set(x, HALL.h / 2, z); m.rotation.y = ry; m.receiveShadow = true; scene.add(m); return m; }
  wall(W, 0, HALL.z0, 0); wall(W, 0, HALL.z1, Math.PI); wall(D, HALL.x1, 0, -Math.PI / 2); wall(D, HALL.x0, 0, Math.PI / 2);
  const navyM = mat(NAVY, { roughness: 0.6 }), whiteM = mat(0xFFFFFF, { roughness: 0.6 }), darkM = mat(0x1B2330, { roughness: 0.5 });
  box(W, 0.16, 0.06, navyM, 0, 0.08, HALL.z0 + 0.03); box(W, 0.16, 0.06, navyM, 0, 0.08, HALL.z1 - 0.03);
  box(0.06, 0.16, D, navyM, HALL.x0 + 0.03, 0.08, 0); box(0.06, 0.16, D, navyM, HALL.x1 - 0.03, 0.08, 0);

  /* a carpet runner down the middle, as at an opening */
  const runner = canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#0B3A6B'; g.fillRect(0, 0, w, h); g.fillStyle = '#00AEAC'; g.fillRect(0, 0, 4, h); g.fillRect(w - 4, 0, 4, h); }).tex;
  const run = new THREE.Mesh(new THREE.PlaneGeometry(25.4, 1.9), mat(0xffffff, { map: runner, roughness: 1 })); run.rotation.x = -Math.PI / 2; run.rotation.z = 0; run.position.set(-0.3, 0.006, 0); run.receiveShadow = true; scene.add(run);
  runner.rotation = Math.PI / 2; runner.center.set(0.5, 0.5);

  /* lighting rig on the ceiling: two rails with spotlights, like a gallery */
  [-2.6, 2.6].forEach((z) => {
    box(W - 2, 0.07, 0.09, darkM, 0, HALL.h - 0.32, z).castShadow = false;
    for (let x = -12; x <= 12; x += 3) {
      box(0.03, 0.3, 0.03, darkM, x, HALL.h - 0.17, z).castShadow = false;
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.26, 12), darkM); can.position.set(x + 0.9, HALL.h - 0.46, z); can.rotation.x = z < 0 ? -0.9 : 0.9; scene.add(can);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 12), flat(0xFFF6DC)); lens.position.set(x + 0.9, HALL.h - 0.56, z + (z < 0 ? -0.105 : 0.105)); lens.rotation.x = z < 0 ? Math.PI / 2 + 0.67 : Math.PI / 2 - 0.67; lens.material.side = THREE.DoubleSide; scene.add(lens);
    }
  });

  /* cross-stitch frieze round the walls */
  const frTex = canvasTex(64, 36, (g) => {
    g.fillStyle = '#F4F1EA'; g.fillRect(0, 0, 64, 36);
    for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) {
      const d = Math.abs(x - 8) + Math.abs(y - 4);
      const col = d === 4 ? '#002856' : d === 2 ? '#C8363D' : d === 0 ? '#00AEAC' : ((x === 0 && y >= 3 && y <= 5) || ((x === 1 || x === 15) && y === 4)) ? '#002856' : null;
      if (col) { g.fillStyle = col; g.fillRect(x * 4, y * 4, 4, 4); }
    }
  }).tex; frTex.wrapS = THREE.RepeatWrapping; frTex.magFilter = THREE.NearestFilter;
  function frieze(len, x, z, ry) { const t = frTex.clone(); t.needsUpdate = true; t.repeat.set(len / 0.62, 1); plane(len, 0.35, flat(0xffffff, { map: t }), x, 4.45, z, ry); }
  frieze(W, 0, HALL.z0 + 0.01, 0); frieze(W, 0, HALL.z1 - 0.01, Math.PI); frieze(D, HALL.x1 - 0.01, 0, -Math.PI / 2); frieze(D, HALL.x0 + 0.01, 0, Math.PI / 2);

  /* windows: morning to night down the hall */
  const WIN = [[-6.5, HALL.z1, Math.PI, 0], [-11.5, HALL.z0, 0, 2], [11.0, HALL.z0, 0, 4]];
  WIN.forEach((w) => {
    const svg = (o.windows[w[3]] || '').replace('<svg class="win"', '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="572"');
    const img = new Image(); const tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace;
    img.onload = () => { tex.needsUpdate = true; }; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    plane(2.5, 3.575, flat(0xffffff, { map: tex, transparent: true, alphaTest: 0.05 }), w[0], 2.35, w[1] + (w[2] === 0 ? 0.02 : -0.02), w[2]);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.4), flat(w[3] >= 3 ? 0xFFD9A8 : 0xFFF6DA, { transparent: true, opacity: 0.2, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.set(w[0], 0.011, w[1] + (w[2] === 0 ? 2.3 : -2.3)); scene.add(glow);
  });

  /* the far wall: the exhibition title */
  const banner = canvasTex(2048, 720, (g, w, h) => {
    drawPlus(g, w - 760, 10, 700, '#00AEAC');
    g.fillStyle = '#00807E'; g.font = '600 50px "IBM Plex Mono", monospace'; g.textBaseline = 'top';
    g.fillText(rtl() ? o.banner().eyebrow : String(o.banner().eyebrow).toUpperCase(), 60, 90);
    g.fillStyle = '#002856'; g.font = '700 190px "IBM Plex Sans", system-ui, sans-serif'; g.fillText('Communicating', 50, 170);
    g.fillStyle = '#00AEAC'; g.fillText('Palestine', 50, 370);
    const tg = o.labels().tagline, lw = drawLogo(g, 60, 590, 96);
    g.fillStyle = '#5A6577'; g.textBaseline = 'middle'; g.direction = rtl() ? 'rtl' : 'ltr'; g.textAlign = 'left'; font(g, 44, 500); g.fillText(tg, 60 + lw + 36, 640, 1150);
  }); redraw.push(banner.paint);
  plane(10.2, 3.6, flat(0xffffff, { map: banner.tex, transparent: true }), HALL.x1 - 0.03, 2.55, 1.4, -Math.PI / 2);
  /* the doors behind the visitor */
  box(0.08, 3.3, 3.2, navyM, HALL.x0 + 0.05, 1.65, 0).castShadow = false; box(0.1, 3.1, 0.05, mat(CREAM), HALL.x0 + 0.1, 1.6, 0).castShadow = false;

  /* pennants hanging from the ceiling along the aisle, high enough to leave the far wall clear */
  [[-5.5, 0], [1.5, 1], [8.2, 0]].forEach((b) => {
    const t = canvasTex(256, 400, (g, w, h) => { g.fillStyle = b[1] ? '#002856' : '#00AEAC'; g.fillRect(0, 0, w, h); drawPlus(g, 38, 60, 180, b[1] ? '#00AEAC' : '#FFFFFF'); g.fillStyle = '#FFFFFF'; g.font = '700 28px "IBM Plex Sans", sans-serif'; g.textAlign = 'center'; g.fillText('Communicating', w / 2, 310); g.fillText('Palestine', w / 2, 346); });
    const m = flat(0xffffff, { map: t.tex }); plane(0.85, 1.33, m, b[0] - 0.006, HALL.h - 0.78, 0, -Math.PI / 2); plane(0.85, 1.33, m, b[0] + 0.006, HALL.h - 0.78, 0, Math.PI / 2);
    box(0.03, 0.03, 0.95, darkM, b[0], HALL.h - 0.1, 0).castShadow = false;
  });

  /* ---------- people ---------- */
  const SKIN = [0xF0C8A4, 0xE2B088, 0xCB946A, 0xB07A52, 0x8E5E3E], HAIRC = [0x1E1A17, 0x33241A, 0x4E3524, 0x2A2A2E, 0x8C8C8C];
  function person(c) {
    const g = new THREE.Group(), p = { g, t: Math.random() * 10, c };
    const M = (col, r) => mat(col, { roughness: r == null ? 0.85 : r });
    const skin = M(c.skin), top = M(c.top), bot = M(c.bottom), shoe = M(0x2B2B33, 0.6), hairM = M(c.hair);
    const add = (geo, m, x, y, z, parent) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.castShadow = true; (parent || g).add(mesh); return mesh; };
    const HIP = 0.9;
    const leg = (x) => { const piv = new THREE.Group(); piv.position.set(x, HIP, 0); if (!c.dress) add(new THREE.CylinderGeometry(0.084, 0.06, 0.8, 10), bot, 0, -0.41, 0, piv); add(new THREE.BoxGeometry(0.1, 0.075, 0.25), shoe, 0, -0.862, 0.045, piv); g.add(piv); return piv; };
    p.legL = leg(-0.095); p.legR = leg(0.095);
    if (c.dress) add(new THREE.CylinderGeometry(0.17, 0.29, 0.8, 18), bot, 0, HIP - 0.39, 0).scale.z = 0.8;
    const torso = add(new THREE.CylinderGeometry(0.2, 0.172, 0.54, 24), top, 0, HIP + 0.23, 0); torso.scale.z = 0.62; p.torso = torso;
    add(new THREE.SphereGeometry(0.2, 18, 10), top, 0, HIP + 0.5, 0).scale.set(1, 0.42, 0.62);
    add(new THREE.SphereGeometry(0.16, 16, 8), bot, 0, HIP - 0.02, 0).scale.set(1, 0.5, 0.58);
    add(new THREE.CylinderGeometry(0.046, 0.054, 0.1, 10), skin, 0, HIP + 0.6, 0);
    const hy = HIP + 0.765;
    add(new THREE.SphereGeometry(0.112, 20, 16), skin, 0, hy, 0.005).scale.set(1, 1.2, 1.06);
    const eye = M(0x1E1A17, 0.4); add(new THREE.SphereGeometry(0.0115, 6, 6), eye, -0.04, hy + 0.012, 0.112); add(new THREE.SphereGeometry(0.0115, 6, 6), eye, 0.04, hy + 0.012, 0.112);
    if (c.style !== 'bald') {
      const cap = add(new THREE.SphereGeometry(0.1195, 18, 12, 0, Math.PI * 2, 0, 1.78), hairM, 0, hy + 0.004, -0.012); cap.scale.set(1.02, 1.2, 1.08); cap.rotation.x = -0.34;
      if (c.style === 'long') add(new THREE.SphereGeometry(0.115, 16, 12), hairM, 0, hy - 0.1, -0.068).scale.set(1.0, 1.75, 0.62);
      if (c.style === 'bun') add(new THREE.SphereGeometry(0.056, 12, 10), hairM, 0, hy + 0.115, -0.095);
    }
    if (c.neck) { const sc = add(new THREE.TorusGeometry(0.085, 0.034, 8, 18), M(c.neck), 0, HIP + 0.585, 0.004); sc.rotation.x = Math.PI / 2; sc.scale.set(1, 0.75, 1); }
    const arm = (x) => {
      const piv = new THREE.Group(); piv.position.set(x, HIP + 0.47, 0); piv.rotation.z = x > 0 ? 0.07 : -0.07;
      add(new THREE.CylinderGeometry(0.056, 0.048, 0.3, 10), top, 0, -0.15, 0, piv);
      add(new THREE.CylinderGeometry(0.046, 0.04, 0.28, 10), c.sleeve === 'short' ? skin : top, 0, -0.43, 0, piv);
      add(new THREE.SphereGeometry(0.047, 10, 8), skin, 0, -0.6, 0, piv); g.add(piv); piv.userData.rest = piv.rotation.z; return piv;
    };
    p.armL = arm(-0.228); p.armR = arm(0.228);
    if (c.guide) {      /* the Y+ team: lanyard and badge */
      const strap = M(0xFFFFFF, 0.7);
      const s1 = add(new THREE.BoxGeometry(0.014, 0.3, 0.006), strap, -0.045, HIP + 0.4, 0.118); s1.rotation.z = -0.17; const s2 = add(new THREE.BoxGeometry(0.014, 0.3, 0.006), strap, 0.045, HIP + 0.4, 0.118); s2.rotation.z = 0.17;
      add(new THREE.BoxGeometry(0.075, 0.1, 0.01), strap, 0, HIP + 0.21, 0.116); add(new THREE.BoxGeometry(0.05, 0.03, 0.012), M(TEAL), 0, HIP + 0.225, 0.117);
    }
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), flat(0x002856, { transparent: true, opacity: 0.12, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; g.add(sh);
    g.scale.setScalar(c.h || 0.97); scene.add(g); return p;
  }
  function walkPose(p, speed, dt) {
    p.t += dt * (speed > 0.05 ? 6.2 : 1.3);
    const a = speed > 0.05 ? Math.sin(p.t) * (p.c.dress ? 0.3 : 0.5) : 0;
    p.legL.rotation.x = a; p.legR.rotation.x = -a;
    if (!p.wave && !p.talk) { p.armL.rotation.x = -a * 0.75; p.armR.rotation.x = a * 0.75; p.armR.rotation.z = p.armR.userData.rest; }
    if (speed <= 0.05) { p.torso.scale.y = 1 + Math.sin(p.t) * 0.01; p.g.rotation.z = Math.sin(p.t * 0.5) * 0.012; } else p.g.rotation.z = 0;
  }

  /* ---------- what a screen plays while nobody is using it: a few seconds of its own piece ----------
     Every word and number comes from the piece (tastes.js). x, y, w, h is the panel; T is seconds. */
  const SCREENS = [];
  function rr(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
  const num = (v) => Math.round(v).toLocaleString('en-US'), two = (v) => (v < 10 ? '0' : '') + v, hhmm = (m) => two(Math.floor(m / 60)) + ':' + two(Math.round(m % 60));
  const ease = (k) => k * k * (3 - 2 * k);
  const LOOP = {
    /* one statement from the quiz; the two answers take turns lighting up, and neither is given away */
    foh(g, d, x, y, w, h, T, room, R) {
      const k = Math.floor(T / 7) % d.rounds.length, ph = T % 7, sx = R ? x + w - 54 : x + 54;
      g.fillStyle = '#FFFFFF'; rr(g, x + 26, y + 26, w - 52, h - 162, 18); g.fill();
      g.fillStyle = room.accent; g.font = '700 120px Georgia, serif'; g.fillText(R ? '”' : '“', sx, y + 30);
      g.fillStyle = '#002856'; font(g, 30, 600); g.globalAlpha = Math.min(1, ph / 0.5); wrap(g, d.rounds[k].statement, sx, y + 124, w - 108, 41, 5); g.globalAlpha = 1;
      const bw = (w - 52 - 18) / 2, by = y + h - 112, lit = Math.floor(ph / 0.9) % 2;
      [d.fact, d.hasbara].forEach((label, j) => {
        const bx = R ? x + w - 26 - bw - j * (bw + 18) : x + 26 + j * (bw + 18);
        g.fillStyle = j === lit ? '#002856' : '#FFFFFF'; rr(g, bx, by, bw, 84, 42); g.fill(); g.strokeStyle = '#002856'; g.lineWidth = 3; g.stroke();
        g.fillStyle = j === lit ? '#FFFFFF' : '#002856'; font(g, 34, 700); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label + '?', bx + bw / 2, by + 44, bw - 30); g.textAlign = 'start'; g.textBaseline = 'top';
      });
    },
    /* a post goes up, then its reach falls, with the piece's own figures */
    so(g, d, x, y, w, h, T, room, R) {
      const k = Math.floor(T / 9) % d.posts.length, p = d.posts[k], ph = T % 9, e = ph < 2.4 ? 0 : ease(Math.min(1, (ph - 2.4) / 4.2)), reach = p.start + (p.target - p.start) * e, sx = R ? x + w - 54 : x + 54;
      g.fillStyle = '#FFFFFF'; rr(g, x + 26, y + 26, w - 52, 250, 18); g.fill();
      g.fillStyle = room.accent; g.beginPath(); g.arc(R ? x + w - 78 : x + 78, y + 76, 24, 0, 7); g.fill();
      g.fillStyle = '#00807E'; font(g, 24, 700); g.textBaseline = 'middle'; g.fillText(d.live, R ? x + w - 116 : x + 116, y + 78, w - 180); g.textBaseline = 'top';
      g.fillStyle = '#002856'; font(g, 27, 600); wrap(g, p.text, sx, y + 122, w - 108, 37, 4);
      g.fillStyle = '#5A6577'; font(g, 24, 600); g.fillText(d.simReach, sx, y + 304, w - 250);
      g.fillStyle = '#002856'; g.font = '700 84px "IBM Plex Sans", system-ui, sans-serif'; g.direction = 'ltr'; g.textAlign = R ? 'right' : 'left'; g.fillText(num(reach), sx, y + 338); g.direction = R ? 'rtl' : 'ltr'; g.textAlign = 'start';
      if (e > 0.12) { font(g, 24, 700); const cw = g.measureText(d.reduced).width + 36, cx = R ? x + 30 : x + w - 30 - cw; g.fillStyle = room.accent; rr(g, cx, y + 300, cw, 42, 21); g.fill(); g.fillStyle = '#FFFFFF'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(d.reduced, cx + cw / 2, y + 322); g.textAlign = 'start'; g.textBaseline = 'top'; }
      const bw = w - 60, f = reach / p.start; g.fillStyle = '#FFFFFF'; rr(g, x + 30, y + h - 62, bw, 22, 11); g.fill(); g.fillStyle = room.accent; rr(g, R ? x + 30 + bw * (1 - f) : x + 30, y + h - 62, bw * f, 22, 11); g.fill();
    },
    /* the drive from the piece: the car leaves, meets the flying checkpoint at km 14, and the clock keeps running */
    road(g, d, x, y, w, h, T, room, R) {
      const ph = T % 11, stop = d.eventKm / d.km, drive = Math.min(1, ph / 3.2), wait = Math.max(0, Math.min(1, (ph - 3.2) / 5.5)), sx = R ? x + w - 34 : x + 34;
      const mins = d.depart + d.baseMin * stop * ease(drive) + (d.choices[0].min || 45) * wait;
      g.fillStyle = '#002856'; font(g, 32, 700); g.fillText(d.route, sx, y + 32, w - 236);
      g.fillStyle = '#5A6577'; font(g, 23, 500); g.fillText(d.purpose, sx, y + 78, w - 236);
      g.fillStyle = wait > 0 ? '#C8363D' : '#002856'; g.font = '600 50px "IBM Plex Mono", monospace'; g.direction = 'ltr'; g.textAlign = R ? 'left' : 'right'; g.fillText(hhmm(mins), R ? x + 30 : x + w - 30, y + 34); g.direction = R ? 'rtl' : 'ltr'; g.textAlign = 'start';
      const x0 = x + 50, x1 = x + w - 50, ry = y + 232, at = (f) => R ? x1 - (x1 - x0) * f : x0 + (x1 - x0) * f;
      g.strokeStyle = '#8D958A'; g.lineWidth = 34; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, ry); g.lineTo(x1, ry); g.stroke();
      g.strokeStyle = '#FFFFFF'; g.lineWidth = 3; g.setLineDash([16, 14]); g.lineCap = 'butt'; g.beginPath(); g.moveTo(x0, ry); g.lineTo(x1, ry); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#002856'; [0, 1].forEach((f) => { g.beginPath(); g.arc(at(f), ry, 13, 0, 7); g.fill(); });
      const cx = at(stop + 0.045); if (drive > 0.75) { g.globalAlpha = Math.min(1, (drive - 0.75) * 4); g.fillStyle = '#C8363D'; g.fillRect(cx - 5, ry - 52, 10, 104); g.fillStyle = '#FFFFFF'; g.fillRect(cx - 5, ry - 30, 10, 18); g.fillRect(cx - 5, ry + 12, 10, 18); g.globalAlpha = 1; }
      const car = (f, col) => { const c = at(f); g.fillStyle = col; rr(g, c - 21, ry - 12, 42, 24, 7); g.fill(); g.fillStyle = '#DFF3F2'; g.fillRect(c - 9, ry - 8, 18, 16); };
      if (drive > 0.75) { car(stop - 0.045, '#B8B2A4'); } car((stop - 0.14) * ease(drive), '#002856');
      g.fillStyle = '#5A6577'; font(g, 21, 600, true); g.textAlign = 'center'; g.fillText('km ' + d.eventKm, cx, ry + 62); g.fillText(d.km + ' km', at(0.92), ry + 34); g.textAlign = 'start';
      /* before the checkpoint: the plan. After it: what the driver finds. */
      if (wait > 0) { g.globalAlpha = Math.min(1, wait * 5); g.fillStyle = '#FFFFFF'; rr(g, x + 26, y + 330, w - 52, 122, 16); g.fill(); g.fillStyle = '#C8363D'; g.fillRect(R ? x + w - 34 : x + 26, y + 346, 8, 90); g.fillStyle = '#002856'; font(g, 26, 600); wrap(g, d.eventH, R ? x + w - 52 : x + 52, y + 350, w - 104, 36, 2); g.globalAlpha = 1; }
      else { g.fillStyle = '#5A6577'; font(g, 23, 500); wrap(g, d.plan, sx, y + 334, w - 68, 33, 4); }
      g.fillStyle = '#5A6577'; font(g, 19, 500); g.fillText(d.label, sx, y + h - 40, w - 68);
    },
    /* two IDs, two homes about 15 km apart, and what stands between them */
    ids(g, d, x, y, w, h, T, room, R) {
      const ph = T % 9, who = Math.floor(T / 9) % 2, col = ['#1E4FB8', '#3E8E57'], cw = (w - 52 - 18) / 2;
      [d.blue, d.green].forEach((c, j) => {
        const cx = R ? x + w - 26 - cw - j * (cw + 18) : x + 26 + j * (cw + 18), cy = y + 28;
        g.fillStyle = col[j]; rr(g, cx, cy, cw, 150, 16); g.fill(); if (j === who) { g.strokeStyle = '#002856'; g.lineWidth = 6; g.stroke(); }
        g.fillStyle = 'rgba(255,255,255,.9)'; rr(g, R ? cx + cw - 70 : cx + 18, cy + 18, 52, 64, 6); g.fill(); g.fillStyle = 'rgba(255,255,255,.55)'; [0, 1, 2].forEach((l) => g.fillRect(R ? cx + 18 : cx + 84, cy + 24 + l * 20, cw - 104 - l * 22, 9));
        g.fillStyle = '#FFFFFF'; font(g, 24, 700); g.fillText(c.chip, R ? cx + cw - 18 : cx + 18, cy + 104, cw - 34);
      });
      const x0 = x + 96, x1 = x + w - 96, ry = y + 318, at = (f) => R ? x1 - (x1 - x0) * f : x0 + (x1 - x0) * f, mid = at(0.5);
      g.fillStyle = '#002856'; font(g, 28, 700); g.textAlign = 'center'; g.fillText(d.km, mid, y + 208, w - 80);
      g.strokeStyle = '#B9B2A2'; g.lineWidth = 6; g.setLineDash([4, 12]); g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, ry); g.lineTo(x1, ry); g.stroke(); g.setLineDash([]);
      const home = (f, label) => { const c = at(f); g.fillStyle = '#002856'; g.fillRect(c - 22, ry - 18, 44, 36); g.beginPath(); g.moveTo(c - 30, ry - 18); g.lineTo(c, ry - 46); g.lineTo(c + 30, ry - 18); g.closePath(); g.fill(); g.fillStyle = '#FFFFFF'; g.fillRect(c - 7, ry - 2, 14, 20); g.fillStyle = '#5A6577'; font(g, 21, 600); g.fillText(label, c, ry + 34, 170); };
      home(0, d.you); home(1, d.nour);
      g.fillStyle = '#5A6577'; g.fillRect(mid - 8, ry - 62, 16, 124); g.fillStyle = '#C8363D'; g.fillRect(mid - 8, ry - 62, 16, 14); font(g, 21, 700); g.fillStyle = '#002856'; g.fillText(d.checkpoint, mid, ry + 76, 220);
      /* the traveller sets out, is held at the barrier, and goes back */
      const out = ease(Math.min(1, ph / 3)), back = ease(Math.max(0, Math.min(1, (ph - 6) / 2.6))), f = 0.08 + (0.44 - 0.08) * (out - back);
      g.fillStyle = col[who]; g.beginPath(); g.arc(at(f), ry - 2, 15, 0, 7); g.fill(); g.strokeStyle = '#FFFFFF'; g.lineWidth = 4; g.stroke();
      g.textAlign = 'start'; g.fillStyle = '#5A6577'; font(g, 21, 500); wrap(g, d.done, R ? x + w - 34 : x + 34, y + h - 76, w - 68, 30, 2);
    }
  };

  /* ---------- the four screens ---------- */
  const guides = [];
  const GUIDE = [
    { skin: SKIN[2], hair: HAIRC[0], style: 'short' }, { skin: SKIN[1], hair: HAIRC[0], style: 'long' }, { skin: SKIN[3], hair: HAIRC[1], style: 'short' },
    { skin: SKIN[1], hair: HAIRC[2], style: 'long' }, { skin: SKIN[2], hair: HAIRC[0], style: 'bun' }, { skin: SKIN[2], hair: HAIRC[3], style: 'short' }
  ];
  function faceTo(from, to) { return Math.atan2(to[0] - from[0], to[1] - from[1]); }   /* people are modelled facing +z */
  function guideAt(i, xz, face) {
    const p = person(Object.assign({ top: TEAL, bottom: 0x0B2A52, sleeve: 'short', guide: true, h: 0.95 + (i % 3) * 0.025 }, GUIDE[i])); p.g.position.set(xz[0], 0, xz[1]); p.g.rotation.y = face; p.home = face; p.wave = 0;
    p.g.traverse((m) => { if (m.isMesh) { m.userData.station = i; clickable.push(m); } });
    obstacles.push({ x: xz[0], z: xz[1], r: 0.55 }); guides[i] = p; return p;
  }
  /* a roll-up banner, the kind that stands beside every stand at a fair */
  function rollup(x, z, ry, draw) {
    const t = canvasTex(512, 1200, draw); redraw.push(t.paint); const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
    plane(0.85, 2.0, flat(0xffffff, { map: t.tex }), 0, 1.08, 0.012, 0, g); box(0.85, 2.0, 0.012, whiteM, 0, 1.08, 0, g);
    box(0.95, 0.07, 0.2, mat(0x9AA3AF, { metalness: 0.5, roughness: 0.4 }), 0, 0.035, 0, g); box(0.02, 2.05, 0.02, mat(0x9AA3AF), 0, 1.05, -0.03, g);
    obstacles.push({ x, z, r: 0.5 }); return g;
  }

  ST.forEach((s, i) => {
    if (s.screen) {
      const room = o.rooms[i - 1], acc = new THREE.Color(room.accent), dir = s.flip ? -1 : 1;
      const k = new THREE.Group(); k.position.set(s.screen[0], 0, s.screen[1]); if (s.flip) k.rotation.y = Math.PI; scene.add(k);
      const fr = box(3.3, 2.12, 0.1, darkM, 0, 1.95, 0, k); fr.userData.station = i; fr.userData.open = 1; clickable.push(fr);
      box(0.12, 0.9, 0.12, darkM, -1.0, 0.45, -0.02, k); box(0.12, 0.9, 0.12, darkM, 1.0, 0.45, -0.02, k); box(2.5, 0.06, 0.7, darkM, 0, 0.03, 0, k);
      box(3.3, 0.34, 0.1, mat(acc), 0, 3.2, 0, k);
      const head = canvasTex(1024, 110, (g, w, h) => { const t = o.text(i); g.fillStyle = room.accent; g.fillRect(0, 0, w, h); g.fillStyle = '#FFFFFF'; font(g, 58, 700); g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = rtl() ? 'rtl' : 'ltr'; g.fillText(t.num + '  ·  ' + t.title, w / 2, h / 2 + 4, w - 60); }); redraw.push(head.paint);
      plane(3.26, 0.33, flat(0xffffff, { map: head.tex }), 0, 3.2, 0.052, 0, k);
      const scr = canvasTex(1024, 648, (g, w, h) => {
        const t = o.text(i), R = rtl(), d = o.taste ? o.taste(i) : null, now = o.calm ? 1.2 : performance.now() / 1000 + i * 1.7;
        const X = (x, bw) => R ? w - x - (bw || 0) : x;             /* mirrors a left-hand x for right-to-left */
        g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h); g.fillStyle = room.soft; g.fillRect(0, 0, w, 84);
        g.direction = R ? 'rtl' : 'ltr'; g.textAlign = 'start'; g.textBaseline = 'middle';
        g.fillStyle = room.accent; g.beginPath(); g.arc(X(64), 42, 13, 0, 7); g.fill();
        g.fillStyle = '#002856'; font(g, 28, 600, true); g.fillText(t.meta, X(94), 44, w - 220);
        const px = X(w - 100, 62); if (t.state === 'done') drawPlus(g, px, 11, 62, '#00AEAC'); else if (t.state === 'tried') drawPlus(g, px, 11, 62, room.accent + '33', room.accent, 9); else drawPlus(g, px, 11, 62, null, '#B9B2A2', 8);
        /* the words: what the piece is, in one sentence, and the way in */
        g.textBaseline = 'top'; g.fillStyle = '#002856'; font(g, 58, 700); const n = wrap(g, t.title, X(52), 122, 380, 66, 3);
        g.fillStyle = '#5A6577'; font(g, 25, 500); wrap(g, o.roll(i).text, X(52), 140 + n * 66, 372, 35, 6);
        const bw = 372, bx = X(52, bw), by = h - 122;
        g.fillStyle = t.state === 'none' ? '#00AEAC' : '#F0EEE8'; rr(g, bx, by, bw, 84, 20); g.fill();
        g.fillStyle = '#002856'; font(g, 36, 700); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.cta, bx + bw / 2, by + 44, bw - 30);
        /* the picture: a few seconds of the piece itself, on a loop */
        const pw = 506, ph = 508, pxl = X(478, pw), py = 108; g.fillStyle = room.soft; rr(g, pxl, py, pw, ph, 22); g.fill();
        g.textAlign = 'start'; g.textBaseline = 'top'; g.direction = R ? 'rtl' : 'ltr';
        if (d && LOOP[room.taste]) { g.save(); rr(g, pxl, py, pw, ph, 22); g.clip(); LOOP[room.taste](g, d, pxl, py, pw, ph, now, room, R); g.restore(); }
      }); redraw.push(scr.paint); SCREENS.push({ paint: scr.paint, at: s.screen });
      const sm = plane(3.12, 1.95, flat(0xffffff, { map: scr.tex }), 0, 1.95, 0.052, 0, k); sm.userData.station = i; sm.userData.open = 1; clickable.push(sm);
      /* the mat to stand on and the light on it */
      const rug = new THREE.Mesh(new THREE.CircleGeometry(1.45, 40), flat(acc, { transparent: true, opacity: 0.22, depthWrite: false })); rug.rotation.x = -Math.PI / 2; rug.position.set(s.spot[0], 0.013, s.spot[1]); rug.userData.station = i; scene.add(rug); clickable.push(rug);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.53, 48), flat(acc, { transparent: true, opacity: 0.7, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(s.spot[0], 0.014, s.spot[1]); scene.add(ring); s.ring = ring;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4.3, 32, 1, true), flat(acc, { transparent: true, opacity: 0.06, side: THREE.FrontSide, depthWrite: false })); cone.position.set(s.spot[0], 2.3, s.spot[1]); scene.add(cone); s.cone = cone;
      for (let dx = -1.15; dx <= 1.16; dx += 1.15) obstacles.push({ x: s.screen[0] + dx, z: s.screen[1], r: 0.8 });
      guideAt(i, s.guide, faceTo(s.guide, s.spot));
      /* roll-up banner on the side away from the guide */
      const side = s.guide[0] > s.screen[0] ? -1 : 1, rx = s.screen[0] + side * 2.45, rz = s.screen[1] + dir * 0.55;
      rollup(rx, rz, faceTo([rx, rz], s.spot), (g, w, h) => {
        const t = o.roll(i), x0 = textDir(g, 44, 44, w);
        g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h); g.fillStyle = room.accent; g.fillRect(0, 0, w, 250); g.fillStyle = room.soft; g.fillRect(0, 250, w, 16);
        g.textBaseline = 'top'; g.fillStyle = '#FFFFFF'; font(g, 34, 600, true); g.fillText(rtl() ? t.num : String(t.num).toUpperCase(), x0, 54);
        font(g, 60, 700); wrap(g, t.title, x0, 104, w - 88, 68, 2);
        g.fillStyle = '#002856'; font(g, 44, 600); const n = wrap(g, t.text, x0, 330, w - 88, 60, 9);
        g.fillStyle = '#5A6577'; font(g, 30, 500); wrap(g, t.meta, x0, 360 + n * 60, w - 88, 40, 2);
        drawPlus(g, w - 210, h - 330, 170, room.accent + '26'); drawLogo(g, 44, h - 150, 90);
      });
    } else if (s.desk) {
      box(0.9, 1.02, 2.6, navyM, s.desk[0], 0.51, s.desk[1]); box(1.0, 0.06, 2.8, whiteM, s.desk[0], 1.05, s.desk[1]);
      const t = canvasTex(512, 256, (g, w, h) => { g.fillStyle = '#002856'; g.fillRect(0, 0, w, h); drawPlus(g, 40, 48, 160, '#00AEAC'); g.fillStyle = '#FFFFFF'; font(g, 54, 700); g.textBaseline = 'middle'; g.direction = rtl() ? 'rtl' : 'ltr'; g.textAlign = 'center'; g.fillText(o.labels().exit, 350, 128, 270); }); redraw.push(t.paint);
      const pl = plane(2.2, 0.9, flat(0xffffff, { map: t.tex }), s.desk[0] - 0.46, 0.52, s.desk[1], -Math.PI / 2); pl.userData.station = i; pl.userData.open = 1; clickable.push(pl);
      const rug = new THREE.Mesh(new THREE.CircleGeometry(1.3, 40), flat(TEAL, { transparent: true, opacity: 0.18, depthWrite: false })); rug.rotation.x = -Math.PI / 2; rug.position.set(s.spot[0], 0.013, s.spot[1]); rug.userData.station = i; scene.add(rug); clickable.push(rug);
      obstacles.push({ x: s.desk[0], z: s.desk[1], r: 1.2 }, { x: s.desk[0], z: s.desk[1] - 0.9, r: 0.9 }, { x: s.desk[0], z: s.desk[1] + 0.9, r: 0.9 });
      guideAt(i, s.guide, faceTo(s.guide, s.spot));
    } else guideAt(i, s.guide, faceTo(s.guide, s.spot));
  });

  /* ---------- the welcome area: photo backdrop, registration desk, welcome banner ---------- */
  const back = canvasTex(1536, 1024, (g, w, h) => {
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) {
      const x = 40 + c * 256 + (r % 2 ? 128 : 0), y = 50 + r * 196;
      if ((r + c) % 2 === 0) drawLogo(g, x, y, 92) || drawPlus(g, x, y, 92, '#00AEAC');
      else { g.fillStyle = '#002856'; g.font = '700 26px "IBM Plex Sans", sans-serif'; g.textBaseline = 'top'; g.fillText('Communicating', x - 26, y + 22); g.fillStyle = '#00AEAC'; g.fillText('Palestine', x - 26, y + 52); }
    }
  }); redraw.push(back.paint);
  const bk = new THREE.Group(); bk.position.set(-10.2, 0, 5.9); bk.rotation.y = Math.PI - 0.5; scene.add(bk);
  plane(3.9, 2.6, flat(0xffffff, { map: back.tex }), 0, 1.42, 0.03, 0, bk); box(3.98, 2.68, 0.05, mat(0xC9CED6, { metalness: 0.4, roughness: 0.5 }), 0, 1.42, 0, bk);
  box(0.05, 0.12, 0.6, mat(0x9AA3AF), -1.9, 0.06, 0, bk); box(0.05, 0.12, 0.6, mat(0x9AA3AF), 1.9, 0.06, 0, bk);
  obstacles.push({ x: -11.6, z: 6.6, r: 1.0 }, { x: -10.2, z: 5.9, r: 1.0 }, { x: -8.8, z: 5.2, r: 1.0 });
  /* registration desk with lanyards */
  const rd = new THREE.Group(); rd.position.set(-8.9, 0, 3.5); rd.rotation.y = Math.PI - 0.5; scene.add(rd);
  box(1.9, 1.0, 0.6, whiteM, 0, 0.5, 0, rd); box(2.0, 0.05, 0.7, navyM, 0, 1.025, 0, rd);
  const rdT = canvasTex(512, 256, (g, w, h) => { g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h); const lw = drawLogo(g, 40, 70, 116); g.fillStyle = '#002856'; font(g, 50, 700); g.textBaseline = 'middle'; g.direction = rtl() ? 'rtl' : 'ltr'; g.textAlign = 'center'; g.fillText(o.labels().welcome, 40 + lw + (w - 80 - lw) / 2, 128, w - 120 - lw); }); redraw.push(rdT.paint);
  plane(1.86, 0.93, flat(0xffffff, { map: rdT.tex }), 0, 0.5, 0.305, 0, rd);
  [0x00AEAC, 0xE2A21A, 0xD1456F, 0x5E9A4A, 0x1E4FB8].forEach((c, j) => { box(0.16, 0.012, 0.24, mat(c), -0.7 + j * 0.24, 1.057, 0.05, rd).castShadow = false; });
  obstacles.push({ x: -8.9, z: 3.5, r: 1.0 }, { x: -9.6, z: 3.1, r: 0.6 }, { x: -8.2, z: 3.9, r: 0.6 });
  rollup(-10.9, -3.4, Math.PI / 2 + 0.5, (g, w, h) => {
    const L = o.labels(), x0 = textDir(g, 44, 44, w);
    g.fillStyle = '#002856'; g.fillRect(0, 0, w, h); drawPlus(g, w - 330, 40, 420, '#00AEAC');
    g.textBaseline = 'top'; g.fillStyle = '#7FE0DE'; font(g, 34, 600, true); g.fillText(rtl() ? L.eyebrow : String(L.eyebrow).toUpperCase(), x0, 500, w - 88);
    g.fillStyle = '#FFFFFF'; font(g, 96, 700); g.fillText(L.welcome, x0, 560, w - 88);
    font(g, 44, 600); g.fillStyle = '#C9D6EA'; wrap(g, L.tagline, x0, 700, w - 88, 60, 6);
    g.fillStyle = '#FFFFFF'; g.fillRect(0, h - 190, w, 190); drawLogo(g, 44, h - 150, 100);
  });

  /* ---------- the walls: Y+'s own Instagram posts, printed on an office printer and pasted up ----------
     A phone post has to become wall size, so the big ones are split over A3 sheets and
     printed in one ink as dots. One strip of each is still on the floor: the visitor pastes it. */
  const PAPER = '#FBFAF4', INK = '#0B2A52', SW = 0.297, SH = 0.42;
  const stories = (o.stories && o.stories()) || [], byId = {}; stories.forEach((s, j) => { if (s && s.id) byId[s.id] = j; });
  function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const pics = {};
  function pic(src, cb) {
    let p = pics[src]; if (!p) { p = pics[src] = { img: new Image(), ok: false, cbs: [] }; p.img.onload = () => { p.ok = true; p.cbs.forEach((f) => f()); p.cbs = []; }; p.img.src = src; }
    if (p.ok) cb(); else p.cbs.push(cb); return p.img;
  }
  /* a place on a wall. n and s are the long walls, w the door wall, e the far wall.
     u runs along the wall in hall coordinates; inside the group, +x is the viewer's right. */
  function onWall(side, u, y, depth) {
    const g = new THREE.Group(), d = 0.012 + (depth || 0) * 0.012;
    if (side === 'n') g.position.set(u, y, HALL.z0 + d);
    else if (side === 's') { g.position.set(u, y, HALL.z1 - d); g.rotation.y = Math.PI; }
    else if (side === 'w') { g.position.set(HALL.x0 + d, y, u); g.rotation.y = Math.PI / 2; }
    else { g.position.set(HALL.x1 - d, y, u); g.rotation.y = -Math.PI / 2; }
    scene.add(g); return g;
  }
  function standAt(side, u, back) {
    return side === 'n' ? { x: u, z: HALL.z0 + back, yaw: 0 } : side === 's' ? { x: u, z: HALL.z1 - back, yaw: Math.PI } : side === 'w' ? { x: HALL.x0 + back, z: u, yaw: Math.PI / 2 } : { x: HALL.x1 - back, z: u, yaw: -Math.PI / 2 };
  }
  function tape(g, x, y, rot, len) { const m = new THREE.Mesh(new THREE.PlaneGeometry(len || 0.15, 0.042), flat(0xE6D7A2, { transparent: true, opacity: 0.9 })); m.position.set(x, y, 0.005); m.rotation.z = rot; g.add(m); return m; }
  function under(g, w, h) { plane(w + 0.05, h + 0.05, flat(0x1B2330, { transparent: true, opacity: 0.1, depthWrite: false }), 0.014, -0.018, -0.005, 0, g); }

  /* a picture cut into sheets: every sheet keeps the printer's white margin, sits a little
     off its neighbours and comes out a little lighter or darker than the one beside it */
  function tiled(g, w, h, cols, rows, seed, src, skip, calm) {
    const r = rnd(seed), cw = w / cols, rh = h / rows, m = calm ? 0 : Math.max(2.5, cw * 0.034), q = calm ? 0.3 : 1;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const dx = (r() - 0.5) * cw * 0.034 * q, dy = (r() - 0.5) * cw * 0.034 * q, a = (r() - 0.5) * 0.014 * q, tone = r();
      if (skip && skip(x, y)) continue;
      g.save(); g.translate(x * cw + cw / 2 + dx, y * rh + rh / 2 + dy); g.rotate(a);
      g.fillStyle = tone > 0.55 ? PAPER : tone > 0.2 ? '#F7F4EA' : '#F2EFE4'; g.fillRect(-cw / 2 + 0.5, -rh / 2 + 0.5, cw - 1, rh - 1);
      g.strokeStyle = 'rgba(15,31,56,.16)'; g.lineWidth = 1; g.strokeRect(-cw / 2 + 0.5, -rh / 2 + 0.5, cw - 1, rh - 1);
      g.beginPath(); g.rect(-cw / 2 + m, -rh / 2 + m, cw - 2 * m, rh - 2 * m); g.clip();
      g.globalAlpha = calm ? 0.86 + tone * 0.14 : 0.74 + tone * 0.26; g.drawImage(src, x * cw, y * rh, cw, rh, -cw / 2, -rh / 2, cw, rh);
      g.restore();
    }
  }
  function cover(g, img, w, h, crop) {
    const c = crop || [0, 0, 1, 1], sx = c[0] * img.naturalWidth, sy = c[1] * img.naturalHeight; let sw = (c[2] - c[0]) * img.naturalWidth, sh = (c[3] - c[1]) * img.naturalHeight;
    const k = Math.max(w / sw, h / sh), cw = w / k, ch = h / k; g.drawImage(img, sx + (sw - cw) / 2, sy + (sh - ch) / 2, cw, ch, 0, 0, w, h);
  }
  /* the picture as one-ink dots, the way a photocopier screens a photograph */
  function halftone(img, w, h, crop, curve) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    const sw = Math.round(w / 4), sh = Math.round(h / 4), s = document.createElement('canvas'); s.width = sw; s.height = sh; const sg = s.getContext('2d'); cover(sg, img, sw, sh, crop);
    let d; try { d = sg.getImageData(0, 0, sw, sh).data; } catch (e) { g.drawImage(s, 0, 0, w, h); return c; }
    const a = w / 86; let n = 0; g.fillStyle = INK; g.beginPath();
    for (let row = 0, y = 0; y < h + a; row++, y += a / 2) for (let x = (row % 2) * a / 2; x < w + a; x += a) {
      const px = Math.min(sw - 1, Math.round(x / 4)), py = Math.min(sh - 1, Math.round(y / 4)), k = (py * sw + px) * 4;
      let L = (d[k] * 0.299 + d[k + 1] * 0.587 + d[k + 2] * 0.114) / 255; L = Math.pow(Math.min(1, Math.max(0, (L - 0.09) / 0.74)), curve || 1.15);
      const rad = a * 0.53 * Math.sqrt(1 - L); if (rad < 0.7) continue;
      g.moveTo(x + rad, y); g.arc(x, y, rad, 0, 6.2832); if (++n > 2500) { g.fill(); g.beginPath(); n = 0; }
    }
    g.fill(); return c;
  }
  /* a pen drawing keeps its lines: paper drops out, ink stays */
  function lineprint(img, w, h, crop) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; cover(g, img, w, h, crop);
    let im; try { im = g.getImageData(0, 0, w, h); } catch (e) { return c; }
    const d = im.data;
    for (let k = 0; k < d.length; k += 4) { const L = (d[k] * 0.299 + d[k + 1] * 0.587 + d[k + 2] * 0.114) / 255; d[k] = 11; d[k + 1] = 42; d[k + 2] = 82; d[k + 3] = L < 0.52 ? 240 : L < 0.8 ? Math.round((0.8 - L) / 0.28 * 240) : 0; }
    g.putImageData(im, 0, 0); return c;
  }
  /* words set as large as the sheets allow */
  function setWords(g, w, h, lines, o2) {
    const ar = /[؀-ۿ]/.test(lines.join('')), fam = (ar ? '"IBM Plex Sans Arabic", ' : '') + '"IBM Plex Sans", system-ui, sans-serif', pad = w * 0.045;
    let px = h; const fits = (p) => { g.font = '700 ' + p + 'px ' + fam; return lines.length * p * 1.12 <= h * 0.84 && lines.every((l) => g.measureText(l).width <= w - pad * 2); };
    while (px > 12 && !fits(px)) px -= 2;
    const mid = o2 && o2.center; g.font = '700 ' + px + 'px ' + fam; g.fillStyle = (o2 && o2.color) || INK; g.textBaseline = 'middle'; g.textAlign = mid ? 'center' : ar ? 'right' : 'left';
    const y0 = h / 2 - (lines.length - 1) * px * 1.12 / 2;
    lines.forEach((l, i) => { g.direction = /[\u0600-\u06FF]/.test(l) ? 'rtl' : 'ltr'; g.fillText(l, mid ? w / 2 : ar ? w - pad : pad, y0 + i * px * 1.12 + px * 0.04); });
  }
  function breakLines(g, text, n, fam) {          /* split a sentence into n lines of about equal length */
    const ws = String(text).split(' '); if (n <= 1 || ws.length < n) return [String(text)];
    g.font = '700 40px ' + fam; const total = g.measureText(text).width, out = []; let line = '';
    ws.forEach((wd) => { const t = line ? line + ' ' + wd : wd; if (line && out.length < n - 1 && g.measureText(t).width > total / n * 1.08) { out.push(line); line = wd; } else line = t; });
    out.push(line); return out;
  }
  /* a strip of sheets with words on it */
  function wordSheets(cols, rows, land, getText, seed, opt) {
    const K = mobile ? 96 : 150, cw = land ? Math.round(K * SH / SW) : K, ch = land ? K : Math.round(K * SH / SW), H = rows * ch, fam = '"IBM Plex Sans", system-ui, sans-serif';
    const src = document.createElement('canvas'), sg = src.getContext('2d'), sw = land ? SH : SW, sh = land ? SW : SH;
    const lay = () => { const tx = getText(); return Array.isArray(tx) ? tx : breakLines(sg, tx, (opt && opt.lines) || rows, fam); };
    if (!(opt && opt.fixed)) {          /* drop the sheets the words would leave blank */
      const ls = lay(), px = H * 0.84 / (ls.length * 1.12); sg.font = '700 ' + px + 'px "IBM Plex Sans Arabic", ' + fam; let mw = 0; ls.forEach((l) => { mw = Math.max(mw, sg.measureText(l).width); });
      cols = Math.max(1, Math.min(cols, Math.ceil(mw / 0.9 / cw - 0.04)));
    }
    const W = cols * cw; src.width = W; src.height = H;
    const t = canvasTex(W, H, (g) => { sg.clearRect(0, 0, W, H); setWords(sg, W, H, lay(), opt); tiled(g, W, H, cols, rows, seed, src, null, true); });
    redraw.push(t.paint); return { tex: t.tex, w: cols * sw, h: rows * sh, paint: t.paint };
  }
  function words(side, u, y, cols, rows, getText, story, opt) {
    const ws = wordSheets(cols, rows, true, getText, Math.round(u * 31 + y * 17) + 5, opt), g = onWall(side, u, y, (opt && opt.depth) || 0); g.rotation.z = (opt && opt.tilt) || 0;
    under(g, ws.w, ws.h); const p = plane(ws.w, ws.h, flat(0xffffff, { map: ws.tex, transparent: true, alphaTest: 0.02 }), 0, 0, 0, 0, g);
    if (story != null && byId[story] != null) { p.userData.story = byId[story]; clickable.push(p); } return g;
  }
  /* a colour print the size it left the printer, held by tape */
  function print(side, u, y, wM, story, opt) {
    const j = byId[story]; if (j == null) return; const st = stories[j], src = (opt && opt.img) || st.img; if (!src) return;
    const r = rnd(j * 97 + Math.round(u * 13) + 3), g = onWall(side, u, y, (opt && opt.depth) || 1); g.rotation.z = opt && opt.tilt != null ? opt.tilt : (r() - 0.5) * 0.075;
    const tex = new THREE.Texture(); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const im = pic(src, () => {
      tex.image = im; tex.needsUpdate = true; const hM = wM * im.naturalHeight / im.naturalWidth, b = 0.02;
      under(g, wM + 2 * b, hM + 2 * b); plane(wM + 2 * b, hM + 2 * b, flat(0xFBFAF4), 0, 0, 0, 0, g);
      const p = plane(wM, hM, flat(0xffffff, { map: tex }), 0, 0, 0.003, 0, g); p.userData.story = j; clickable.push(p);
      const tx = wM / 2 + b, ty = hM / 2 + b;
      if (r() > 0.35) { tape(g, -tx + 0.03, ty - 0.02, 0.8 + (r() - 0.5) * 0.3); tape(g, tx - 0.03, ty - 0.02, -0.8 + (r() - 0.5) * 0.3); if (r() > 0.5) tape(g, tx - 0.03, -ty + 0.02, 0.75); }
      else { tape(g, (r() - 0.5) * wM * 0.3, ty, (r() - 0.5) * 0.2, 0.2); tape(g, (r() - 0.5) * wM * 0.3, -ty, (r() - 0.5) * 0.2, 0.17); }
    });
  }

  /* the big ones */
  const BIG = [];
  function giant(side, u, story, opt) {
    const j = byId[story]; if (j == null) return; const st = stories[j]; if (!st.img) return;
    const cols = 7, rows = opt.rows || 9, w = cols * SW, h = rows * SH, y0 = 0.3, gap = opt.gap, K = mobile ? 84 : 128, cw = K, ch = Math.round(K * SH / SW), W = cols * cw, H = rows * ch;
    const g = onWall(side, u, y0 + h / 2, 0); g.rotation.z = opt.tilt || 0; let ink = null;
    const t = canvasTex(W, H, (c) => { if (ink) tiled(c, W, H, cols, rows, 31 + j * 7, ink, (x, y) => y === gap.row && x >= gap.c0 && x <= gap.c1); });
    pic(st.img, () => { const im = pics[st.img].img; ink = opt.line ? lineprint(im, W, H, opt.crop) : halftone(im, W, H, opt.crop, opt.curve); t.paint(); });
    under(g, w, h);
    const body = plane(w, h, flat(0xffffff, { map: t.tex, transparent: true, alphaTest: 0.02 }), 0, 0, 0, 0, g);
    const n = gap.c1 - gap.c0 + 1, gw = n * SW, gx = -w / 2 + (gap.c0 + gap.c1 + 1) / 2 * SW, gy = h / 2 - (gap.row + 0.5) * SH;
    /* the bare patch where the strip goes: brushed paste and a marked outline */
    const ht = canvasTex(64 * n, 90, (c, cw2, ch2) => {
      const r = rnd(j + 9); c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineCap = 'round';
      for (let k = 0; k < 26; k++) { c.lineWidth = 5 + r() * 9; c.globalAlpha = 0.25 + r() * 0.4; const yy = 6 + r() * (ch2 - 12), xx = r() * cw2 * 0.8; c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx + 30 + r() * cw2 * 0.4, yy + (r() - 0.5) * 12); c.stroke(); }
      c.globalAlpha = 1; c.strokeStyle = '#00AEAC'; c.lineWidth = 3; c.setLineDash([9, 7]); c.strokeRect(3, 3, cw2 - 6, ch2 - 6); c.setLineDash([]);
    });
    const hole = plane(gw, SH, flat(0xffffff, { map: ht.tex, transparent: true, depthWrite: false }), gx, gy, 0.003, 0, g);
    const ws = wordSheets(n, 1, false, () => opt.words(st), 77 + j, { lines: opt.lines || 2, center: !opt.line, fixed: true });
    const strip = plane(ws.w, ws.h, flat(0xffffff, { map: ws.tex, transparent: true, alphaTest: 0.02, side: THREE.DoubleSide }), 0, 0, 0, 0, g);
    const b = { j, id: st.id, g, strip, hole, pasted: false, anim: 0, spot: standAt(side, u + (opt.spotShift || 0), 3.5),
      from: { x: gx + (opt.lay || 0.25), y: -h / 2 - y0 + 0.09, z: 0.36, rx: -1.22, rz: opt.layTilt == null ? 0.16 : opt.layTilt }, to: { x: gx, y: gy, z: 0.006, rx: 0, rz: opt.crook == null ? 0.013 : opt.crook } };
    [body, hole, strip].forEach((m) => { m.userData.big = BIG.length; clickable.push(m); }); BIG.push(b); return b;
  }
  function poseStrip(b, k) {
    const e = k * k * (3 - 2 * k), A = b.from, B = b.to, lift = Math.sin(Math.PI * k);
    b.strip.position.set(A.x + (B.x - A.x) * e, A.y + (B.y - A.y) * e + lift * 0.12, A.z + (B.z - A.z) * e + lift * 0.55);
    b.strip.rotation.set(A.rx + (B.rx - A.rx) * e, 0, A.rz + (B.rz - A.rz) * e);
  }
  function syncWall() {
    const done = (o.pasted && o.pasted()) || [];
    BIG.forEach((b) => { b.pasted = done.indexOf(b.id) > -1; b.anim = 0; b.hole.visible = !b.pasted; poseStrip(b, b.pasted ? 1 : 0); });
    drawNote((o.note && o.note()) || '');
  }

  const SERIES = (st) => [st.nameAr || '', st.name || ''].filter(Boolean);
  const LINE = (st) => st.text;
  /* far wall, facing the doors */
  giant('e', -5.55, 'Df97b_OGepu', { gap: { row: 6, c0: 2, c1: 4 }, words: SERIES, tilt: -0.004 });
  /* north wall, past the first screen: the one the visitor sees from the doors */
  giant('n', 0.9, 'DgP9A0BCcC1', { gap: { row: 6, c0: 2, c1: 4 }, words: SERIES, tilt: 0.005, lay: -0.3, layTilt: -0.12 });
  /* south wall */
  giant('s', 3.6, 'DgzW84jDhFZ', { gap: { row: 6, c0: 2, c1: 4 }, words: SERIES, tilt: -0.006, crook: -0.02, curve: 1.7 });
  giant('s', -3.75, 'DgCYdZMmIjK', { gap: { row: 6, c0: 1, c1: 5 }, words: LINE, line: true, rows: 8, crop: [0.03, 0.045, 0.97, 0.9], lines: 2, tilt: 0.004, lay: 0.1, spotShift: -0.4 });

  /* the name of the Friday series, beside two of its portraits */
  const SER = (o.series && o.series()) || null;
  if (SER) {
    words('n', 2.62, 3.5, 2, 2, () => [SER.ar, SER.en], 'DgP9A0BCcC1', { tilt: -0.012, center: true, fixed: true });
    words('s', 1.75, 3.5, 2, 2, () => [SER.ar, SER.en], 'DgzW84jDhFZ', { tilt: 0.01, center: true, fixed: true });
  }
  /* north wall, by the doors */
  print('n', -9.75, 1.95, 0.72, 'DgHlWgPDaLh', { tilt: -0.03 });
  words('n', -8.78, 3.1, 3, 1, () => ['The trees hold', 'a piece of home.'], 'DgHlWgPDaLh', { tilt: 0.014 });
  /* north wall, between the first screen and the portrait */
  print('n', -4.2, 1.72, 0.74, 'DgaMuwGNiye', { tilt: 0.028 });
  words('n', -2.9, 2.72, 4, 1, () => ['Taybeh is still here.'], 'DgaMuwGNiye', { tilt: -0.016 });
  print('n', -3.22, 1.5, 0.64, 'DgVURu7DTiq', { tilt: -0.045, depth: 2 });
  print('n', -2.28, 1.58, 0.7, 'Dg4gbhujz0u', { tilt: 0.02 });
  words('n', -1.05, 3.3, 3, 2, () => ['Shamouti oranges', 'from this region', 'were exported', 'to Europe.'], 'Dg4gbhujz0u', { tilt: 0.01 });
  print('n', -1.2, 1.7, 0.66, 'Df1j096iKFI', { tilt: -0.02, depth: 2 });
  /* south wall, toward the last screen */
  words('s', 7.1, 3.2, 5, 1, () => ['There is a kind of harm', 'that doesn’t make the news.'], 'DgroiWoAWuI', { tilt: 0.008 });
  print('s', 7.95, 1.9, 0.76, 'DgroiWoAWuI', { tilt: 0.02 });
  print('s', 7.1, 1.82, 0.76, 'DgroiWoAWuI', { img: (stories[byId.DgroiWoAWuI] || {}).img2, tilt: -0.03, depth: 2 });
  print('s', 6.25, 1.93, 0.76, 'DgroiWoAWuI', { img: (stories[byId.DgroiWoAWuI] || {}).img3, tilt: 0.012 });
  /* door wall */
  print('w', -4.9, 1.9, 0.74, 'DgnVyofDjWd', { tilt: 0.02 });
  words('w', -3.2, 2.5, 3, 2, () => ['A child’s education', 'should never be', 'a tool of control.'], 'DgnVyofDjWd', { tilt: -0.012 });
  print('w', 3.4, 2.0, 0.86, 'DgfCC0ACBE-', { tilt: -0.02 });

  /* what the team left behind: a ladder, the paste bucket, spare sheets */
  const alu = mat(0xB9BEC6, { metalness: 0.5, roughness: 0.45 });
  function ladder(x, z, ry) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
    [-0.25, 0.25].forEach((sx) => { box(0.045, 1.78, 0.03, alu, sx, 0.86, 0.29, g).rotation.x = -0.31; box(0.03, 1.78, 0.03, alu, sx, 0.86, -0.29, g).rotation.x = 0.31; });
    for (let k = 0; k < 4; k++) { const yy = 0.3 + k * 0.38; box(0.5, 0.03, 0.13, alu, 0, yy, 0.29 + (0.86 - yy) * 0.32, g); }
    box(0.58, 0.04, 0.22, mat(0xE2A21A, { roughness: 0.6 }), 0, 1.72, 0, g); obstacles.push({ x, z, r: 0.62 });
  }
  function bucket(x, z) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.115, 0.26, 18), mat(0xDfe3E8, { roughness: 0.5 })); b.position.set(x, 0.13, z); b.castShadow = true; scene.add(b);
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.14, 18), flat(0xF7F5EC)); top.rotation.x = -Math.PI / 2; top.position.set(x, 0.24, z); scene.add(top);
    const br = box(0.03, 0.03, 0.42, mat(0x9C6B3F), x + 0.03, 0.275, z + 0.05); br.rotation.y = 0.6; const hd = box(0.16, 0.035, 0.06, mat(0x2B2B33), x - 0.085, 0.275, z - 0.12); hd.rotation.y = 0.6;
    obstacles.push({ x, z, r: 0.4 });
  }
  function sheets(x, z, ry, n) { for (let k = 0; k < (n || 3); k++) { const s = box(SW, 0.012, SH, mat(0xFBFAF4, { roughness: 1 }), x + k * 0.012, 0.008 + k * 0.012, z + k * 0.01); s.rotation.y = ry + k * 0.13; s.castShadow = false; } }
  ladder(2.2, 6.55, 0.2); bucket(4.9, 6.85); sheets(2.3, 6.9, 0.3, 4); sheets(2.4, -6.95, -0.2, 3); sheets(-5.3, 6.95, 0.5, 2); sheets(12.9, -6.3, 1.2, 3);
  /* one of the team is still pasting */
  const paster = person(Object.assign({ top: TEAL, bottom: 0x0B2A52, sleeve: 'short', guide: true, h: 0.96 }, GUIDE[3])); paster.g.position.set(5.2, 0, 6.93); paster.g.rotation.y = 0.1; obstacles.push({ x: 5.2, z: 6.93, r: 0.5 });

  /* the printer the walls came out of, still switched on: the visitor prints a sheet of their own */
  const PRN = { x: 8.25, z: HALL.z0 + 0.42 };
  box(1.5, 0.04, 0.66, whiteM, PRN.x, 0.74, PRN.z); [[-0.68, -0.27], [0.68, -0.27], [-0.68, 0.27], [0.68, 0.27]].forEach((l) => box(0.04, 0.72, 0.04, alu, PRN.x + l[0], 0.36, PRN.z + l[1]));
  const prBody = box(0.56, 0.3, 0.46, mat(0xD3D8DE, { roughness: 0.55 }), PRN.x - 0.3, 0.91, PRN.z); box(0.56, 0.05, 0.46, mat(0x39424F, { roughness: 0.5 }), PRN.x - 0.3, 1.085, PRN.z).castShadow = false;
  box(0.36, 0.012, 0.2, mat(0x39424F), PRN.x - 0.3, 0.845, PRN.z + 0.31).castShadow = false; box(0.3, 0.01, 0.26, mat(0xFBFAF4), PRN.x - 0.3, 0.857, PRN.z + 0.3).castShadow = false;
  const led = box(0.03, 0.012, 0.012, flat(0x00AEAC), PRN.x - 0.08, 1.0, PRN.z + 0.235); led.castShadow = false;
  box(0.3, 0.11, 0.21, mat(0xFBFAF4, { roughness: 1 }), PRN.x + 0.38, 0.815, PRN.z - 0.03).rotation.y = 0.2; box(0.3, 0.05, 0.21, mat(0xF2EFE4, { roughness: 1 }), PRN.x + 0.4, 0.895, PRN.z).rotation.y = -0.1;
  obstacles.push({ x: PRN.x - 0.4, z: PRN.z, r: 0.75 }, { x: PRN.x + 0.4, z: PRN.z, r: 0.75 });
  const ask = words('n', PRN.x + 0.05, 3.05, 3, 1, () => o.labels().noteAsk || '', null, { tilt: -0.008, lines: 2, fixed: true });
  const NW = 2 * SW, NH = 2 * SH, noteG = onWall('n', PRN.x, 1.98, 1); noteG.rotation.z = 0.012; let noteText = '';
  const noteSrc = document.createElement('canvas'); noteSrc.width = 512; noteSrc.height = Math.round(512 * NH / NW);
  const noteT = canvasTex(noteSrc.width, noteSrc.height, (g, w, h) => {
    if (!noteText) { g.strokeStyle = '#00AEAC'; g.lineWidth = 5; g.setLineDash([16, 12]); g.strokeRect(8, 8, w - 16, h - 16); g.setLineDash([]); return; }
    const sg = noteSrc.getContext('2d'); sg.clearRect(0, 0, w, h); const fam = '"IBM Plex Sans", system-ui, sans-serif';
    let best = [noteText], bp = 0;          /* the split into lines that lets the letters be largest */
    for (let n = 1; n <= 8; n++) { const ls = breakLines(sg, noteText, n, fam); sg.font = '700 100px "IBM Plex Sans Arabic", ' + fam; let mw = 1; ls.forEach((l) => { mw = Math.max(mw, sg.measureText(l).width); }); const p = Math.min(h * 0.84 / (ls.length * 1.12), (w * 0.9) / mw * 100) / (1 + 0.12 * ls.length); if (p > bp) { bp = p; best = ls; } }
    setWords(sg, w, h, best); tiled(g, w, h, 2, 2, 404, noteSrc, null, true);
  }); redraw.push(noteT.paint);
  const noteM = plane(NW, NH, flat(0xffffff, { map: noteT.tex, transparent: true, alphaTest: 0.02, side: THREE.DoubleSide }), 0, 0, 0.004, 0, noteG);
  [prBody, noteM].forEach((m) => { m.userData.printer = 1; clickable.push(m); }); ask.children.forEach((m) => { m.userData.printer = 1; clickable.push(m); });
  const noteSpot = { x: PRN.x + 0.1, z: HALL.z0 + 3.1, yaw: 0.03 }; let noteAnim = 0;
  function drawNote(tx) { noteText = String(tx || '').trim(); noteT.paint(); noteAnim = 0; noteM.position.set(0, 0, 0.004); noteM.rotation.set(0, 0, 0); }
  function setNote(tx, animate) { drawNote(tx); if (animate && noteText) noteAnim = 0.0001; }
  /* the new sheet comes out of the printer, then goes up on the wall */
  function stepNote(dt) {
    if (!noteAnim) return; noteAnim = Math.min(1, noteAnim + dt / 2.3); const k = noteAnim;
    const A = { x: -0.3, y: 0.87 - 1.98, z: 0.72 }, out = Math.min(1, k / 0.45), up = Math.max(0, (k - 0.45) / 0.55), e = up * up * (3 - 2 * up);
    noteM.position.set(A.x * (1 - e), A.y * (1 - e) + Math.sin(Math.PI * up) * 0.1, (A.z + out * 0.3) * (1 - e) + 0.004 * e + Math.sin(Math.PI * up) * 0.4);
    noteM.rotation.set(-Math.PI / 2 * (1 - e), 0, 0); const s = 0.42 + 0.58 * e; noteM.scale.set(s, s, 1);
    if (k >= 1) { noteAnim = 0; noteM.scale.set(1, 1, 1); if (o.onNotePasted) o.onNotePasted(); }
  }

  /* standing tables where people talk, and plants */
  const TABLES = [[6.6, 3.4], [-2.4, -4.5]];
  TABLES.forEach((p) => {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 24), whiteM); top.position.set(p[0], 1.08, p[1]); top.castShadow = true; scene.add(top);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.06, 10), mat(0x9AA3AF, { metalness: 0.5, roughness: 0.4 })); post.position.set(p[0], 0.53, p[1]); scene.add(post);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.03, 20), mat(0x9AA3AF, { metalness: 0.5, roughness: 0.4 })); base.position.set(p[0], 0.015, p[1]); scene.add(base);
    [[0.12, 0.1], [-0.15, -0.05]].forEach((c) => { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.09, 10), mat(0xF7F3EA)); cup.position.set(p[0] + c[0], 1.145, p[1] + c[1]); scene.add(cup); });
    obstacles.push({ x: p[0], z: p[1], r: 0.6 });
  });
  [[-13.2, -6.7], [-13.2, 6.7], [13.2, 6.7]].forEach((p) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.5, 16), mat(0xC8734A)); pot.position.set(p[0], 0.25, p[1]); pot.castShadow = true; scene.add(pot);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.1, 8), mat(0x5B4A36)); tr.position.set(p[0], 1.05, p[1]); scene.add(tr);
    [[0, 1.85, 0, 0.5], [0.25, 1.6, 0.1, 0.33], [-0.22, 1.65, -0.12, 0.3]].forEach((b) => { const l = new THREE.Mesh(new THREE.SphereGeometry(b[3], 14, 10), mat(0x7FA677)); l.position.set(p[0] + b[0], b[1], p[1] + b[2]); l.castShadow = true; scene.add(l); });
    obstacles.push({ x: p[0], z: p[1], r: 0.55 });
  });

  /* ---------- attendees: the visitors, a European crowd ---------- */
  const LOOKS = [
    { skin: SKIN[1], hair: HAIRC[1], style: 'short', top: 0xDDE5EE, bottom: 0x39465A },
    { skin: SKIN[0], hair: 0xC9A66B, style: 'long', top: 0x5B6E8C, bottom: 0x4A5A75, dress: true },
    { skin: SKIN[0], hair: HAIRC[2], style: 'long', top: 0xD9A441, bottom: 0x3D5A80, sleeve: 'short' },
    { skin: SKIN[3], hair: HAIRC[4], style: 'short', top: 0x6B705C, bottom: 0x33363D },
    { skin: SKIN[0], hair: 0x9A4F2B, style: 'bun', top: 0xB5838D, bottom: 0x4A4E69 },
    { skin: SKIN[2], hair: HAIRC[0], style: 'bun', top: 0x84A59D, bottom: 0x2F3E46, dress: true },
    { skin: SKIN[2], hair: HAIRC[0], style: 'short', top: 0xF4ECDD, bottom: 0x264653, neck: 0xF7F7F2 },
    { skin: SKIN[4], hair: HAIRC[3], style: 'short', top: 0x9C6644, bottom: 0x2B2D42, sleeve: 'short' },
    { skin: SKIN[0], hair: HAIRC[2], style: 'long', top: 0xE5989B, bottom: 0x355070 },
    { skin: SKIN[3], hair: HAIRC[0], style: 'bald', top: 0x457B9D, bottom: 0x1D3557 },
    { skin: SKIN[1], hair: HAIRC[4], style: 'long', top: 0xE9C46A, bottom: 0x5B4A36, dress: true }
  ];
  const WAY = [[-8.5, -3.3], [-9, -1], [-2.6, 1.2], [1.6, 1.4], [3.4, -1.4], [7.4, -3.2], [8.2, 1.3], [11.8, 3.2], [0, -1.6], [5.6, 1.4], [-5.5, 0.8], [9.4, -0.6], [-0.5, -5.4], [-6.5, 5.2], [5, 5.3], [-3.3, -5.6], [2.4, 5.6], [7.4, 5.6], [7.0, 5.0], [-1.4, -5.0], [-9.2, -5.2]];
  const FREE = WAY.filter((w) => ST.every((s) => Math.hypot(s.spot[0] - w[0], s.spot[1] - w[1]) > 2.5 && Math.hypot(s.guide[0] - w[0], s.guide[1] - w[1]) > 1.5) && TABLES.every((t) => Math.hypot(t[0] - w[0], t[1] - w[1]) > 1.6) && BIG.every((b) => Math.hypot(b.spot.x - w[0], b.spot.z - w[1]) > 2.3) && Math.hypot(noteSpot.x - w[0], noteSpot.z - w[1]) > 2);
  const NPC = LOOKS.slice(0, 6).map((c, j) => { const p = person(Object.assign({ h: 0.93 + (j * 37 % 9) / 100 }, c)); const w = FREE[(j * 3 + 1) % FREE.length]; p.g.position.set(w[0], 0, w[1]); p.to = null; p.wait = Math.random() * 5; p.speed = 0.7 + Math.random() * 0.3; return p; });
  /* people standing at the tables, talking */
  const TALK = [];
  [[TABLES[0], [6, 7]], [TABLES[1], [8, 9, 10]]].forEach((grp) => {
    const tb = grp[0], n = grp[1].length;
    grp[1].forEach((li, k) => { const a = k / n * Math.PI * 2 + 0.6, x = tb[0] + Math.cos(a) * 0.95, z = tb[1] + Math.sin(a) * 0.95; const p = person(Object.assign({ h: 0.93 + (li * 29 % 9) / 100 }, LOOKS[li])); p.g.position.set(x, 0, z); p.g.rotation.y = faceTo([x, z], tb); p.talk = 1; p.ph = k * 2.1; TALK.push(p); obstacles.push({ x, z, r: 0.45 }); });
  });
  function lookTarget(x, z) {
    let best = null, bd = 1e9; ST.forEach((s) => { if (!s.screen) return; const d = Math.hypot(s.screen[0] - x, s.screen[1] - z); if (d < bd) { bd = d; best = s.screen; } });
    WIN.forEach((w) => { const d = Math.hypot(w[0] - x, w[1] - z); if (d < bd) { bd = d; best = [w[0], w[1]]; } });
    BIG.forEach((b) => { const d = Math.hypot(b.spot.x - x, b.spot.z - z); if (d < 3 && d < bd) { bd = d; best = [b.spot.x - Math.sin(b.spot.yaw) * 4, b.spot.z - Math.cos(b.spot.yaw) * 4]; } }); return best;
  }
  function stepNpc(p, dt) {
    if (p.to) {
      const dx = p.to[0] - p.g.position.x, dz = p.to[1] - p.g.position.z, d = Math.hypot(dx, dz);
      if (d < 0.12) { p.to = null; p.wait = 5 + Math.random() * 10; const l = lookTarget(p.g.position.x, p.g.position.z); p.face = Math.atan2(l[0] - p.g.position.x, l[1] - p.g.position.z); }
      else { p.g.position.x += dx / d * p.speed * dt; p.g.position.z += dz / d * p.speed * dt; p.face = Math.atan2(dx, dz); }
      walkPose(p, p.to ? p.speed : 0, dt);
    } else { p.wait -= dt; walkPose(p, 0, dt); if (p.wait <= 0) p.to = FREE[Math.floor(Math.random() * FREE.length)]; }
    let df = (p.face || 0) - p.g.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); p.g.rotation.y += df * Math.min(1, dt * 5);
  }

  /* where a click on the floor will take you */
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), flat(TEAL, { transparent: true, opacity: 0.9, depthWrite: false })); mark.rotation.x = -Math.PI / 2; mark.position.y = 0.02; mark.visible = false; scene.add(mark);

  /* ---------- the visitor ---------- */
  const me = { x: ST[0].spot[0], z: ST[0].spot[1], yaw: ST[0].yaw, pitch: -0.02, target: null, going: null, turnTo: null, bob: 0, dist: 0 };
  const keys = {}; let active = false, paused = false, running = true, near = -2, impulse = 0, wallNear = -1, scrT = 0, scrN = 0;
  function resolve(p) {
    p.x = Math.max(HALL.x0 + 0.7, Math.min(HALL.x1 - 0.7, p.x)); p.z = Math.max(HALL.z0 + 0.7, Math.min(HALL.z1 - 0.7, p.z));
    for (let i = 0; i < obstacles.length; i++) { const c = obstacles[i], dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d < c.r) { const k = c.r / (d || 0.001); p.x = c.x + dx * k; p.z = c.z + dz * k; } }
  }
  function goTo(i, open) { const s = ST[i]; if (!s) return; active = true; me.target = { x: s.spot[0], z: s.spot[1] }; me.going = { i, open: !!open }; me.turnTo = null; mark.visible = false; }

  function walkTo(p, cb) { active = true; me.target = { x: p.x, z: p.z }; me.going = { yaw: p.yaw, cb, stuck: 0 }; me.turnTo = null; mark.visible = false; }
  function actBig(i) { const b = BIG[i]; if (!b || b.anim) return; if (b.pasted) { if (o.onStory) o.onStory(b.j); return; } walkTo(b.spot, () => { if (!b.pasted && !b.anim) { b.anim = 0.0001; if (o.onPasteStart) o.onPasteStart(b.j); } }); }
  function actPrinter() { walkTo(noteSpot, () => { if (o.onPrinter) o.onPrinter(); }); }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let drag = null;
  o.canvas.addEventListener('pointerdown', (e) => { if (!active || paused) return; drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false }; try { o.canvas.setPointerCapture(e.pointerId); } catch (err) {} });
  o.canvas.addEventListener('pointermove', (e) => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 7) drag.moved = true;
    if (drag.moved) { const k = 0.0042 * (e.pointerType === 'touch' ? 1.35 : 1); me.yaw += dx * k; me.pitch = Math.max(-0.6, Math.min(0.5, me.pitch + dy * k)); me.turnTo = null; }
  });
  const up = (e) => {
    if (!drag) return; const d = drag; drag = null; if (d.moved || performance.now() - d.t > 600 || paused) return;
    const r = o.canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(clickable, false)[0];
    if (hit && hit.object.userData.big != null) return actBig(hit.object.userData.big);
    if (hit && hit.object.userData.printer) return actPrinter();
    if (hit && hit.object.userData.story != null) { if (o.onStory) o.onStory(hit.object.userData.story); return; }
    if (hit) return goTo(hit.object.userData.station, !!hit.object.userData.open);          /* only the screen itself opens; the circle and the guide just bring you there */
    const f = ray.intersectObject(floor, false)[0];
    if (f) { const p = { x: f.point.x, z: f.point.z }; resolve(p); me.target = p; me.going = null; me.turnTo = null; mark.position.set(p.x, 0.02, p.z); mark.visible = true; }
  };
  o.canvas.addEventListener('pointerup', up); o.canvas.addEventListener('pointercancel', () => { drag = null; });
  o.canvas.addEventListener('wheel', (e) => { if (!active || paused) return; e.preventDefault(); impulse = Math.max(-1, Math.min(1, impulse - e.deltaY * 0.004)); }, { passive: false });
  const MOVE = { w: 'f', arrowup: 'f', s: 'b', arrowdown: 'b', a: 'l', d: 'r', arrowleft: 'tl', arrowright: 'tr', q: 'tl', e: 'tr' };
  window.addEventListener('keydown', (e) => { if (!active || paused || e.metaKey || e.ctrlKey || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test((e.target || {}).tagName || '')) return; const k = MOVE[e.key.toLowerCase()]; if (k) { keys[k] = true; e.preventDefault(); } });
  window.addEventListener('keyup', (e) => { const k = MOVE[(e.key || '').toLowerCase()]; if (k) keys[k] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  function resize() { const w = o.canvas.clientWidth || window.innerWidth, h = o.canvas.clientHeight || window.innerHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 0.8 ? 84 : w / h < 1.3 ? 68 : 60; camera.updateProjectionMatrix(); }
  window.addEventListener('resize', resize); resize();

  const v3 = new THREE.Vector3();
  function frame() {
    requestAnimationFrame(frame); if (!running) return;
    const dt = Math.min(0.1, clock.getDelta()), T = clock.elapsedTime;
    let moving = 0;
    if (!active) me.yaw = ST[0].yaw + (o.calm ? 0 : Math.sin(T * 0.25) * 0.22);          /* before the visitor walks in: a slow look round */
    else if (!paused) {
      const turn = (keys.tl ? 1 : 0) - (keys.tr ? 1 : 0); if (turn) { me.yaw += turn * dt * 1.9; me.turnTo = null; }
      let f = (keys.f ? 1 : 0) - (keys.b ? 1 : 0) + impulse, s = (keys.r ? 1 : 0) - (keys.l ? 1 : 0); impulse *= Math.pow(0.02, dt);
      const p = { x: me.x, z: me.z };
      if (Math.abs(f) > 0.02 || s) {
        me.target = null; me.going = null; mark.visible = false; const sp = 3.3 * dt;
        p.x += (-Math.sin(me.yaw) * f + Math.cos(me.yaw) * s) * sp; p.z += (-Math.cos(me.yaw) * f - Math.sin(me.yaw) * s) * sp;
      } else if (me.target) {
        const dx = me.target.x - me.x, dz = me.target.z - me.z, d = Math.hypot(dx, dz);
        if (d < 0.08) { me.target = null; mark.visible = false; if (me.going) me.turnTo = me.going.yaw != null ? me.going.yaw : ST[me.going.i].yaw; }
        else {
          const sp = Math.min(d, (d > 1.2 ? 4.6 : 2.2 + d * 2) * dt); p.x += dx / d * sp; p.z += dz / d * sp;
          if (!drag) { let dy = Math.atan2(-dx, -dz) - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); if (d > 1) me.yaw += dy * Math.min(1, dt * 3.2); }
        }
      }
      resolve(p); moving = Math.hypot(p.x - me.x, p.z - me.z); me.x = p.x; me.z = p.z;
      if (me.target && moving < 0.0005 && !me.going) { me.target = null; mark.visible = false; }      /* blocked by something */
      if (me.target && me.going && me.going.cb && moving < 0.0005) { me.going.stuck += dt; if (me.going.stuck > 0.8) { me.target = null; me.turnTo = me.going.yaw; } }
      if (me.turnTo != null) {
        let dy = me.turnTo - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); me.yaw += dy * Math.min(1, dt * 5); me.pitch += (0.02 - me.pitch) * Math.min(1, dt * 5);
        if (Math.abs(dy) < 0.03) { me.turnTo = null; const g = me.going; me.going = null; if (g) { if (g.cb) g.cb(); else o.onArrive(g.i, g.open); } }
      }
      if (moving > 0.001) { me.bob += moving * 2.6; me.dist += moving; if (me.dist > 0.78) { me.dist = 0; o.onStep(); } }
    }
    camera.position.set(me.x, EYE + (moving > 0.001 && !o.calm ? Math.sin(me.bob) * 0.032 : 0), me.z);
    camera.rotation.set(0, 0, 0); camera.rotateY(me.yaw); camera.rotateX(me.pitch);

    /* which station is the visitor standing at */
    let n = -1, nd = 2.3; if (active) ST.forEach((s, i) => { const d = Math.hypot(s.spot[0] - me.x, s.spot[1] - me.z); if (d < nd) { nd = d; n = i; } });
    if (n !== near) { near = n; if (n >= 0 && guides[n]) guides[n].wave = 2.2; o.onNear(n); }

    guides.forEach((g) => {
      const d = Math.hypot(g.g.position.x - me.x, g.g.position.z - me.z);
      const want = d < 5.5 && active ? Math.atan2(me.x - g.g.position.x, me.z - g.g.position.z) : g.home;
      let df = want - g.g.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); g.g.rotation.y += df * Math.min(1, dt * 3);
      walkPose(g, 0, dt);
      if (g.wave > 0) { g.wave -= dt; g.armR.rotation.z = 2.55 + Math.sin(T * 10) * 0.28; g.armR.rotation.x = 0; } else if (g.wave !== 0) { g.wave = 0; g.armR.rotation.z = g.armR.userData.rest; }
    });
    NPC.forEach((p) => stepNpc(p, dt));
    TALK.forEach((p) => { walkPose(p, 0, dt); const k = Math.max(0, Math.sin(T * 0.7 + p.ph)); p.armR.rotation.x = -k * (0.7 + Math.sin(T * 5 + p.ph) * 0.18); p.armL.rotation.x = -Math.max(0, Math.sin(T * 0.5 + p.ph + 2)) * 0.35; });
    ST.forEach((s, i) => { if (s.ring) { const k = 1 + Math.sin(T * 2 + i) * 0.035; s.ring.scale.set(k, k, 1); s.ring.material.opacity = i === near ? 1 : 0.55; s.cone.material.opacity = i === near ? 0.12 : 0.05; } });
    if (mark.visible) { const k = 1 + Math.sin(T * 7) * 0.12; mark.scale.set(k, k, 1); }
    /* the screens play their loops: the nearest one smoothly, the others a few times a second */
    if (!o.calm && SCREENS.length) {
      scrT += dt; if (scrT > (mobile ? 0.2 : 0.11)) {
        scrT = 0; scrN++; let best = 0, bd = 1e9; SCREENS.forEach((sc, k) => { const d = Math.hypot(sc.at[0] - me.x, sc.at[1] - me.z); if (d < bd) { bd = d; best = k; } });
        if (scrN % 4 === 3) SCREENS[(best + 1 + (scrN >> 2) % (SCREENS.length - 1)) % SCREENS.length].paint(); else SCREENS[best].paint();
      }
    }
    /* the walls: strips going up, the gaps that wait for one, the printer, the one still pasting */
    let wn = -1, wd = 2.4;
    BIG.forEach((b, i) => {
      if (b.anim) { b.anim = Math.min(1, b.anim + dt / 1.15); poseStrip(b, b.anim); if (b.anim >= 1) { b.anim = 0; b.pasted = true; b.hole.visible = false; if (o.onPaste) o.onPaste(b.j); } }
      if (!b.pasted) { b.hole.material.opacity = 0.62 + Math.sin(T * 3 + i) * 0.3; const d = Math.hypot(b.spot.x - me.x, b.spot.z - me.z); if (active && d < wd && Math.cos(me.yaw - b.spot.yaw) > 0.25) { wd = d; wn = i; } }          /* near it and turned toward it */
    });
    const pd = Math.hypot(noteSpot.x - me.x, noteSpot.z - me.z); if (active && pd < 2.1 && pd < wd) wn = 99;
    if (wn !== wallNear) { wallNear = wn; if (o.onWallNear) o.onWallNear(wn < 0 ? -1 : wn === 99 ? -2 : BIG[wn].j, wn >= 0 && wn < 99 && !BIG[wn].pasted); }
    stepNote(dt); led.visible = noteAnim ? Math.sin(T * 30) > 0 : Math.sin(T * 2.2) > -0.6;
    walkPose(paster, 0, dt); paster.armR.rotation.x = -(2.15 + Math.sin(T * 2.1) * 0.42); paster.armR.rotation.z = paster.armR.userData.rest + Math.sin(T * 1.05) * 0.16; paster.armL.rotation.x = -0.35;

    /* the guide's speech bubble follows the guide on screen */
    if (o.bubble) {
      const g = near >= 0 && !paused ? guides[near] : null; let show = false;
      if (g) { v3.set(g.g.position.x, 1.98, g.g.position.z).project(camera); if (v3.z < 1 && v3.z > -1) { const r = o.canvas.getBoundingClientRect(); const bx = r.left + (v3.x * 0.5 + 0.5) * r.width, by = r.top + (-v3.y * 0.5 + 0.5) * r.height; if (bx > -50 && bx < r.width + 50) { o.bubble.style.transform = 'translate(' + Math.round(Math.max(150, Math.min(r.width - 150, bx))) + 'px,' + Math.round(Math.max(r.top + 150, by)) + 'px)'; show = true; } } }
      if (o.bubble.hidden === show) o.bubble.hidden = !show;
    }
    renderer.render(scene, camera);
  }
  syncWall(); frame();
  const refresh = () => { redraw.forEach((f) => f()); };
  logo.onload = () => { logoOk = true; refresh(); }; if (o.logo) logo.src = o.logo;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { refresh(); setTimeout(refresh, 1200); });

  return {
    goTo, refresh, resize, walkTo, setNote, sync: syncWall,
    teleport(x, z, yaw, pitch) { me.x = x; me.z = z; if (yaw != null) me.yaw = yaw; if (pitch != null) me.pitch = pitch; me.target = null; me.going = null; me.turnTo = null; },
    act() { if (wallNear === 99) actPrinter(); else if (wallNear >= 0) actBig(wallNear); return wallNear >= 0; },
    wall() { return BIG.map((b) => ({ id: b.id, pasted: b.pasted, spot: b.spot })); }, notePlace() { return noteSpot; },
    enter() { active = true; },
    reset() { active = false; paused = false; me.x = ST[0].spot[0]; me.z = ST[0].spot[1]; me.yaw = ST[0].yaw; me.pitch = -0.02; me.target = null; me.going = null; me.turnTo = null; near = -2; wallNear = -1; syncWall(); },
    setPaused(v) { paused = !!v; for (const k in keys) keys[k] = false; drag = null; },
    setRunning(v) { running = !!v; if (running) clock.getDelta(); },
    near() { return near; },
    debug() { return { x: +me.x.toFixed(2), z: +me.z.toFixed(2), yaw: +me.yaw.toFixed(2), near, active, paused, free: FREE.length, wallNear }; }
  };
}

window.CP_HALL3D = { create, supported };
window.dispatchEvent(new Event('cp-hall3d-ready'));
})();

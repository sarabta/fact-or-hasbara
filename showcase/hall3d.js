/* The 3D exhibition hall: a room the visitor walks around in first person,
   dressed like a real Y+ event. Four screens stand in the space with a Y+
   guide beside each, attendees wander and chat, and the page (index.html)
   opens its panels when the visitor steps up to a screen.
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
    if (c.style === 'hijab') {
      const hj = M(c.scarf); add(new THREE.SphereGeometry(0.128, 20, 16), hj, 0, hy + 0.004, -0.03).scale.set(1.02, 1.2, 1.08);
      add(new THREE.CylinderGeometry(0.1, 0.255, 0.27, 24), hj, 0, HIP + 0.53, 0.004).scale.z = 0.76;
    } else if (c.style !== 'bald') {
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
    if (!p.wave && !p.talk && !(p.clap > 0)) { p.armL.rotation.x = -a * 0.75; p.armR.rotation.x = a * 0.75; p.armR.rotation.z = p.armR.userData.rest; }
    if (speed <= 0.05) { p.torso.scale.y = 1 + Math.sin(p.t) * 0.01; p.g.rotation.z = Math.sin(p.t * 0.5) * 0.012; } else p.g.rotation.z = 0;
  }

  /* ---------- the four screens ---------- */
  const guides = [];
  const GUIDE = [
    { skin: SKIN[2], hair: HAIRC[0], style: 'short' }, { skin: SKIN[1], style: 'hijab', scarf: 0xF2ECE2 }, { skin: SKIN[3], hair: HAIRC[1], style: 'short' },
    { skin: SKIN[1], hair: HAIRC[2], style: 'long' }, { skin: SKIN[2], hair: HAIRC[0], style: 'bun' }, { skin: SKIN[2], hair: HAIRC[3], style: 'short' }
  ];
  function faceTo(from, to) { return Math.atan2(to[0] - from[0], to[1] - from[1]); }   /* people are modelled facing +z */
  function guideAt(i, xz, face) {
    const p = person(Object.assign({ top: TEAL, bottom: 0x0B2A52, sleeve: 'short', guide: true, h: 0.95 + (i % 3) * 0.025 }, GUIDE[i])); p.g.position.set(xz[0], 0, xz[1]); p.g.rotation.y = face; p.home = face; p.wave = 0;
    p.g.traverse((m) => { if (m.isMesh) { m.userData.station = i; clickable.push(m); } });
    p.ob = { x: xz[0], z: xz[1], r: 0.55 }; obstacles.push(p.ob); p.base = [xz[0], xz[1]]; guides[i] = p; return p;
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
      const fr = box(3.3, 2.12, 0.1, darkM, 0, 1.95, 0, k); fr.userData.station = i; clickable.push(fr);
      box(0.12, 0.9, 0.12, darkM, -1.0, 0.45, -0.02, k); box(0.12, 0.9, 0.12, darkM, 1.0, 0.45, -0.02, k); box(2.5, 0.06, 0.7, darkM, 0, 0.03, 0, k);
      box(3.3, 0.34, 0.1, mat(acc), 0, 3.2, 0, k);
      const head = canvasTex(1024, 110, (g, w, h) => { const t = o.text(i); g.fillStyle = room.accent; g.fillRect(0, 0, w, h); g.fillStyle = '#FFFFFF'; font(g, 58, 700); g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = rtl() ? 'rtl' : 'ltr'; g.fillText(t.num + '  ·  ' + t.title, w / 2, h / 2 + 4, w - 60); }); redraw.push(head.paint);
      plane(3.26, 0.33, flat(0xffffff, { map: head.tex }), 0, 3.2, 0.052, 0, k);
      const scr = canvasTex(1024, 648, (g, w, h) => {
        const t = o.text(i), R = rtl(), x0 = R ? w - 60 : 60;
        g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h); g.fillStyle = room.soft; g.fillRect(0, 0, w, 96);
        g.direction = R ? 'rtl' : 'ltr'; g.textAlign = 'start'; g.textBaseline = 'middle';
        g.fillStyle = room.accent; g.beginPath(); g.arc(R ? w - 70 : 70, 48, 14, 0, 7); g.fill();
        g.fillStyle = '#002856'; font(g, 34, 600, true); g.fillText(R ? t.num : String(t.num).toUpperCase(), R ? w - 104 : 104, 50);
        g.textBaseline = 'top'; font(g, 86, 700); const n = wrap(g, t.title, x0, 150, w - 300, 96, 2);
        g.fillStyle = '#5A6577'; font(g, 36, 500); g.fillText(t.meta, x0, 170 + n * 96);
        const by = h - 150, bw = 470, bx = R ? w - 60 - bw : 60;
        g.fillStyle = t.state === 'none' ? '#00AEAC' : '#F0EEE8'; g.beginPath(); if (g.roundRect) g.roundRect(bx, by, bw, 92, 22); else g.rect(bx, by, bw, 92); g.fill();
        g.fillStyle = '#002856'; font(g, 40, 700); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.cta, bx + bw / 2, by + 48);
        const px = R ? 50 : w - 250, py = h - 250;
        if (t.state === 'done') drawPlus(g, px, py, 200, '#00AEAC'); else if (t.state === 'tried') drawPlus(g, px, py, 200, room.accent + '33', room.accent, 7); else drawPlus(g, px, py, 200, null, '#CFC9BC', 6);
      }); redraw.push(scr.paint);
      const sm = plane(3.12, 1.95, flat(0xffffff, { map: scr.tex }), 0, 1.95, 0.052, 0, k); sm.userData.station = i; clickable.push(sm);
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
      const pl = plane(2.2, 0.9, flat(0xffffff, { map: t.tex }), s.desk[0] - 0.46, 0.52, s.desk[1], -Math.PI / 2); pl.userData.station = i; clickable.push(pl);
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
  rollup(-10.6, -2.2, Math.PI / 2 + 0.5, (g, w, h) => {
    const L = o.labels(), x0 = textDir(g, 44, 44, w);
    g.fillStyle = '#002856'; g.fillRect(0, 0, w, h); drawPlus(g, w - 330, 40, 420, '#00AEAC');
    g.textBaseline = 'top'; g.fillStyle = '#7FE0DE'; font(g, 34, 600, true); g.fillText(rtl() ? L.eyebrow : String(L.eyebrow).toUpperCase(), x0, 500, w - 88);
    g.fillStyle = '#FFFFFF'; font(g, 96, 700); g.fillText(L.welcome, x0, 560, w - 88);
    font(g, 44, 600); g.fillStyle = '#C9D6EA'; wrap(g, L.tagline, x0, 700, w - 88, 60, 6);
    g.fillStyle = '#FFFFFF'; g.fillRect(0, h - 190, w, 190); drawLogo(g, 44, h - 150, 100);
  });

  /* ---------- the walls: Y+ stories as framed prints, a video wall, a quote, the numbers, a sticker wall ---------- */
  const pics = [];
  function loadPics() {
    (o.stories() || []).forEach((st, j) => { if (!st.img || pics[j] !== undefined) return; pics[j] = null; const im = new Image(); im.onload = () => { pics[j] = im; refresh(); }; im.src = st.img; });
  }
  function cover(g, im, x, y, w, h) { const k = Math.max(w / im.naturalWidth, h / im.naturalHeight), sw = w / k, sh = h / k; g.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) * 0.42, sw, sh, x, y, w, h); }
  function playBadge(g, x, y, r) { g.fillStyle = '#00AEAC'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(x - r * 0.3, y - r * 0.55); g.lineTo(x - r * 0.3, y + r * 0.55); g.lineTo(x + r * 0.62, y); g.closePath(); g.fill(); }
  function storyFont(g, px, ar) { g.font = '700 ' + px + 'px ' + (ar ? '"IBM Plex Sans Arabic", ' : '') + '"IBM Plex Sans", system-ui, sans-serif'; }
  function drawStory(g, w, h, j) {
    const st = o.stories()[j]; g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h); if (!st) return;
    const ar = rtl() && st.ar, txt = ar ? st.ar : st.text, L = o.labels(), im = pics[j];
    if (im) { cover(g, im, 0, 0, w, h); return; }      /* the cover, as Y+ published it */
    g.fillStyle = '#002856'; g.fillRect(0, 0, w, 300); drawPlus(g, w - 300, -40, 380, 'rgba(0,174,172,.28)'); playBadge(g, 110, 150, 62);
    g.fillStyle = '#FFFFFF'; g.textBaseline = 'middle'; g.direction = rtl() ? 'rtl' : 'ltr'; g.textAlign = 'left'; font(g, 34, 600, true); g.fillText(rtl() ? L.story : String(L.story).toUpperCase(), 200, 150, w - 230);
    g.fillStyle = '#002856'; g.textBaseline = 'top'; g.direction = ar ? 'rtl' : 'ltr'; g.textAlign = 'start'; storyFont(g, 54, ar); wrap(g, txt, ar ? w - 50 : 50, 350, w - 100, 70, 5);
    g.fillStyle = '#00807E'; g.direction = rtl() ? 'rtl' : 'ltr'; g.textAlign = 'left'; font(g, 30, 700); g.fillText(L.watch + '  ▸', 50, h - 96, w - 240); drawLogo(g, w - 170, h - 120, 76);
  }
  /* a soft pool of light on the wall behind each piece, as the ceiling spots would leave */
  const poolTex = canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64, 46, 4, 64, 64, 64); r.addColorStop(0, 'rgba(255,250,235,.95)'); r.addColorStop(0.55, 'rgba(255,250,235,.35)'); r.addColorStop(1, 'rgba(255,250,235,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }).tex;
  function onWall(q, d) { const onX = q[2] === Math.PI / 2, off = q[2] === Math.PI ? -1 : 1; return onX ? [q[0] + d, q[1]] : [q[0], q[1] + off * d]; }
  function pool(q, w, h, y) { const p = onWall(q, 0.012); plane(w, h, flat(0xffffff, { map: poolTex, transparent: true, depthWrite: false, opacity: 0.9 }), p[0], y, p[1], q[2]); }
  const FRAMES = [[-4.0, HALL.z0, 0], [-2.6, HALL.z0, 0], [1.5, HALL.z0, 0], [2.9, HALL.z0, 0], [-3.7, HALL.z1, Math.PI], [2.2, HALL.z1, Math.PI], [7.8, HALL.z1, Math.PI]];
  function hang(q, j) {
    const st = (o.stories() || [])[j] || {}, tall = !!st.img && st.h / st.w > 1.5, fh = tall ? 1.92 : 1.6, fw = tall ? fh * 9 / 16 : 1.28, cy = 2.36;
    const t = canvasTex(tall ? 540 : 640, tall ? 960 : 800, (g, w, h) => drawStory(g, w, h, j)); redraw.push(t.paint);
    const onX = q[2] === Math.PI / 2, a = onWall(q, 0.03), b = onWall(q, 0.062);
    pool(q, fw + 1.3, fh + 1.5, cy + 0.25);
    const fr = box(onX ? 0.05 : fw + 0.08, fh + 0.08, onX ? fw + 0.08 : 0.05, navyM, a[0], cy, a[1]); fr.castShadow = false;
    const pl = plane(fw, fh, flat(0xffffff, { map: t.tex }), b[0], cy, b[1], q[2]); pl.userData.story = j; clickable.push(pl);
    if (!st.img) return;
    /* a small label under the print, as in a gallery */
    const lb = canvasTex(512, 132, (g, w, h) => {
      const s2 = (o.stories() || [])[j] || {}, ar = rtl() && s2.ar; g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h); g.fillStyle = '#00AEAC'; g.fillRect(ar ? w - 8 : 0, 0, 8, h);
      g.fillStyle = '#002856'; g.textBaseline = 'top'; g.direction = ar ? 'rtl' : 'ltr'; g.textAlign = 'start'; storyFont(g, 27, ar); wrap(g, ar ? s2.ar : s2.text, ar ? w - 28 : 28, 16, w - 56, 34, 2);
      g.fillStyle = '#00807E'; g.direction = 'ltr'; g.textAlign = 'left'; g.font = '600 20px "IBM Plex Mono", monospace'; g.fillText('@yplusmedia  ▸', 28, h - 34);
    }); redraw.push(lb.paint);
    const c = onWall(q, 0.02), lp = plane(0.86, 0.222, flat(0xffffff, { map: lb.tex }), c[0], cy - fh / 2 - 0.2, c[1], q[2]); lp.userData.story = j; clickable.push(lp);
  }
  FRAMES.forEach(hang);

  /* the video wall: every story in turn */
  const LED = { x: 5.0, z: HALL.z1, i: 0, t: 0, fade: 1, cur: 0 };
  function drawSlide(g, w, h, j) {
    const st = o.stories()[j], L = o.labels(), im = pics[j]; g.fillStyle = '#001B3D'; g.fillRect(0, 0, w, h); if (!st) return;
    const ar = rtl() && st.ar, txt = ar ? st.ar : st.text, pw = im ? Math.round(h * im.naturalWidth / im.naturalHeight) : Math.round(h * 0.8);
    if (im) { g.save(); g.globalAlpha = 0.32; try { g.filter = 'blur(26px)'; } catch (e) {} cover(g, im, -40, -40, w + 80, h + 80); g.restore(); g.fillStyle = 'rgba(0,20,45,.5)'; g.fillRect(0, 0, w, h); cover(g, im, 0, 0, pw, h); }
    else { g.fillStyle = '#002856'; g.fillRect(0, 0, pw, h); drawPlus(g, pw / 2 - 190, h / 2 - 190, 380, '#00AEAC'); }
    if (!im) playBadge(g, 70, 70, 36);
    const x0 = pw + 56, tw = w - x0 - 56;
    g.fillStyle = '#7FE0DE'; g.textBaseline = 'top'; g.direction = rtl() ? 'rtl' : 'ltr'; g.textAlign = 'left'; font(g, 30, 600, true); g.fillText(rtl() ? L.nowShowing : String(L.nowShowing).toUpperCase(), x0, 56, tw);
    g.fillStyle = '#FFFFFF'; g.direction = ar ? 'rtl' : 'ltr'; g.textAlign = 'start'; storyFont(g, 58, ar); const n = wrap(g, txt, ar ? w - 56 : x0, 130, tw, 72, 5);
    if (st.more && !ar && n < 5) { g.fillStyle = '#C9D6EA'; g.font = '500 32px "IBM Plex Sans", system-ui, sans-serif'; wrap(g, st.more, x0, 150 + n * 72, tw, 44, Math.max(1, Math.min(4, 6 - n))); }
    const N = o.stories().length; for (let k = 0; k < N; k++) { g.fillStyle = k === j ? '#00AEAC' : 'rgba(255,255,255,.3)'; g.beginPath(); g.arc(x0 + 12 + k * 30, h - 56, k === j ? 9 : 7, 0, 7); g.fill(); }
    g.fillStyle = '#FFFFFF'; g.direction = 'ltr'; g.textAlign = 'right'; g.font = '600 26px "IBM Plex Mono", monospace'; g.textBaseline = 'middle'; g.fillText('@yplusmedia', w - 56, h - 56);
  }
  const ledG = new THREE.Group(); ledG.position.set(LED.x, 0, LED.z - 0.02); ledG.rotation.y = Math.PI; scene.add(ledG);
  box(3.9, 2.06, 0.1, darkM, 0, 2.36, 0.05, ledG).castShadow = false;
  const ledA = canvasTex(1280, 640, (g, w, h) => drawSlide(g, w, h, LED.cur)), ledB = canvasTex(1280, 640, (g, w, h) => drawSlide(g, w, h, LED.i));
  const ledMA = flat(0xffffff, { map: ledA.tex }), ledMB = flat(0xffffff, { map: ledB.tex, transparent: true, opacity: 0 });
  const ledP = plane(3.76, 1.88, ledMA, 0, 2.36, 0.102, 0, ledG); plane(3.76, 1.88, ledMB, 0, 2.36, 0.104, 0, ledG); ledP.userData.led = 1; clickable.push(ledP);
  const ledBar = plane(3.76, 0.035, flat(TEAL), 0, 1.44, 0.106, 0, ledG);
  const ledGlow = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.6), flat(0x9FD8E8, { transparent: true, opacity: 0.16, depthWrite: false })); ledGlow.rotation.x = -Math.PI / 2; ledGlow.position.set(LED.x, 0.011, LED.z - 1.9); scene.add(ledGlow);
  redraw.push(() => { ledA.paint(); ledB.paint(); });
  function stepLed(dt) {
    const N = (o.stories() || []).length; if (N < 2) return; LED.t += dt;
    if (LED.fade < 1) { LED.fade = Math.min(1, LED.fade + dt / 0.7); ledMB.opacity = LED.fade; if (LED.fade >= 1) { LED.cur = LED.i; ledA.paint(); ledMB.opacity = 0; } }
    else if (LED.t > 7) { LED.t = 0; LED.i = (LED.cur + 1) % N; ledB.paint(); LED.fade = 0; }
    const k = Math.min(1, LED.t / 7); ledBar.scale.x = Math.max(0.001, k); ledBar.position.x = -1.88 * (1 - k);
    ledGlow.material.opacity = 0.13 + Math.sin(LED.t * 1.7) * 0.03;
  }

  /* a line from one of the stories, lettered straight onto the wall by the doors */
  const quoteT = canvasTex(1536, 768, (g, w, h) => {
    const Q = o.quote(); if (!Q) return; const ar = rtl() && Q.ar, txt = ar ? Q.ar : Q.text;
    g.fillStyle = '#00AEAC'; g.font = '700 300px Georgia, serif'; g.textBaseline = 'top'; g.textAlign = 'left'; g.fillText('“', 40, -10);
    g.fillStyle = '#002856'; g.direction = ar ? 'rtl' : 'ltr'; g.textAlign = 'start'; storyFont(g, 104, ar); const n = wrap(g, txt, ar ? w - 60 : 60, 210, w - 120, 124, 4);
    g.fillStyle = '#00807E'; g.direction = rtl() ? 'rtl' : 'ltr'; font(g, 40, 600); g.textAlign = 'start'; g.fillText(o.labels().quoteBy + '  ▸', rtl() ? w - 60 : 60, 240 + n * 124, w - 120);
  }); redraw.push(quoteT.paint);
  const quoteP = plane(4.3, 2.15, flat(0xffffff, { map: quoteT.tex, transparent: true }), HALL.x0 + 0.03, 2.55, -4.05, Math.PI / 2); quoteP.userData.story = (o.quote() || {}).story || 0; clickable.push(quoteP);
  pool([HALL.x0, -4.05, Math.PI / 2], 5.6, 3.8, 2.6);
  if (((o.stories() || [])[quoteP.userData.story] || {}).img) hang([HALL.x0, -6.75, Math.PI / 2], quoteP.userData.story);

  /* the numbers, with their sources, as Y+ published them */
  const numT = canvasTex(1280, 900, (g, w, h) => {
    const NUM = o.numbers() || [], L = o.labels(), R = rtl(), x0 = R ? w - 70 : 70;
    g.fillStyle = '#002856'; g.fillRect(0, 0, w, h); drawPlus(g, R ? -120 : w - 420, -90, 520, 'rgba(0,174,172,.22)');
    g.direction = R ? 'rtl' : 'ltr'; g.textAlign = 'start'; g.textBaseline = 'top';
    g.fillStyle = '#7FE0DE'; font(g, 36, 600, true); g.fillText(R ? L.numbersTitle : String(L.numbersTitle).toUpperCase(), x0, 64, w - 140);
    let y = 150; NUM.slice(0, 2).forEach((nu) => {
      g.fillStyle = '#00AEAC'; g.font = '700 150px "IBM Plex Sans", system-ui, sans-serif'; g.fillText(nu.n, x0, y, w - 140);
      g.fillStyle = '#FFFFFF'; font(g, 42, 600); const n = wrap(g, nu.text, x0, y + 168, w - 140, 54, 2);
      g.fillStyle = '#9FB4D2'; font(g, 26, 500); wrap(g, nu.src, x0, y + 180 + n * 54, w - 140, 34, 1); y += 372;
    });
  }); redraw.push(numT.paint);
  box(2.5, 1.76, 0.05, navyM, -0.5, 2.25, HALL.z0 + 0.03).castShadow = false;
  const numP = plane(2.5, 1.76, flat(0xffffff, { map: numT.tex }), -0.5, 2.25, HALL.z0 + 0.062, 0); numP.userData.story = (o.numbers() || [{}])[0].story || 0; clickable.push(numP);
  pool([-0.5, HALL.z0, 0], 3.8, 3.2, 2.5);

  /* the sticker wall: visitors put their plus under what they will do next */
  const PLEDGE = { x: 8.45, z: HALL.z0, spot: { x: 8.45, z: -4.7, yaw: 0 } };
  const pledgeT = canvasTex(1150, 800, (g, w, h) => {
    const P = o.pledge(), R = rtl(), n = P.opts.length, cw = (w - 80) / n;
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h); g.fillStyle = '#00AEAC'; g.fillRect(0, 0, w, 14);
    g.direction = R ? 'rtl' : 'ltr'; g.textAlign = 'start'; g.textBaseline = 'top'; g.fillStyle = '#002856'; font(g, 66, 700); g.fillText(P.title, R ? w - 50 : 50, 50, w - 100);
    g.fillStyle = '#5A6577'; font(g, 30, 500); g.fillText(P.sub, R ? w - 50 : 50, 136, w - 100);
    P.opts.forEach((op, k) => {
      const col = R ? n - 1 - k : k, x = 40 + col * cw;
      g.fillStyle = k % 2 ? '#F6F4EF' : '#F0EEE8'; g.fillRect(x + 6, 200, cw - 12, h - 240);
      g.strokeStyle = '#CFC9BC'; g.lineWidth = 3; g.setLineDash([8, 8]);
      [[0.3, 290], [0.68, 372], [0.4, 462]].forEach((d, m) => { if (!(P.mine === k && m === 1)) { g.beginPath(); g.arc(x + cw * d[0], d[1], 34, 0, 7); g.stroke(); } }); g.setLineDash([]);
      if (P.mine === k) { g.save(); g.translate(x + cw * 0.68, 372); g.rotate(-0.16); drawPlus(g, -52, -52, 104, '#00AEAC'); g.restore(); }
      g.fillStyle = '#002856'; g.textAlign = 'center'; g.direction = R ? 'rtl' : 'ltr'; font(g, 34, 700); g.textBaseline = 'top'; wrap(g, op, x + cw / 2, 548, cw - 26, 42, 5);
    });
  }); redraw.push(pledgeT.paint);
  box(2.4, 1.72, 0.06, mat(0xC9CED6, { metalness: 0.4, roughness: 0.5 }), PLEDGE.x, 2.05, HALL.z0 + 0.035).castShadow = false;
  const pledgeP = plane(2.3, 1.6, flat(0xffffff, { map: pledgeT.tex }), PLEDGE.x, 2.05, HALL.z0 + 0.07, 0); pledgeP.userData.poi = 'pledge'; clickable.push(pledgeP);
  pool([PLEDGE.x, HALL.z0, 0], 3.6, 3.2, 2.4);
  const pledgeRug = new THREE.Mesh(new THREE.CircleGeometry(1.0, 32), flat(TEAL, { transparent: true, opacity: 0.16, depthWrite: false })); pledgeRug.rotation.x = -Math.PI / 2; pledgeRug.position.set(PLEDGE.spot.x, 0.013, PLEDGE.spot.z); pledgeRug.userData.poi = 'pledge'; scene.add(pledgeRug); clickable.push(pledgeRug);

  /* standing tables where people talk, and plants */
  const TABLES = [[3.0, 3.9], [0.4, -4.2]];
  TABLES.forEach((p) => {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 24), whiteM); top.position.set(p[0], 1.08, p[1]); top.castShadow = true; scene.add(top);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.06, 10), mat(0x9AA3AF, { metalness: 0.5, roughness: 0.4 })); post.position.set(p[0], 0.53, p[1]); scene.add(post);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.03, 20), mat(0x9AA3AF, { metalness: 0.5, roughness: 0.4 })); base.position.set(p[0], 0.015, p[1]); scene.add(base);
    [[0.12, 0.1], [-0.15, -0.05]].forEach((c) => { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.09, 10), mat(0xF7F3EA)); cup.position.set(p[0] + c[0], 1.145, p[1] + c[1]); scene.add(cup); });
    obstacles.push({ x: p[0], z: p[1], r: 0.6 });
  });
  [[-13.2, 6.7], [13.2, 6.7], [13.2, -6.7]].forEach((p) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.5, 16), mat(0xC8734A)); pot.position.set(p[0], 0.25, p[1]); pot.castShadow = true; scene.add(pot);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.1, 8), mat(0x5B4A36)); tr.position.set(p[0], 1.05, p[1]); scene.add(tr);
    [[0, 1.85, 0, 0.5], [0.25, 1.6, 0.1, 0.33], [-0.22, 1.65, -0.12, 0.3]].forEach((b) => { const l = new THREE.Mesh(new THREE.SphereGeometry(b[3], 14, 10), mat(0x7FA677)); l.position.set(p[0] + b[0], b[1], p[1] + b[2]); l.castShadow = true; scene.add(l); });
    obstacles.push({ x: p[0], z: p[1], r: 0.55 });
  });

  /* ---------- attendees ---------- */
  const LOOKS = [
    { skin: SKIN[1], hair: HAIRC[1], style: 'short', top: 0xDDE5EE, bottom: 0x39465A },
    { skin: SKIN[2], style: 'hijab', scarf: 0xC9B8E0, top: 0x5B6E8C, bottom: 0x4A5A75, dress: true },
    { skin: SKIN[0], hair: HAIRC[2], style: 'long', top: 0xD9A441, bottom: 0x3D5A80, sleeve: 'short' },
    { skin: SKIN[3], hair: HAIRC[4], style: 'short', top: 0x6B705C, bottom: 0x33363D },
    { skin: SKIN[1], style: 'hijab', scarf: 0xF2E8DC, top: 0xB5838D, bottom: 0x4A4E69 },
    { skin: SKIN[2], hair: HAIRC[0], style: 'bun', top: 0x84A59D, bottom: 0x2F3E46, dress: true },
    { skin: SKIN[2], hair: HAIRC[0], style: 'short', top: 0xF4ECDD, bottom: 0x264653, neck: 0xF7F7F2 },
    { skin: SKIN[4], hair: HAIRC[3], style: 'short', top: 0x9C6644, bottom: 0x2B2D42, sleeve: 'short' },
    { skin: SKIN[0], hair: HAIRC[2], style: 'long', top: 0xE5989B, bottom: 0x355070 },
    { skin: SKIN[3], hair: HAIRC[0], style: 'bald', top: 0x457B9D, bottom: 0x1D3557 },
    { skin: SKIN[1], style: 'hijab', scarf: 0x2F3E46, top: 0xE9C46A, bottom: 0x5B4A36, dress: true }
  ];
  const WAY = [[-8.5, -3.3], [-9, -1], [-2.6, 1.2], [1.6, 1.4], [3.4, -1.4], [7.4, -3.2], [8.2, 1.3], [11.8, 3.2], [0, -1.6], [5.6, 1.4], [-5.5, 0.8], [9.4, -0.6], [-0.5, -5.4], [-6.5, 5.2], [5, 5.3], [-3.3, -5.6], [2.4, 5.6], [7.4, 5.6]];
  const FREE = WAY.filter((w) => ST.every((s) => Math.hypot(s.spot[0] - w[0], s.spot[1] - w[1]) > 2.5 && Math.hypot(s.guide[0] - w[0], s.guide[1] - w[1]) > 1.5) && TABLES.every((t) => Math.hypot(t[0] - w[0], t[1] - w[1]) > 1.6));
  const NPC = LOOKS.slice(0, 6).map((c, j) => { const p = person(Object.assign({ h: 0.93 + (j * 37 % 9) / 100 }, c)); const w = FREE[(j * 3 + 1) % FREE.length]; p.g.position.set(w[0], 0, w[1]); p.to = null; p.wait = Math.random() * 5; p.speed = 0.7 + Math.random() * 0.3; return p; });
  /* people standing at the tables, talking */
  const TALK = [];
  [[TABLES[0], [6, 7]], [TABLES[1], [8, 9, 10]]].forEach((grp) => {
    const tb = grp[0], n = grp[1].length;
    grp[1].forEach((li, k) => { const a = k / n * Math.PI * 2 + 0.6, x = tb[0] + Math.cos(a) * 0.95, z = tb[1] + Math.sin(a) * 0.95; const p = person(Object.assign({ h: 0.93 + (li * 29 % 9) / 100 }, LOOKS[li])); p.g.position.set(x, 0, z); p.g.rotation.y = faceTo([x, z], tb); p.talk = 1; p.ph = k * 2.1; TALK.push(p); obstacles.push({ x, z, r: 0.45 }); });
  });
  function lookTarget(x, z) {
    let best = null, bd = 1e9; ST.forEach((s) => { if (!s.screen) return; const d = Math.hypot(s.screen[0] - x, s.screen[1] - z); if (d < bd) { bd = d; best = s.screen; } });
    WIN.forEach((w) => { const d = Math.hypot(w[0] - x, w[1] - z); if (d < bd) { bd = d; best = [w[0], w[1]]; } }); return best;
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

  /* ---------- five plus signs hidden round the hall, for visitors who look closely ---------- */
  const plusShape = new THREE.Shape();
  [[59.8, 14], [81.8, 14], [70.8, 40.5], [97.5, 40.5], [86.5, 59.5], [59.9, 59.5], [44.6, 86], [22.6, 86], [37.9, 59.5], [2.5, 59.5], [13.5, 40.5], [48.9, 40.5]].forEach((p, i) => { const x = (p[0] - 50) / 100, y = (50 - p[1]) / 100; if (i) plusShape.lineTo(x, y); else plusShape.moveTo(x, y); });
  const plusGeo = new THREE.ExtrudeGeometry(plusShape, { depth: 0.2, bevelEnabled: false }); plusGeo.translate(0, 0, -0.1);
  const HIDDEN = [[-8.75, 1.34, 3.6], [-11.35, 0.8, -2.75], [3.0, 1.42, 3.9], [13.25, 1.5, -5.9], [-0.5, 3.72, 5.4]].map((p, id) => {
    const m = new THREE.Mesh(plusGeo, new THREE.MeshStandardMaterial({ color: TEAL, emissive: TEAL, emissiveIntensity: 0.55, roughness: 0.4 })); m.position.set(p[0], p[1], p[2]); m.scale.setScalar(0.27); m.userData.plus = id; scene.add(m); clickable.push(m);
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.2, 28), flat(TEAL, { transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide })); halo.position.copy(m.position); scene.add(halo);
    return { m, halo, id, y: p[1], gone: false, fly: 0 };
  });
  function syncPlus() { const f = o.found ? o.found() : []; HIDDEN.forEach((hd) => { const g = f.indexOf(hd.id) > -1; if (g !== hd.gone && !hd.fly) { hd.gone = g; hd.m.visible = hd.halo.visible = !g; if (!g) { hd.m.scale.setScalar(0.27); hd.m.position.y = hd.y; } } }); }
  function takePlus(hd) { if (hd.gone || hd.fly) return; hd.fly = 0.001; hd.halo.visible = false; burst(hd.m.position.x, hd.m.position.y, hd.m.position.z, 40); if (o.onPlus) o.onPlus(hd.id); }

  /* confetti, and people clapping, when something is earned */
  const CN = 220, cPos = new Float32Array(CN * 3), cCol = new Float32Array(CN * 3), cVel = new Float32Array(CN * 3), cLife = new Float32Array(CN); let cNext = 0, cLive = 0;
  const cGeo = new THREE.BufferGeometry(); cGeo.setAttribute('position', new THREE.BufferAttribute(cPos, 3)); cGeo.setAttribute('color', new THREE.BufferAttribute(cCol, 3));
  for (let i = 0; i < CN; i++) cPos[i * 3 + 1] = -50;
  const confetti = new THREE.Points(cGeo, new THREE.PointsMaterial({ size: 0.085, vertexColors: true, sizeAttenuation: true })); confetti.frustumCulled = false; scene.add(confetti);
  const CCOL = [0x00AEAC, 0x002856, 0xE2A21A, 0xD1456F, 0x5E9A4A, 0x1E4FB8, 0xFFFFFF].map((c) => new THREE.Color(c));
  function burst(x, y, z, n) {
    if (o.calm) return;
    for (let k = 0; k < n; k++) { const i = cNext; cNext = (cNext + 1) % CN; const a = Math.random() * 6.283, sp = 0.6 + Math.random() * 2.2, c = CCOL[(Math.random() * CCOL.length) | 0];
      cPos[i * 3] = x; cPos[i * 3 + 1] = y; cPos[i * 3 + 2] = z; cVel[i * 3] = Math.cos(a) * sp; cVel[i * 3 + 1] = 1.2 + Math.random() * 3.2; cVel[i * 3 + 2] = Math.sin(a) * sp; cLife[i] = 1.6 + Math.random() * 1.4; cCol[i * 3] = c.r; cCol[i * 3 + 1] = c.g; cCol[i * 3 + 2] = c.b; }
    cLive = 3.2; cGeo.attributes.color.needsUpdate = true;
  }
  function stepConfetti(dt) {
    if (cLive <= 0) return; cLive -= dt;
    for (let i = 0; i < CN; i++) { if (cLife[i] <= 0) continue; cLife[i] -= dt; cVel[i * 3 + 1] -= 5.2 * dt; cVel[i * 3] *= 0.985; cVel[i * 3 + 2] *= 0.985; cPos[i * 3] += cVel[i * 3] * dt; cPos[i * 3 + 1] += cVel[i * 3 + 1] * dt; cPos[i * 3 + 2] += cVel[i * 3 + 2] * dt; if (cLife[i] <= 0 || cPos[i * 3 + 1] < 0.02) { cLife[i] = 0; cPos[i * 3 + 1] = -50; } }
    cGeo.attributes.position.needsUpdate = true;
  }
  function celebrate() {
    const fx = me.x - Math.sin(me.yaw) * 2.4, fz = me.z - Math.cos(me.yaw) * 2.4; burst(fx, 2.7, fz, 110);
    guides.concat(TALK, NPC).forEach((p) => { if (Math.hypot(p.g.position.x - me.x, p.g.position.z - me.z) < 9 && !p.to) p.clap = 2.6 + Math.random() * 0.6; });
  }
  function clapPose(p, dt, T) {
    if (!(p.clap > 0)) return false; p.clap -= dt; const k = 0.3 + Math.abs(Math.sin(T * 13 + p.t)) * 0.24;
    p.armL.rotation.x = p.armR.rotation.x = -1.2; p.armL.rotation.z = k; p.armR.rotation.z = -k;
    if (p.clap <= 0) { p.armL.rotation.z = p.armL.userData.rest; p.armR.rotation.z = p.armR.userData.rest; p.armL.rotation.x = p.armR.rotation.x = 0; }
    return true;
  }

  /* where a click on the floor will take you */
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), flat(TEAL, { transparent: true, opacity: 0.9, depthWrite: false })); mark.rotation.x = -Math.PI / 2; mark.position.y = 0.02; mark.visible = false; scene.add(mark);

  /* ---------- the visitor ---------- */
  const me = { x: ST[0].spot[0], z: ST[0].spot[1], yaw: ST[0].yaw, pitch: -0.02, target: null, going: null, turnTo: null, bob: 0, dist: 0 };
  const keys = {}; let active = false, paused = false, running = true, near = -2, impulse = 0;
  function resolve(p) {
    p.x = Math.max(HALL.x0 + 0.7, Math.min(HALL.x1 - 0.7, p.x)); p.z = Math.max(HALL.z0 + 0.7, Math.min(HALL.z1 - 0.7, p.z));
    for (let i = 0; i < obstacles.length; i++) { const c = obstacles[i], dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d < c.r) { const k = c.r / (d || 0.001); p.x = c.x + dx * k; p.z = c.z + dz * k; } }
  }
  function goTo(i, open) { const s = ST[i]; if (!s) return; active = true; me.target = { x: s.spot[0], z: s.spot[1] }; me.going = { i, open: !!open }; me.turnTo = null; me.stuck = 0; mark.visible = false; }
  function goYaw() { const g = me.going; return g.yaw != null ? g.yaw : g.i >= 0 ? ST[g.i].yaw : me.yaw; }
  function walkTo(p, cb) { const q = { x: p.x, z: p.z }; resolve(q); active = true; me.target = q; me.going = { i: -1, yaw: p.yaw, cb }; me.turnTo = null; me.stuck = 0; mark.visible = false; }
  /* the tour: the host from the door walks ahead and waits beside each stop */
  let speak = null; const host = () => guides[0];
  function lead(p) { const h = host(), f = [-Math.sin(p.yaw), -Math.cos(p.yaw)], r = [Math.cos(p.yaw), -Math.sin(p.yaw)], q = { x: p.x + f[0] * 2.0 - r[0] * 1.6, z: p.z + f[1] * 2.0 - r[1] * 1.6 }; h.ob.r = 0; resolve(q); h.to = [q.x, q.z]; }
  function leadHome() { const h = host(); h.ob.r = 0; h.to = h.base.slice(); h.goHome = true; }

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
    if (hit && hit.object.userData.plus != null) { const hd = HIDDEN[hit.object.userData.plus]; if (hit.distance < 9) takePlus(hd); return; }
    if (hit && hit.object.userData.led) { if (o.onStory) o.onStory(LED.fade < 1 ? LED.i : LED.cur); return; }
    if (hit && hit.object.userData.poi) { const poi = hit.object.userData.poi; walkTo(PLEDGE.spot, () => { if (o.onPoi) o.onPoi(poi); }); return; }
    if (hit && hit.object.userData.story != null) { if (o.onStory) o.onStory(hit.object.userData.story); return; }
    if (hit) return goTo(hit.object.userData.station, !!ST[hit.object.userData.station].screen || !!ST[hit.object.userData.station].desk);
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
        if (d < 0.08) { me.target = null; mark.visible = false; if (me.going) me.turnTo = goYaw(); }
        else {
          const sp = Math.min(d, (d > 1.2 ? 4.6 : 2.2 + d * 2) * dt); p.x += dx / d * sp; p.z += dz / d * sp;
          if (!drag) { let dy = Math.atan2(-dx, -dz) - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); if (d > 1) me.yaw += dy * Math.min(1, dt * 3.2); }
        }
      }
      resolve(p); moving = Math.hypot(p.x - me.x, p.z - me.z); me.x = p.x; me.z = p.z;
      if (me.target && moving < 0.0005) { if (!me.going) { me.target = null; mark.visible = false; } else if ((me.stuck = (me.stuck || 0) + dt) > 0.7) { me.target = null; me.turnTo = goYaw(); } } else me.stuck = 0;      /* blocked by something */
      if (me.turnTo != null) {
        let dy = me.turnTo - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); me.yaw += dy * Math.min(1, dt * 5); me.pitch += (0.02 - me.pitch) * Math.min(1, dt * 5);
        if (Math.abs(dy) < 0.03) { me.turnTo = null; const g = me.going; me.going = null; if (g) { if (g.cb) g.cb(); else if (g.i >= 0) o.onArrive(g.i, g.open); } }
      }
      if (moving > 0.001) { me.bob += moving * 2.6; me.dist += moving; if (me.dist > 0.78) { me.dist = 0; o.onStep(); } }
    }
    camera.position.set(me.x, EYE + (moving > 0.001 && !o.calm ? Math.sin(me.bob) * 0.032 : 0), me.z);
    camera.rotation.set(0, 0, 0); camera.rotateY(me.yaw); camera.rotateX(me.pitch);

    /* which station is the visitor standing at */
    let n = -1, nd = 2.3; if (active) ST.forEach((s, i) => { const d = Math.hypot(s.spot[0] - me.x, s.spot[1] - me.z); if (d < nd) { nd = d; n = i; } });
    if (n !== near) { near = n; if (n >= 0 && guides[n]) guides[n].wave = 2.2; o.onNear(n); }

    guides.forEach((g) => {
      if (g.to) {                                  /* the host, leading the tour */
        const dx = g.to[0] - g.g.position.x, dz = g.to[1] - g.g.position.z, d = Math.hypot(dx, dz);
        if (d < 0.1) { g.to = null; g.ob.x = g.g.position.x; g.ob.z = g.g.position.z; g.ob.r = 0.45; if (g.goHome) { g.goHome = false; g.ob.r = 0.55; } else g.wave = 1.6; }
        else { const sp = Math.min(d, 3.4 * dt); g.g.position.x += dx / d * sp; g.g.position.z += dz / d * sp; let df = Math.atan2(dx, dz) - g.g.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); g.g.rotation.y += df * Math.min(1, dt * 8); walkPose(g, 3, dt); return; }
      }
      const d = Math.hypot(g.g.position.x - me.x, g.g.position.z - me.z);
      const want = d < 5.5 && active ? Math.atan2(me.x - g.g.position.x, me.z - g.g.position.z) : g.home;
      let df = want - g.g.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); g.g.rotation.y += df * Math.min(1, dt * 3);
      walkPose(g, 0, dt); if (clapPose(g, dt, T)) return;
      if (g.wave > 0) { g.wave -= dt; g.armR.rotation.z = 2.55 + Math.sin(T * 10) * 0.28; g.armR.rotation.x = 0; } else if (g.wave !== 0) { g.wave = 0; g.armR.rotation.z = g.armR.userData.rest; }
    });
    NPC.forEach((p) => { stepNpc(p, dt); clapPose(p, dt, T); });
    TALK.forEach((p) => { walkPose(p, 0, dt); if (clapPose(p, dt, T)) return; const k = Math.max(0, Math.sin(T * 0.7 + p.ph)); p.armR.rotation.x = -k * (0.7 + Math.sin(T * 5 + p.ph) * 0.18); p.armL.rotation.x = -Math.max(0, Math.sin(T * 0.5 + p.ph + 2)) * 0.35; });
    stepLed(dt); stepConfetti(dt);
    HIDDEN.forEach((hd) => {
      if (hd.gone) return;
      if (hd.fly) { hd.fly += dt; const k = hd.fly / 0.7; hd.m.position.y = hd.y + k * 0.9; hd.m.rotation.y += dt * 16; hd.m.scale.setScalar(0.27 * Math.max(0.01, 1 - k * k)); if (k >= 1) { hd.fly = 0; hd.gone = true; hd.m.visible = false; } return; }
      hd.m.rotation.y = o.calm ? 0.5 : T * 1.3 + hd.id; hd.m.position.y = hd.y + (o.calm ? 0 : Math.sin(T * 1.8 + hd.id * 2) * 0.05);
      hd.halo.position.y = hd.m.position.y; hd.halo.quaternion.copy(camera.quaternion); const hs = 1 + ((T * 0.6 + hd.id * 0.37) % 1) * 0.9; hd.halo.scale.setScalar(hs); hd.halo.material.opacity = 0.5 * (1 - (hs - 1) / 0.9);
      if (active && hd.y < 2.4 && Math.hypot(hd.m.position.x - me.x, hd.m.position.z - me.z) < 1.5) takePlus(hd);
    });
    ST.forEach((s, i) => { if (s.ring) { const k = 1 + Math.sin(T * 2 + i) * 0.035; s.ring.scale.set(k, k, 1); s.ring.material.opacity = i === near ? 1 : 0.55; s.cone.material.opacity = i === near ? 0.12 : 0.05; } });
    if (mark.visible) { const k = 1 + Math.sin(T * 7) * 0.12; mark.scale.set(k, k, 1); }

    /* the guide's speech bubble follows the guide on screen */
    if (o.bubble) {
      const g = paused ? null : speak != null ? guides[speak] : near >= 0 ? guides[near] : null; let show = false;
      if (g) { v3.set(g.g.position.x, 1.98, g.g.position.z).project(camera); if (v3.z < 1 && v3.z > -1) { const r = o.canvas.getBoundingClientRect(); const bx = r.left + (v3.x * 0.5 + 0.5) * r.width, by = r.top + (-v3.y * 0.5 + 0.5) * r.height; if (bx > -50 && bx < r.width + 50) { o.bubble.style.transform = 'translate(' + Math.round(Math.max(150, Math.min(r.width - 150, bx))) + 'px,' + Math.round(Math.max(r.top + 150, by)) + 'px)'; show = true; } } }
      if (o.bubble.hidden === show) o.bubble.hidden = !show;
    }
    renderer.render(scene, camera);
  }
  frame();
  const refresh = () => { redraw.forEach((f) => f()); syncPlus(); };
  loadPics(); syncPlus();
  logo.onload = () => { logoOk = true; refresh(); }; if (o.logo) logo.src = o.logo;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { refresh(); setTimeout(refresh, 1200); });

  return {
    goTo, refresh, resize, walkTo, lead, leadHome, celebrate,
    speak(i) { speak = i; },
    pose() { return { x: me.x, z: me.z, yaw: me.yaw }; },
    teleport(x, z, yaw, pitch) { me.x = x; me.z = z; me.yaw = yaw; me.pitch = pitch || 0; me.target = null; me.going = null; me.turnTo = null; },
    spots: { pledge: PLEDGE.spot, led: { x: LED.x, z: 3.3, yaw: Math.PI }, photos: { x: -3.3, z: -4.3, yaw: 0 }, numbers: { x: -0.5, z: -3.9, yaw: 0 }, quote: { x: -9.6, z: -4.5, yaw: Math.PI / 2 } },
    enter() { active = true; },
    reset() { speak = null; const h0 = host(); h0.to = null; h0.goHome = false; h0.g.position.set(h0.base[0], 0, h0.base[1]); h0.ob.x = h0.base[0]; h0.ob.z = h0.base[1]; h0.ob.r = 0.55; active = false; paused = false; me.x = ST[0].spot[0]; me.z = ST[0].spot[1]; me.yaw = ST[0].yaw; me.pitch = -0.02; me.target = null; me.going = null; me.turnTo = null; near = -2; },
    setPaused(v) { paused = !!v; for (const k in keys) keys[k] = false; drag = null; },
    setRunning(v) { running = !!v; if (running) clock.getDelta(); },
    near() { return near; },
    debug() { return { x: +me.x.toFixed(2), z: +me.z.toFixed(2), yaw: +me.yaw.toFixed(2), near, active, paused, free: FREE.length }; }
  };
}

window.CP_HALL3D = { create, supported, layout: { HALL, ST } };
window.dispatchEvent(new Event('cp-hall3d-ready'));
})();

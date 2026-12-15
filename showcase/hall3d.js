/* The 3D exhibition hall: a room the visitor walks around in first person.
   Four screens stand in the space with a Y+ guide beside each, other
   attendees wander, and the page (index.html) opens its panels when the
   visitor steps up to a screen. Uses three.js (vendor/three.min.js, MIT licence),
   loaded as an ordinary script before this one. */
(function () {
'use strict';
const THREE = window.THREE;
if (!THREE) { window.CP_HALL3D_FAILED = 'three.js did not load'; window.dispatchEvent(new Event('cp-hall3d-failed')); return; }

const PLUS = 'M59.8 14h22L70.8 40.5h26.7l-11 19H59.9L44.6 86h-22l15.3-26.5H2.5l11-19h35.4z';
const HALL = { x0: -14, x1: 14, z0: -7.5, z1: 7.5, h: 5.2 };
const NAVY = 0x002856, TEAL = 0x00AEAC, CREAM = 0xF3EFE6;
const EYE = 1.62;

/* Where everything stands. Index 0 is the entrance, 1 to 4 the rooms, 5 the exit.
   yaw: 0 looks toward -z, PI toward +z, -PI/2 toward +x. */
const ST = [
  { spot: [-12.6, 0], yaw: -Math.PI / 2, guide: [-8.4, 2.0] },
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

  /* ---------- helpers ---------- */
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const paint = () => { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); draw(g, w, h); tex.needsUpdate = true; };
    paint(); return { tex, paint };
  }
  function mat(color, extra) { return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.92, metalness: 0 }, extra || {})); }
  function box(w, h, d, m, x, y, z, parent) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; (parent || scene).add(b); return b; }
  function font(g, px, weight, mono) {
    const ar = o.lang() === 'ar';
    g.font = (weight || 600) + ' ' + px + 'px ' + (mono && !ar ? '"IBM Plex Mono", monospace' : (ar ? '"IBM Plex Sans Arabic", ' : '') + '"IBM Plex Sans", system-ui, sans-serif');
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

  /* ---------- light ---------- */
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe6dfd0, 1.9)); scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.7); sun.position.set(-6, 12, 9); sun.castShadow = !mobile;
  sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -18; sc.right = 18; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 40; sun.shadow.bias = -0.0006; sun.shadow.radius = 4;
  scene.add(sun);

  /* ---------- the room ---------- */
  const W = HALL.x1 - HALL.x0, D = HALL.z1 - HALL.z0;
  const floorTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#E4DCCB'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,40,86,.10)'; g.lineWidth = 3;
    for (let i = -1; i < 3; i++) { g.beginPath(); g.moveTo(i * 256, h); g.lineTo(i * 256 + h * 0.577, 0); g.stroke(); }
    g.strokeStyle = 'rgba(0,40,86,.06)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
  }).tex; floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(W / 4, D / 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(0xffffff, { map: floorTex, roughness: 0.85 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ color: 0xFAF8F3 })); ceil.rotation.x = Math.PI / 2; ceil.position.y = HALL.h; scene.add(ceil);
  const wallM = mat(CREAM);
  function wall(w, x, z, ry) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, HALL.h), wallM); m.position.set(x, HALL.h / 2, z); m.rotation.y = ry; m.receiveShadow = true; scene.add(m); return m; }
  wall(W, 0, HALL.z0, 0); wall(W, 0, HALL.z1, Math.PI); wall(D, HALL.x1, 0, -Math.PI / 2); wall(D, HALL.x0, 0, Math.PI / 2);
  const navyM = mat(NAVY, { roughness: 0.7 });
  box(W, 0.16, 0.06, navyM, 0, 0.08, HALL.z0 + 0.03); box(W, 0.16, 0.06, navyM, 0, 0.08, HALL.z1 - 0.03);
  box(0.06, 0.16, D, navyM, HALL.x0 + 0.03, 0.08, 0); box(0.06, 0.16, D, navyM, HALL.x1 - 0.03, 0.08, 0);
  for (let x = -10.5; x <= 10.5; x += 7) box(0.3, 0.26, D, new THREE.MeshBasicMaterial({ color: 0xECE7DB }), x, HALL.h - 0.13, 0).castShadow = false;

  /* cross-stitch frieze round the walls */
  const frTex = canvasTex(64, 36, (g) => {
    g.fillStyle = '#F3EFE6'; g.fillRect(0, 0, 64, 36);
    for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) {
      const d = Math.abs(x - 8) + Math.abs(y - 4);
      const col = d === 4 ? '#002856' : d === 2 ? '#C8363D' : d === 0 ? '#00AEAC' : ((x === 0 && y >= 3 && y <= 5) || ((x === 1 || x === 15) && y === 4)) ? '#002856' : null;
      if (col) { g.fillStyle = col; g.fillRect(x * 4, y * 4, 4, 4); }
    }
  }).tex; frTex.wrapS = THREE.RepeatWrapping; frTex.magFilter = THREE.NearestFilter;
  function frieze(len, x, z, ry) { const t = frTex.clone(); t.needsUpdate = true; t.repeat.set(len / 0.62, 1); const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.35), new THREE.MeshBasicMaterial({ map: t })); m.position.set(x, 4.25, z); m.rotation.y = ry; scene.add(m); }
  frieze(W, 0, HALL.z0 + 0.01, 0); frieze(W, 0, HALL.z1 - 0.01, Math.PI); frieze(D, HALL.x1 - 0.01, 0, -Math.PI / 2); frieze(D, HALL.x0 + 0.01, 0, Math.PI / 2);

  /* windows: the same drawings as the flat version, morning to night down the hall */
  const WIN = [[-6.5, HALL.z1, Math.PI, 0], [-0.5, HALL.z0, 0, 1], [-11.5, HALL.z0, 0, 2], [5.0, HALL.z1, Math.PI, 3], [11.0, HALL.z0, 0, 4]];
  WIN.forEach((w) => {
    const svg = (o.windows[w[3]] || '').replace('<svg class="win"', '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="572"');
    const img = new Image(); const tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace;
    img.onload = () => { tex.needsUpdate = true; }; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 3.575), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05 }));
    const off = w[2] === 0 ? 0.02 : -0.02; m.position.set(w[0], 2.35, w[1] + off); m.rotation.y = w[2]; scene.add(m);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.4), new THREE.MeshBasicMaterial({ color: w[3] >= 3 ? 0xFFD9A8 : 0xFFF6DA, transparent: true, opacity: 0.22, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.set(w[0], 0.011, w[1] + (w[2] === 0 ? 2.3 : -2.3)); scene.add(glow);
  });

  /* the far wall: the exhibition title */
  const banner = canvasTex(2048, 720, (g, w, h) => {
    drawPlus(g, w - 760, 10, 700, '#00AEAC'); g.globalAlpha = 1;
    g.fillStyle = '#00807E'; font(g, 50, 600, true); g.textBaseline = 'top'; g.direction = 'ltr'; g.textAlign = 'left';
    g.fillText(String(o.banner().eyebrow).toUpperCase(), 60, 90);
    g.fillStyle = '#002856'; g.font = '700 190px "IBM Plex Sans", system-ui, sans-serif'; g.fillText('Communicating', 50, 170);
    g.fillStyle = '#00AEAC'; g.fillText('Palestine', 50, 370);
  }); redraw.push(banner.paint);
  const bn = new THREE.Mesh(new THREE.PlaneGeometry(10.2, 3.6), new THREE.MeshBasicMaterial({ map: banner.tex, transparent: true }));
  bn.position.set(HALL.x1 - 0.03, 2.75, 1.4); bn.rotation.y = -Math.PI / 2; scene.add(bn);
  /* the doors behind the visitor */
  const dr = box(0.08, 3.3, 3.2, navyM, HALL.x0 + 0.05, 1.65, 0); dr.castShadow = false;
  box(0.1, 3.1, 0.05, mat(CREAM), HALL.x0 + 0.1, 1.6, 0).castShadow = false;

  /* ---------- people ---------- */
  function person(body, head, legs) {
    const g = new THREE.Group(), bm = mat(body, { roughness: 0.8 }), hm = mat(head, { roughness: 0.8 }), lm = mat(legs, { roughness: 0.8 });
    const hip = 0.86, p = { g, t: Math.random() * 10 };
    const leg = (x) => { const piv = new THREE.Group(); piv.position.set(x, hip, 0); const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.62, 4, 10), lm); m.position.y = -0.4; m.castShadow = true; piv.add(m); g.add(piv); return piv; };
    p.legL = leg(-0.11); p.legR = leg(0.11);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.23, 0.42, 6, 14), bm); torso.position.y = 1.2; torso.castShadow = true; g.add(torso); p.torso = torso;
    const arm = (x) => { const piv = new THREE.Group(); piv.position.set(x, 1.45, 0); const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.46, 4, 8), bm); m.position.y = -0.3; m.castShadow = true; piv.add(m); g.add(piv); return piv; };
    p.armL = arm(-0.31); p.armR = arm(0.31);
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 14), hm); hd.position.y = 1.78; hd.castShadow = true; g.add(hd);
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: 0x002856, transparent: true, opacity: 0.13, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; g.add(sh);
    g.scale.setScalar(0.93); scene.add(g); return p;
  }
  function walkPose(p, speed, dt) {
    p.t += dt * (speed > 0.05 ? 6.5 : 1.4);
    const a = speed > 0.05 ? Math.sin(p.t) * 0.55 : 0;
    p.legL.rotation.x = a; p.legR.rotation.x = -a;
    if (!p.wave) { p.armL.rotation.x = -a * 0.7; p.armR.rotation.x = a * 0.7; p.armR.rotation.z = 0; }
    p.torso.scale.y = 1 + (speed > 0.05 ? 0 : Math.sin(p.t) * 0.012);
  }

  /* ---------- the four screens ---------- */
  const guides = [];
  function guideAt(i, xz, faceYaw) {
    const p = person(TEAL, NAVY, NAVY); p.g.position.set(xz[0], 0, xz[1]); p.g.rotation.y = faceYaw; p.home = faceYaw; p.wave = 0;
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.02), mat(0xE2A21A)); badge.position.set(0.09, 1.3, 0.235); p.g.add(badge);
    p.g.traverse((m) => { if (m.isMesh) { m.userData.station = i; clickable.push(m); } });
    obstacles.push({ x: xz[0], z: xz[1], r: 0.6 }); guides[i] = p; return p;
  }
  function yawTo(from, to) { return Math.atan2(to[0] - from[0], to[1] - from[1]); }   /* people are modelled facing +z */

  ST.forEach((s, i) => {
    if (s.screen) {
      const room = o.rooms[i - 1], acc = new THREE.Color(room.accent);
      const k = new THREE.Group(); k.position.set(s.screen[0], 0, s.screen[1]); if (s.flip) k.rotation.y = Math.PI; scene.add(k);
      const fr = box(3.36, 2.22, 0.16, navyM, 0, 1.95, 0, k); fr.userData.station = i; clickable.push(fr);
      box(0.24, 0.86, 0.2, navyM, 0, 0.43, 0, k); box(1.7, 0.08, 0.8, navyM, 0, 0.04, 0, k);
      const scr = canvasTex(1024, 648, (g, w, h) => {
        const t = o.text(i), rtl = o.lang() === 'ar', x0 = rtl ? w - 60 : 60;
        g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h); g.fillStyle = room.soft; g.fillRect(0, 0, w, 96);
        g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = 'start'; g.textBaseline = 'middle';
        g.fillStyle = room.accent; g.beginPath(); g.arc(rtl ? w - 70 : 70, 48, 14, 0, 7); g.fill();
        g.fillStyle = '#002856'; font(g, 34, 600, true); g.fillText(rtl ? t.num : String(t.num).toUpperCase(), rtl ? w - 104 : 104, 50);
        g.textBaseline = 'top'; font(g, 86, 700); const n = wrap(g, t.title, x0, 150, w - 300, 96, 2);
        g.fillStyle = '#5A6577'; font(g, 36, 500); g.fillText(t.meta, x0, 170 + n * 96);
        const by = h - 150, bw = 470, bx = rtl ? w - 60 - bw : 60;
        g.fillStyle = t.state === 'none' ? '#00AEAC' : '#F0EEE8'; g.beginPath(); if (g.roundRect) g.roundRect(bx, by, bw, 92, 22); else g.rect(bx, by, bw, 92); g.fill();
        g.fillStyle = '#002856'; font(g, 40, 700); g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = rtl ? 'rtl' : 'ltr'; g.fillText(t.cta, bx + bw / 2, by + 48);
        const px = rtl ? 50 : w - 250, py = h - 250;
        if (t.state === 'done') drawPlus(g, px, py, 200, '#00AEAC');
        else if (t.state === 'tried') drawPlus(g, px, py, 200, room.accent + '33', room.accent, 7);
        else drawPlus(g, px, py, 200, null, '#CFC9BC', 6);
      }); redraw.push(scr.paint);
      const sm = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.96), new THREE.MeshBasicMaterial({ map: scr.tex })); sm.position.set(0, 1.95, 0.085); sm.userData.station = i; k.add(sm); clickable.push(sm);
      /* the mat to stand on, a lamp above it */
      const rug = new THREE.Mesh(new THREE.CircleGeometry(1.45, 40), new THREE.MeshBasicMaterial({ color: acc, transparent: true, opacity: 0.2, depthWrite: false })); rug.rotation.x = -Math.PI / 2; rug.position.set(s.spot[0], 0.013, s.spot[1]); rug.userData.station = i; scene.add(rug); clickable.push(rug);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.53, 48), new THREE.MeshBasicMaterial({ color: acc, transparent: true, opacity: 0.7, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(s.spot[0], 0.014, s.spot[1]); scene.add(ring); s.ring = ring;
      const lampM = mat(NAVY, { roughness: 0.6 });
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.1, 6), lampM); cord.position.set(s.spot[0], HALL.h - 0.55, s.spot[1]); scene.add(cord);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.32, 24, 1, true), new THREE.MeshStandardMaterial({ color: NAVY, side: THREE.DoubleSide, roughness: 0.6, emissive: acc, emissiveIntensity: 0.25 })); shade.position.set(s.spot[0], HALL.h - 1.2, s.spot[1]); scene.add(shade);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.5, 3.9, 32, 1, true), new THREE.MeshBasicMaterial({ color: acc, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })); cone.position.set(s.spot[0], 2.02, s.spot[1]); scene.add(cone); s.cone = cone;
      for (let dx = -1.15; dx <= 1.16; dx += 1.15) obstacles.push({ x: s.screen[0] + dx, z: s.screen[1], r: 0.85 });
      guideAt(i, s.guide, yawTo(s.guide, s.spot));
    } else if (s.desk) {
      box(0.9, 1.0, 2.6, navyM, s.desk[0], 0.5, s.desk[1]); box(1.0, 0.07, 2.8, mat(0xFFFFFF), s.desk[0], 1.035, s.desk[1]);
      const t = canvasTex(256, 256, (g) => { g.fillStyle = '#002856'; g.fillRect(0, 0, 256, 256); drawPlus(g, 38, 38, 180, '#00AEAC'); });
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshBasicMaterial({ map: t.tex })); pl.position.set(s.desk[0] - 0.46, 0.5, s.desk[1]); pl.rotation.y = -Math.PI / 2; pl.userData.station = i; scene.add(pl); clickable.push(pl);
      const rug = new THREE.Mesh(new THREE.CircleGeometry(1.3, 40), new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.18, depthWrite: false })); rug.rotation.x = -Math.PI / 2; rug.position.set(s.spot[0], 0.013, s.spot[1]); rug.userData.station = i; scene.add(rug); clickable.push(rug);
      obstacles.push({ x: s.desk[0], z: s.desk[1], r: 1.25 }, { x: s.desk[0], z: s.desk[1] - 0.9, r: 0.9 }, { x: s.desk[0], z: s.desk[1] + 0.9, r: 0.9 });
      guideAt(i, s.guide, yawTo(s.guide, s.spot));
    } else guideAt(i, s.guide, yawTo(s.guide, s.spot));
  });

  /* a bench and plants, so the room is not empty */
  box(2.2, 0.1, 0.55, navyM, 2.4, 0.46, 0); box(0.1, 0.46, 0.5, navyM, 1.45, 0.23, 0); box(0.1, 0.46, 0.5, navyM, 3.35, 0.23, 0); obstacles.push({ x: 1.8, z: 0, r: 0.75 }, { x: 3.0, z: 0, r: 0.75 });
  [[-13.2, -6.7], [-13.2, 6.7], [13.2, 6.7], [2.6, -6.8], [-3.6, 6.8]].forEach((p) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.5, 16), mat(0xC8734A)); pot.position.set(p[0], 0.25, p[1]); pot.castShadow = true; scene.add(pot);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.1, 8), mat(0x5B4A36)); tr.position.set(p[0], 1.05, p[1]); scene.add(tr);
    [[0, 1.85, 0, 0.5], [0.25, 1.6, 0.1, 0.33], [-0.22, 1.65, -0.12, 0.3]].forEach((b) => { const l = new THREE.Mesh(new THREE.SphereGeometry(b[3], 14, 10), mat(0x7FA677)); l.position.set(p[0] + b[0], b[1], p[1] + b[2]); l.castShadow = true; scene.add(l); });
    obstacles.push({ x: p[0], z: p[1], r: 0.55 });
  });

  /* ---------- other attendees ---------- */
  const WAY = [[-8.5, -3.3], [-4.6, -3.4], [-9, 2.5], [-2.6, 3.4], [1.6, 3.3], [3.4, -3.4], [7.4, -3.2], [8.2, 3.3], [11.8, 3.2], [0, -1.6], [5.6, 1.4], [-5.5, 0.8], [9.4, -0.6], [-11.8, 3.6], [-0.5, -5.4], [-6.5, 5.2], [5, 5.3]];
  const FREE = WAY.filter((w) => ST.every((s) => Math.hypot(s.spot[0] - w[0], s.spot[1] - w[1]) > 2.5 && Math.hypot(s.guide[0] - w[0], s.guide[1] - w[1]) > 1.5));
  const NPC = [[0xB4BECC, 0x8E9AAD], [0xC9B8A6, 0xA18F7C], [0xA7C7C4, 0x7FA5A1], [0xD3B8B0, 0xAA8C83], [0xB9C5A8, 0x8F9D7C], [0xC7C2D6, 0x9A94AD], [0xB4BECC, 0x6F7F96]].map((c, j) => {
    const p = person(c[0], c[1], c[1]); const w = FREE[(j * 3 + 1) % FREE.length]; p.g.position.set(w[0], 0, w[1]); p.to = null; p.wait = Math.random() * 5; p.speed = 0.75 + Math.random() * 0.35; return p;
  });
  function lookTarget(x, z) {
    let best = null, bd = 1e9; ST.forEach((s) => { if (!s.screen) return; const d = Math.hypot(s.screen[0] - x, s.screen[1] - z); if (d < bd) { bd = d; best = s.screen; } });
    WIN.forEach((w) => { const d = Math.hypot(w[0] - x, w[1] - z); if (d < bd) { bd = d; best = [w[0], w[1]]; } }); return best;
  }
  function stepNpc(p, dt) {
    if (p.to) {
      const dx = p.to[0] - p.g.position.x, dz = p.to[1] - p.g.position.z, d = Math.hypot(dx, dz);
      if (d < 0.12) { p.to = null; p.wait = 4 + Math.random() * 9; const l = lookTarget(p.g.position.x, p.g.position.z); p.face = Math.atan2(l[0] - p.g.position.x, l[1] - p.g.position.z); }
      else { p.g.position.x += dx / d * p.speed * dt; p.g.position.z += dz / d * p.speed * dt; p.face = Math.atan2(dx, dz); }
      walkPose(p, p.to ? p.speed : 0, dt);
    } else { p.wait -= dt; walkPose(p, 0, dt); if (p.wait <= 0) p.to = FREE[Math.floor(Math.random() * FREE.length)]; }
    let df = (p.face || 0) - p.g.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); p.g.rotation.y += df * Math.min(1, dt * 5);
  }

  /* where a click on the floor will take you */
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.9, depthWrite: false })); mark.rotation.x = -Math.PI / 2; mark.position.y = 0.02; mark.visible = false; scene.add(mark);

  /* ---------- the visitor ---------- */
  const me = { x: ST[0].spot[0], z: ST[0].spot[1], yaw: ST[0].yaw, pitch: -0.02, target: null, going: null, turnTo: null, bob: 0, dist: 0 };
  const keys = {}; let active = false, paused = false, running = true, near = -2, impulse = 0;
  function resolve(p) {
    p.x = Math.max(HALL.x0 + 0.7, Math.min(HALL.x1 - 0.7, p.x)); p.z = Math.max(HALL.z0 + 0.7, Math.min(HALL.z1 - 0.7, p.z));
    for (let i = 0; i < obstacles.length; i++) { const c = obstacles[i], dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d < c.r) { const k = c.r / (d || 0.001); p.x = c.x + dx * k; p.z = c.z + dz * k; } }
  }
  function goTo(i, open) { const s = ST[i]; if (!s) return; active = true; me.target = { x: s.spot[0], z: s.spot[1] }; me.going = { i, open: !!open }; me.turnTo = null; mark.visible = false; }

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
        if (d < 0.08) { me.target = null; mark.visible = false; if (me.going) me.turnTo = ST[me.going.i].yaw; }
        else {
          const sp = Math.min(d, (d > 1.2 ? 4.6 : 2.2 + d * 2) * dt); p.x += dx / d * sp; p.z += dz / d * sp;
          if (!drag) { let dy = Math.atan2(-dx, -dz) - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); if (d > 1) me.yaw += dy * Math.min(1, dt * 3.2); }
        }
      }
      resolve(p); moving = Math.hypot(p.x - me.x, p.z - me.z); me.x = p.x; me.z = p.z;
      if (me.target && moving < 0.0005 && !me.going) { me.target = null; mark.visible = false; }      /* blocked by something */
      if (me.turnTo != null) {
        let dy = me.turnTo - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); me.yaw += dy * Math.min(1, dt * 5); me.pitch += (0.02 - me.pitch) * Math.min(1, dt * 5);
        if (Math.abs(dy) < 0.03) { me.turnTo = null; const g = me.going; me.going = null; if (g) o.onArrive(g.i, g.open); }
      }
      if (moving > 0.001) { me.bob += moving * 2.6; me.dist += moving; if (me.dist > 0.78) { me.dist = 0; o.onStep(); } }
    }
    camera.position.set(me.x, EYE + (moving > 0.001 && !o.calm ? Math.sin(me.bob) * 0.032 : 0), me.z);
    camera.rotation.set(0, 0, 0); camera.rotateY(me.yaw); camera.rotateX(me.pitch);

    /* which station is the visitor standing at */
    let n = -1, nd = 2.3; if (active) ST.forEach((s, i) => { const d = Math.hypot(s.spot[0] - me.x, s.spot[1] - me.z); if (d < nd) { nd = d; n = i; } });
    if (n !== near) { near = n; if (n >= 0 && guides[n]) guides[n].wave = 2.2; o.onNear(n); }

    guides.forEach((g, i) => {
      const d = Math.hypot(g.g.position.x - me.x, g.g.position.z - me.z);
      const want = d < 5.5 && active ? Math.atan2(me.x - g.g.position.x, me.z - g.g.position.z) : g.home;
      let df = want - g.g.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); g.g.rotation.y += df * Math.min(1, dt * 3);
      walkPose(g, 0, dt);
      if (g.wave > 0) { g.wave -= dt; g.armR.rotation.z = 2.5 + Math.sin(T * 11) * 0.35; g.armR.rotation.x = 0; } else if (g.wave !== 0) { g.wave = 0; g.armR.rotation.z = 0; }
    });
    NPC.forEach((p) => stepNpc(p, dt));
    ST.forEach((s, i) => { if (s.ring) { const k = 1 + Math.sin(T * 2 + i) * 0.035; s.ring.scale.set(k, k, 1); s.ring.material.opacity = i === near ? 1 : 0.55; s.cone.material.opacity = i === near ? 0.13 : 0.06; } });
    if (mark.visible) { const k = 1 + Math.sin(T * 7) * 0.12; mark.scale.set(k, k, 1); }

    /* the guide's speech bubble follows the guide on screen */
    if (o.bubble) {
      const g = near >= 0 && !paused ? guides[near] : null; let show = false;
      if (g) { v3.set(g.g.position.x, 2.0, g.g.position.z).project(camera); if (v3.z < 1 && v3.z > -1) { const r = o.canvas.getBoundingClientRect(); const bx = r.left + (v3.x * 0.5 + 0.5) * r.width, by = r.top + (-v3.y * 0.5 + 0.5) * r.height; if (bx > -50 && bx < r.width + 50) { o.bubble.style.transform = 'translate(' + Math.round(Math.max(150, Math.min(r.width - 150, bx))) + 'px,' + Math.round(Math.max(r.top + 150, by)) + 'px)'; show = true; } } }
      if (o.bubble.hidden === show) o.bubble.hidden = !show;
    }
    renderer.render(scene, camera);
  }
  frame();
  const refresh = () => { redraw.forEach((f) => f()); };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { refresh(); setTimeout(refresh, 1200); });

  return {
    goTo, refresh, resize,
    enter() { active = true; },
    reset() { active = false; paused = false; me.x = ST[0].spot[0]; me.z = ST[0].spot[1]; me.yaw = ST[0].yaw; me.pitch = -0.02; me.target = null; me.going = null; me.turnTo = null; near = -2; },
    setPaused(v) { paused = !!v; for (const k in keys) keys[k] = false; drag = null; },
    setRunning(v) { running = !!v; if (running) clock.getDelta(); },
    near() { return near; },
    fps: 0,
    debug() { return { free: FREE.length, x: +me.x.toFixed(2), z: +me.z.toFixed(2), yaw: +me.yaw.toFixed(2), near, active, paused }; }
  };
}

window.CP_HALL3D = { create, supported };
window.dispatchEvent(new Event('cp-hall3d-ready'));
})();

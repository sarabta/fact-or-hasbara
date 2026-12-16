/* The 3D exhibition hall: a room the visitor walks around in first person,
   in a quiet stone hall with windows onto terraced hills. Four screens stand
   in the space, and the walls carry Y+'s Instagram posts, printed sheet by
   sheet and pasted up. Nothing else is in the room.
   The page (index.html) opens its panels when the visitor steps up to a screen.
   Uses three.js (vendor/three.min.js, MIT licence), loaded before this file. */
(function () {
'use strict';
const THREE = window.THREE;
if (!THREE) { window.CP_HALL3D_FAILED = 'three.js did not load'; window.dispatchEvent(new Event('cp-hall3d-failed')); return; }

const PLUS = 'M59.8 14h22L70.8 40.5h26.7l-11 19H59.9L44.6 86h-22l15.3-26.5H2.5l11-19h35.4z';
const HALL = { x0: -14, x1: 14, z0: -7.5, z1: 7.5, h: 5.2 };
const NAVY = 0x002856, TEAL = 0x00AEAC;
const EYE = 1.62;

/* Where everything stands. Index 0 is the entrance, 1 to 4 the rooms, 5 the exit.
   yaw: 0 looks toward -z, PI toward +z, -PI/2 toward +x. */
const ST = [
  { spot: [-12.6, 0], yaw: -Math.PI / 2 },
  { screen: [-6.5, -5.4], flip: false, spot: [-6.5, -2.3], yaw: 0 },
  { screen: [-0.5, 5.4], flip: true, spot: [-0.5, 2.3], yaw: Math.PI },
  { screen: [5.5, -5.4], flip: false, spot: [5.5, -2.3], yaw: 0 },
  { screen: [10.2, 5.4], flip: true, spot: [10.2, 2.3], yaw: Math.PI },
  { desk: [12.7, -3.2], spot: [10.7, -3.2], yaw: -Math.PI / 2 }
];

function supported() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
  catch (e) { return false; }
}

function create(o) {
  const mobile = Math.min(window.innerWidth, window.innerHeight) < 700;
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
  function flat(color, extra) { return new THREE.MeshBasicMaterial(Object.assign({ color, toneMapped: false }, extra || {})); }      /* prints and screens keep their own colours */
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

  /* ---------- light ---------- */
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
  scene.add(new THREE.HemisphereLight(0xFFF4E2, 0x8F836E, 1.2)); scene.add(new THREE.AmbientLight(0xffffff, 0.32));
  const sun = new THREE.DirectionalLight(0xFFE2B8, 1.7); sun.position.set(-7, 11, 10); sun.castShadow = !mobile;
  sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -18; sc.right = 18; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 40; sun.shadow.bias = -0.0006; sun.shadow.radius = 5;
  scene.add(sun);

  /* ---------- the room: a stone hall ----------
     Dressed limestone on the walls, honed slabs on the floor with a band of patterned
     cement tiles down the middle, a plastered ceiling on timber beams. */
  const W = HALL.x1 - HALL.x0, D = HALL.z1 - HALL.z0;
  function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function texOf(c, sx, sy, color) { const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(sx, sy); t.anisotropy = 8; return t; }
  /* limestone in courses: every block its own tone, a tooled face, a lime joint */
  const STONE_M = 4.2;
  const stoneC = document.createElement('canvas'), stoneB = document.createElement('canvas'); stoneC.width = stoneC.height = stoneB.width = stoneB.height = mobile ? 512 : 1024;
  (function () {
    const S = stoneC.width, g = stoneC.getContext('2d'), b = stoneB.getContext('2d'), r = rnd(71), rows = 14, rh = S / rows, j = Math.max(1, S / 520);
    g.fillStyle = '#CFC4AC'; g.fillRect(0, 0, S, S); b.fillStyle = '#6A6A6A'; b.fillRect(0, 0, S, S);
    for (let y = 0; y < rows; y++) {
      let x = -r() * S * 0.2;
      while (x < S) {
        const bw = S * (0.1 + r() * 0.13), L = 172 + (r() - 0.5) * 26, warm = (r() - 0.5) * 12;
        const paint = (ox) => {
          const x0 = ox + j, y0 = y * rh + j, w0 = bw - 2 * j, h0 = rh - 2 * j;
          g.fillStyle = 'rgb(' + Math.round(L + 10 + warm) + ',' + Math.round(L) + ',' + Math.round(L - 24 - warm) + ')'; g.fillRect(x0, y0, w0, h0);
          const gr = g.createLinearGradient(0, y0, 0, y0 + h0); gr.addColorStop(0, 'rgba(255,250,236,.16)'); gr.addColorStop(0.5, 'rgba(255,250,236,0)'); gr.addColorStop(1, 'rgba(60,44,22,.14)'); g.fillStyle = gr; g.fillRect(x0, y0, w0, h0);
          const v = Math.round(170 + (L - 172) * 2); b.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; b.fillRect(x0, y0, w0, h0);
        };
        paint(x); if (x + bw > S) paint(x - S); x += bw;
      }
    }
    /* the mason's point marks */
    for (let k = 0; k < S * 40; k++) { const x = r() * S, y = r() * S, d = r(); g.fillStyle = d > 0.5 ? 'rgba(255,248,232,.09)' : 'rgba(60,45,25,.10)'; g.fillRect(x, y, 1 + r() * 1.5, 1); b.fillStyle = d > 0.5 ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.16)'; b.fillRect(x, y, 1.5, 1); }
    /* weathering: broad lighter and darker passages */
    for (let k = 0; k < 26; k++) { const cx = r() * S, cy = r() * S, rad = S * (0.08 + r() * 0.2), gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad); gr.addColorStop(0, r() > 0.45 ? 'rgba(70,54,30,.10)' : 'rgba(255,246,226,.10)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; [0, S, -S].forEach((ox) => [0, S, -S].forEach((oy) => { g.save(); g.translate(ox, oy); g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2); g.restore(); })); }
  })();
  function wall(len, x, z, ry) {
    const m = new THREE.MeshStandardMaterial({ map: texOf(stoneC, len / STONE_M, HALL.h / STONE_M, true), bumpMap: texOf(stoneB, len / STONE_M, HALL.h / STONE_M), bumpScale: 1.1, roughness: 0.96, metalness: 0 });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(len, HALL.h), m); p.position.set(x, HALL.h / 2, z); p.rotation.y = ry; p.receiveShadow = true; scene.add(p); return p;
  }
  wall(W, 0, HALL.z0, 0); wall(W, 0, HALL.z1, Math.PI); wall(D, HALL.x1, 0, -Math.PI / 2); wall(D, HALL.x0, 0, Math.PI / 2);
  /* floor slabs */
  const slabC = document.createElement('canvas'); slabC.width = slabC.height = 1024;
  (function () {
    const g = slabC.getContext('2d'), r = rnd(19), n = 4, s = 1024 / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const L = 132 + (r() - 0.5) * 16; g.fillStyle = 'rgb(' + Math.round(L + 6) + ',' + Math.round(L) + ',' + Math.round(L - 12) + ')'; g.fillRect(x * s, y * s, s, s);
      for (let k = 0; k < 7; k++) { const cx = x * s + r() * s, cy = y * s + r() * s, rad = 30 + r() * 90, gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad); gr.addColorStop(0, r() > 0.5 ? 'rgba(255,248,235,.07)' : 'rgba(70,55,35,.06)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.save(); g.beginPath(); g.rect(x * s, y * s, s, s); g.clip(); g.fillStyle = gr; g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2); g.restore(); }
      g.strokeStyle = 'rgba(50,40,26,.55)'; g.lineWidth = 1.5; g.strokeRect(x * s + 0.75, y * s + 0.75, s - 1.5, s - 1.5);
    }
  })();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(0xffffff, { map: texOf(slabC, W / 4.8, D / 4.8, true), roughness: 0.5 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  /* the tile band: an eight-point star, as on the floors of old houses */
  const tileC = document.createElement('canvas'); tileC.width = tileC.height = 256;
  (function () {
    const g = tileC.getContext('2d');
    for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
      g.save(); g.translate(tx * 128 + 64, ty * 128 + 64);
      g.fillStyle = '#E9DFCA'; g.fillRect(-64, -64, 128, 128);
      g.fillStyle = '#A8644A'; [[-64, -64], [64, -64], [-64, 64], [64, 64]].forEach((c) => { g.beginPath(); g.arc(c[0], c[1], 30, 0, 7); g.fill(); });
      g.fillStyle = '#0B2A52'; g.fillRect(-34, -34, 68, 68); g.rotate(Math.PI / 4); g.fillRect(-34, -34, 68, 68);
      g.fillStyle = '#E9DFCA'; g.fillRect(-19, -19, 38, 38); g.rotate(Math.PI / 4); g.fillStyle = '#00807E'; g.fillRect(-13, -13, 26, 26);
      g.restore(); g.strokeStyle = 'rgba(70,58,40,.35)'; g.lineWidth = 2; g.strokeRect(tx * 128 + 1, ty * 128 + 1, 126, 126);
    }
  })();
  const band = new THREE.Mesh(new THREE.PlaneGeometry(25.2, 1.8), mat(0xffffff, { map: texOf(tileC, 63, 4.5, true), roughness: 0.55 })); band.rotation.x = -Math.PI / 2; band.position.set(-0.3, 0.004, 0); band.receiveShadow = true; scene.add(band);
  [-0.94, 0.94].forEach((z) => { const e = new THREE.Mesh(new THREE.PlaneGeometry(25.36, 0.08), mat(0x0B2A52, { roughness: 0.6 })); e.rotation.x = -Math.PI / 2; e.position.set(-0.3, 0.0045, z); scene.add(e); });
  /* ceiling: plaster between timber beams */
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(0xEFE8DA, { roughness: 1 })); ceil.rotation.x = Math.PI / 2; ceil.position.y = HALL.h; scene.add(ceil);
  const navyM = mat(NAVY, { roughness: 0.6 }), whiteM = mat(0xFFFFFF, { roughness: 0.6 }), darkM = mat(0x1B2330, { roughness: 0.5 }), timberM = mat(0x5A4634, { roughness: 0.85 });
  for (let x = HALL.x0 + 1.75; x < HALL.x1; x += 3.5) box(0.26, 0.4, D, timberM, x, HALL.h - 0.2, 0).castShadow = false;
  /* a stone skirting, and soft shade where wall meets floor and ceiling */
  const skirtM = mat(0x8C7F69, { roughness: 0.9 });
  box(W, 0.18, 0.05, skirtM, 0, 0.09, HALL.z0 + 0.025).castShadow = false; box(W, 0.18, 0.05, skirtM, 0, 0.09, HALL.z1 - 0.025).castShadow = false;
  box(0.05, 0.18, D, skirtM, HALL.x0 + 0.025, 0.09, 0).castShadow = false; box(0.05, 0.18, D, skirtM, HALL.x1 - 0.025, 0.09, 0).castShadow = false;
  const shadeT = (function () { const c = document.createElement('canvas'); c.width = 8; c.height = 64; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 64, 0, 0); gr.addColorStop(0, 'rgba(40,28,12,1)'); gr.addColorStop(0.45, 'rgba(40,28,12,.32)'); gr.addColorStop(1, 'rgba(40,28,12,0)'); g.fillStyle = gr; g.fillRect(0, 0, 8, 64); return new THREE.CanvasTexture(c); })();
  function shade(w, d, x, y, z, rx, ry, rz, op) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), flat(0xffffff, { map: shadeT, transparent: true, opacity: op || 0.3, depthWrite: false })); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); scene.add(m); return m; }
  [[W, 0, HALL.z0 + 0.008, 0], [W, 0, HALL.z1 - 0.008, Math.PI], [D, HALL.x1 - 0.008, 0, -Math.PI / 2], [D, HALL.x0 + 0.008, 0, Math.PI / 2]].forEach((q) => {
    shade(q[0], 1.4, q[1], 0.7, q[2], 0, q[3], 0, 0.36); shade(q[0], 1.7, q[1], HALL.h - 0.85, q[2], 0, q[3], Math.PI, 0.42);
  });
  shade(W, 1.3, 0, 0.003, HALL.z0 + 0.65, -Math.PI / 2, 0, Math.PI, 0.3); shade(W, 1.3, 0, 0.003, HALL.z1 - 0.65, -Math.PI / 2, 0, 0, 0.3);
  shade(D, 1.3, HALL.x0 + 0.65, 0.003, 0, -Math.PI / 2, 0, -Math.PI / 2, 0.3); shade(D, 1.3, HALL.x1 - 0.65, 0.003, 0, -Math.PI / 2, 0, Math.PI / 2, 0.3);

  /* track lights under the beams */
  [-2.9, 2.9].forEach((z) => {
    box(W - 2, 0.05, 0.07, darkM, 0, HALL.h - 0.44, z).castShadow = false;
    for (let x = -12; x <= 12; x += 3.5) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.22, 12), darkM); can.position.set(x + 0.9, HALL.h - 0.57, z); can.rotation.x = z < 0 ? -0.9 : 0.9; scene.add(can);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.082, 12), flat(0xFFF3D2)); lens.position.set(x + 0.9, HALL.h - 0.655, z + (z < 0 ? -0.088 : 0.088)); lens.rotation.x = z < 0 ? Math.PI / 2 + 0.67 : Math.PI / 2 - 0.67; lens.material.side = THREE.DoubleSide; scene.add(lens);
    }
  });
  /* the pool a spotlight leaves on a wall */
  const poolT = (function () { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 50, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(255,244,220,.9)'); gr.addColorStop(0.5, 'rgba(255,244,220,.35)'); gr.addColorStop(1, 'rgba(255,244,220,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  function pool(side, u, y, w, h, op) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat(0xffffff, { map: poolT, transparent: true, opacity: op || 0.42, depthWrite: false, blending: THREE.AdditiveBlending })), d = 0.006;
    if (side === 'n') m.position.set(u, y, HALL.z0 + d); else if (side === 's') { m.position.set(u, y, HALL.z1 - d); m.rotation.y = Math.PI; } else if (side === 'w') { m.position.set(HALL.x0 + d, y, u); m.rotation.y = Math.PI / 2; } else { m.position.set(HALL.x1 - d, y, u); m.rotation.y = -Math.PI / 2; }
    scene.add(m);
  }

  /* ---------- windows: arched openings onto terraced hills ----------
     One landscape is painted wide and each window shows its own part of it, so the
     three views read as the same country outside. */
  function paintHills(seed, w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), r = rnd(seed);
    const sky = g.createLinearGradient(0, 0, 0, h * 0.62); sky.addColorStop(0, '#A9C6DC'); sky.addColorStop(0.6, '#DCE7EA'); sky.addColorStop(1, '#F3E6CF'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const glow = g.createRadialGradient(w * 0.72, h * 0.2, 0, w * 0.72, h * 0.2, h * 0.6); glow.addColorStop(0, 'rgba(255,240,205,.85)'); glow.addColorStop(1, 'rgba(255,240,205,0)'); g.fillStyle = glow; g.fillRect(0, 0, w, h);
    const ridge = (base, amp, k, ph) => (x) => h * base + Math.sin(x / w * k + ph) * amp * h + Math.sin(x / w * k * 2.7 + ph * 1.9) * amp * h * 0.4 + Math.sin(x / w * k * 6.1 + ph * 0.7) * amp * h * 0.12;
    const hill = (f, col, blur) => { g.save(); if (blur && 'filter' in g) g.filter = 'blur(' + blur + 'px)'; g.fillStyle = col; g.beginPath(); g.moveTo(-20, h + 20); for (let x = -20; x <= w + 20; x += 8) g.lineTo(x, f(x)); g.lineTo(w + 20, h + 20); g.closePath(); g.fill(); g.restore(); };
    const far = ridge(0.5, 0.035, 7, seed), mid = ridge(0.58, 0.05, 9, seed * 1.7 + 2), near = ridge(0.7, 0.045, 6, seed * 0.6 + 4);
    hill(far, '#B4C1C6', 3); hill(mid, '#A3AE93', 1.5);
    /* a hill village: pale stone cubes, and the black water tanks on every roof */
    for (let k = 0; k < 70; k++) { const x = w * (0.05 + r() * 0.9), y = mid(x) + 4 + r() * h * 0.08, bw = 16 + r() * 24, bh = 12 + r() * 18; g.fillStyle = r() > 0.5 ? '#EDE2CB' : '#E0D4BA'; g.fillRect(x, y - bh, bw, bh); g.fillStyle = '#C9BCA1'; g.fillRect(x + bw * 0.66, y - bh, bw * 0.34, bh); g.fillStyle = '#4A4E55'; g.fillRect(x + bw * 0.2, y - bh * 0.62, 3, 4); if (r() > 0.4) g.fillRect(x + bw * 0.55, y - bh * 0.62, 3, 4); g.fillStyle = '#23262B'; if (r() > 0.35) g.fillRect(x + 2 + r() * (bw - 8), y - bh - 5, 5, 5); }
    hill(near, '#8E9B6C', 0);
    /* terraces: dry-stone walls following the slope, and olive trees on them */
    for (let t = 0; t < 7; t++) { g.strokeStyle = 'rgba(226,214,188,' + (0.75 - t * 0.05) + ')'; g.lineWidth = 2 + t * 0.5; g.beginPath(); for (let x = -20; x <= w + 20; x += 10) { const y = near(x) + 16 + t * (h * 0.045) + Math.sin(x / w * 14 + t * 2 + seed) * 5; if (x === -20) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
    for (let k = 0; k < 150; k++) { const x = r() * w, t = Math.floor(r() * 7), y = near(x) + 12 + t * (h * 0.045) + Math.sin(x / w * 14 + t * 2 + seed) * 5, s = 6 + t * 2.2 + r() * 5; g.fillStyle = '#5B4A36'; g.fillRect(x - 1, y - s * 0.4, 2 + t * 0.3, s * 0.5); g.fillStyle = '#66755A'; g.beginPath(); g.ellipse(x, y - s * 0.7, s * 1.15, s * 0.62, 0, 0, 7); g.ellipse(x + s * 0.5, y - s * 0.55, s * 0.7, s * 0.45, 0, 0, 7); g.fill(); g.fillStyle = '#9AA88A'; g.beginPath(); g.ellipse(x - s * 0.25, y - s * 0.92, s * 0.7, s * 0.3, 0, 0, 7); g.fill(); }
    for (let k = 0; k < 16; k++) { const x = r() * w, y = near(x) + 8 + r() * h * 0.1, s = 16 + r() * 22; g.fillStyle = '#3E5243'; g.beginPath(); g.ellipse(x, y - s, s * 0.2, s, 0, 0, 7); g.fill(); }
    const haze = g.createLinearGradient(0, h * 0.4, 0, h * 0.75); haze.addColorStop(0, 'rgba(250,240,220,.42)'); haze.addColorStop(1, 'rgba(250,240,220,0)'); g.fillStyle = haze; g.fillRect(0, h * 0.4, w, h * 0.4);
    return c;
  }
  const PANO = { n: paintHills(3, 2048, 640), s: paintHills(8, 2048, 640) };
  const WIN = [[-6.5, HALL.z1, Math.PI, 's'], [-11.5, HALL.z0, 0, 'n'], [11.0, HALL.z0, 0, 'n']];
  WIN.forEach((q) => {
    const t = canvasTex(512, 768, (g, w, h) => {
      const ox = 62, top = 44, bot = h - 70, cx = w / 2, rad = cx - ox, arch = () => { g.beginPath(); g.moveTo(ox, bot); g.lineTo(ox, top + rad); g.arc(cx, top + rad, rad, Math.PI, 0); g.lineTo(w - ox, bot); g.closePath(); };
      /* the dressed stone of the surround */
      g.save(); g.beginPath(); g.moveTo(0, h); g.lineTo(0, top + rad); g.arc(cx, top + rad, cx, Math.PI, 0); g.lineTo(w, h); g.closePath(); g.fillStyle = '#D8CCB3'; g.fill(); g.clip();
      g.strokeStyle = 'rgba(90,72,48,.4)'; g.lineWidth = 2; for (let a = 0; a <= 12; a++) { const an = Math.PI + a / 12 * Math.PI; g.beginPath(); g.moveTo(cx + Math.cos(an) * rad, top + rad + Math.sin(an) * rad); g.lineTo(cx + Math.cos(an) * cx, top + rad + Math.sin(an) * cx); g.stroke(); }
      for (let y = top + rad + 50; y < h; y += 78) { g.beginPath(); g.moveTo(0, y); g.lineTo(ox, y); g.moveTo(w - ox, y); g.lineTo(w, y); g.stroke(); } g.restore();
      /* the view */
      g.save(); arch(); g.clip(); const P = PANO[q[3]], sx = Math.max(0, Math.min(P.width - 560, (q[0] - HALL.x0) / W * (P.width - 560)));
      g.drawImage(P, sx, 0, 560, 640, ox, top, w - 2 * ox, bot - top);
      const rev = g.createLinearGradient(ox, 0, ox + 46, 0); rev.addColorStop(0, 'rgba(60,45,25,.5)'); rev.addColorStop(1, 'rgba(60,45,25,0)'); g.fillStyle = rev; g.fillRect(ox, top, 46, bot - top);
      const revT = g.createLinearGradient(0, top, 0, top + 60); revT.addColorStop(0, 'rgba(60,45,25,.42)'); revT.addColorStop(1, 'rgba(60,45,25,0)'); g.fillStyle = revT; g.fillRect(ox, top, w - 2 * ox, 60);
      g.restore();
      /* a slim steel frame */
      g.strokeStyle = '#2A2F38'; g.lineWidth = 7; arch(); g.stroke(); g.lineWidth = 5; g.beginPath(); g.moveTo(cx, top); g.lineTo(cx, bot); g.moveTo(ox, top + rad); g.lineTo(w - ox, top + rad); g.moveTo(ox, top + rad + (bot - top - rad) / 2); g.lineTo(w - ox, top + rad + (bot - top - rad) / 2); g.stroke();
      g.fillStyle = '#CDBFA4'; g.fillRect(0, bot, w, h - bot);
    });
    const off = q[2] === 0 ? 1 : -1;
    plane(2.6, 3.9, flat(0xffffff, { map: t.tex, transparent: true, alphaTest: 0.05 }), q[0], 2.2, q[1] + off * 0.02, q[2]);
    box(2.7, 0.09, 0.26, skirtM, q[0], 0.52, q[1] + off * 0.13).castShadow = false;
    /* daylight on the floor: the sun comes in from the south */
    const sunny = q[3] === 's', gl = new THREE.Mesh(new THREE.PlaneGeometry(sunny ? 2.3 : 2.6, sunny ? 4.6 : 3.0), flat(sunny ? 0xFFE9BC : 0xFFF6E2, { map: poolT, transparent: true, opacity: sunny ? 0.5 : 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
    gl.rotation.set(-Math.PI / 2, 0, sunny ? 0.3 : 0); gl.position.set(q[0] + (sunny ? 0.9 : 0), 0.012, q[1] + off * (sunny ? 2.9 : 1.9)); scene.add(gl);
  });

  /* the far wall: the exhibition title, lettered on the stone */
  const banner = canvasTex(2048, 720, (g, w, h) => {
    drawPlus(g, w - 760, 10, 700, '#00AEAC');
    g.fillStyle = '#00605E'; g.font = '600 50px "IBM Plex Mono", monospace'; g.textBaseline = 'top';
    g.fillText(rtl() ? o.banner().eyebrow : String(o.banner().eyebrow).toUpperCase(), 60, 90);
    g.fillStyle = '#002856'; g.font = '700 190px "IBM Plex Sans", system-ui, sans-serif'; g.fillText('Communicating', 50, 170);
    g.fillStyle = '#00807E'; g.fillText('Palestine', 50, 370);
    const tg = o.labels().tagline, lw = drawLogo(g, 60, 590, 96);
    g.fillStyle = '#3C4658'; g.textBaseline = 'middle'; g.direction = rtl() ? 'rtl' : 'ltr'; g.textAlign = 'left'; font(g, 44, 500); g.fillText(tg, 60 + lw + 36, 640, 1150);
  }); redraw.push(banner.paint);
  plane(10.2, 3.6, flat(0xffffff, { map: banner.tex, transparent: true }), HALL.x1 - 0.03, 2.55, 1.4, -Math.PI / 2);
  pool('e', 1.4, 2.9, 12, 5, 0.3);
  /* the doors behind the visitor: timber, in a stone frame */
  box(0.08, 3.3, 3.2, timberM, HALL.x0 + 0.05, 1.65, 0).castShadow = false; box(0.1, 3.3, 0.05, darkM, HALL.x0 + 0.1, 1.65, 0).castShadow = false;
  box(0.14, 3.5, 0.22, skirtM, HALL.x0 + 0.07, 1.75, -1.71).castShadow = false; box(0.14, 3.5, 0.22, skirtM, HALL.x0 + 0.07, 1.75, 1.71).castShadow = false; box(0.14, 0.24, 3.64, skirtM, HALL.x0 + 0.07, 3.42, 0).castShadow = false;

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
      /* where to stand */
      const rug = new THREE.Mesh(new THREE.CircleGeometry(1.45, 40), flat(acc, { transparent: true, opacity: 0.1, depthWrite: false })); rug.rotation.x = -Math.PI / 2; rug.position.set(s.spot[0], 0.013, s.spot[1]); rug.userData.station = i; scene.add(rug); clickable.push(rug); s.rug = rug;
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.53, 48), flat(acc, { transparent: true, opacity: 0.7, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(s.spot[0], 0.014, s.spot[1]); scene.add(ring); s.ring = ring;
      for (let dx = -1.15; dx <= 1.16; dx += 1.15) obstacles.push({ x: s.screen[0] + dx, z: s.screen[1], r: 0.8, wide: 2.4 });
    } else if (s.desk) {
      box(0.9, 1.02, 2.6, navyM, s.desk[0], 0.51, s.desk[1]); box(1.0, 0.06, 2.8, timberM, s.desk[0], 1.05, s.desk[1]);
      const t = canvasTex(512, 256, (g, w, h) => { g.fillStyle = '#002856'; g.fillRect(0, 0, w, h); drawPlus(g, 40, 48, 160, '#00AEAC'); g.fillStyle = '#FFFFFF'; font(g, 54, 700); g.textBaseline = 'middle'; g.direction = rtl() ? 'rtl' : 'ltr'; g.textAlign = 'center'; g.fillText(o.labels().exit, 350, 128, 270); }); redraw.push(t.paint);
      const pl = plane(2.2, 0.9, flat(0xffffff, { map: t.tex }), s.desk[0] - 0.46, 0.52, s.desk[1], -Math.PI / 2); pl.userData.station = i; pl.userData.open = 1; clickable.push(pl);
      const rug = new THREE.Mesh(new THREE.CircleGeometry(1.3, 40), flat(TEAL, { transparent: true, opacity: 0.1, depthWrite: false })); rug.rotation.x = -Math.PI / 2; rug.position.set(s.spot[0], 0.013, s.spot[1]); rug.userData.station = i; scene.add(rug); clickable.push(rug);
      obstacles.push({ x: s.desk[0], z: s.desk[1], r: 1.2 }, { x: s.desk[0], z: s.desk[1] - 0.9, r: 0.9 }, { x: s.desk[0], z: s.desk[1] + 0.9, r: 0.9 });
    }
  });

  /* ---------- the walls: Y+'s own Instagram posts, printed on an office printer and pasted up ----------
     A phone post has to become wall size, so the big ones are split over A3 sheets and
     printed in one ink as dots. One strip of each is still on the floor: the visitor pastes it. */
  const PAPER = '#FBFAF4', INK = '#0B2A52', SW = 0.297, SH = 0.42;
  const stories = (o.stories && o.stories()) || [], byId = {}; stories.forEach((s, j) => { if (s && s.id) byId[s.id] = j; });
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
    if (story != null && byId[story] != null) { const pk = PRINTS.length; PRINTS.push({ j: byId[story], id: story, words: true, side, u, back: 3.2, spot: standAt(side, u, 3.2) }); p.userData.print = pk; clickable.push(p); } return g;
  }
  /* a colour print the size it left the printer, held by tape */
  const PRINTS = [];
  function print(side, u, y, wM, story, opt) {
    const j = byId[story]; if (j == null) return; const st = stories[j], src = (opt && opt.img) || st.img; if (!src) return;
    const pk = PRINTS.length; PRINTS.push({ j, id: st.id, side, u, back: (opt && opt.back) || 2.5, spot: standAt(side, u, (opt && opt.back) || 2.5) });
    const r = rnd(j * 97 + Math.round(u * 13) + 3), g = onWall(side, u, y, (opt && opt.depth) || 1); g.rotation.z = opt && opt.tilt != null ? opt.tilt : (r() - 0.5) * 0.075;
    const tex = new THREE.Texture(); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const im = pic(src, () => {
      tex.image = im; tex.needsUpdate = true; const hM = wM * im.naturalHeight / im.naturalWidth, b = 0.02;
      under(g, wM + 2 * b, hM + 2 * b); plane(wM + 2 * b, hM + 2 * b, flat(0xFBFAF4), 0, 0, 0, 0, g);
      const p = plane(wM, hM, flat(0xffffff, { map: tex }), 0, 0, 0.003, 0, g); p.userData.print = pk; clickable.push(p);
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
    const b = { j, id: st.id, g, strip, hole, pasted: false, anim: 0, side, u: u + (opt.spotShift || 0), spot: standAt(side, u + (opt.spotShift || 0), 3.5),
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
  pool('e', -5.55, 3.0, 5, 5.4); pool('n', 0.9, 3.0, 5, 5.4); pool('s', 3.6, 3.0, 5, 5.4); pool('s', -3.75, 2.8, 5, 5.2);

  /* the name of the Friday series, beside two of its portraits */
  const SER = (o.series && o.series()) || null;
  if (SER) {
    words('n', 2.62, 3.5, 2, 2, () => [SER.ar, SER.en], null, { tilt: -0.012, center: true, fixed: true });
    words('s', 1.75, 3.5, 2, 2, () => [SER.ar, SER.en], null, { tilt: 0.01, center: true, fixed: true });
  }
  /* by the doors: south side, then north side */
  print('s', -10.9, 1.9, 0.74, 'DgnVyofDjWd', { tilt: 0.02 });
  words('s', -9.5, 2.5, 3, 2, () => ['A child’s education', 'should never be', 'a tool of control.'], null, { tilt: -0.012 });
  pool('s', -10.2, 2.4, 4.6, 3.6, 0.36);
  print('n', -9.75, 1.95, 0.72, 'DgHlWgPDaLh', { tilt: -0.03 });
  words('n', -8.78, 3.1, 3, 1, () => ['The trees hold', 'a piece of home.'], null, { tilt: 0.014 });
  pool('n', -9.3, 2.3, 3.4, 3.6, 0.36);
  /* north wall, between the first screen and the portrait */
  print('n', -4.2, 1.72, 0.74, 'DgaMuwGNiye', { tilt: 0.028 });
  words('n', -2.9, 2.72, 4, 1, () => ['Taybeh is still here.'], null, { tilt: -0.016 });
  print('n', -3.22, 1.5, 0.64, 'DgVURu7DTiq', { tilt: -0.045, depth: 2 });
  print('n', -2.28, 1.58, 0.7, 'Dg4gbhujz0u', { tilt: 0.02 });
  words('n', -1.05, 3.3, 3, 2, () => ['Shamouti oranges', 'from this region', 'were exported', 'to Europe.'], null, { tilt: 0.01 });
  print('n', -1.2, 1.7, 0.66, 'Df1j096iKFI', { tilt: -0.02, depth: 2 });
  pool('n', -2.7, 2.2, 6, 4, 0.36);
  /* south wall, toward the last screen */
  words('s', 7.1, 3.2, 5, 1, () => ['There is a kind of harm', 'that doesn’t make the news.'], null, { tilt: 0.008 });
  print('s', 7.1, 1.82, 0.76, 'DgroiWoAWuI', { tilt: -0.03, depth: 2, back: 3.0 });
  print('s', 7.95, 1.9, 0.76, 'DgroiWoAWuI', { img: (stories[byId.DgroiWoAWuI] || {}).img2, tilt: 0.02, back: 3.0 });
  print('s', 6.25, 1.93, 0.76, 'DgroiWoAWuI', { img: (stories[byId.DgroiWoAWuI] || {}).img3, tilt: 0.012, back: 3.0 });
  pool('s', 7.1, 2.3, 5, 4, 0.36);
  print('s', 12.75, 1.95, 0.86, 'DgfCC0ACBE-', { tilt: -0.02 });
  pool('s', 12.75, 2.2, 3, 3.4, 0.36);

  const alu = mat(0xB9BEC6, { metalness: 0.5, roughness: 0.45 });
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

  /* where a click on the floor will take you */
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), flat(TEAL, { transparent: true, opacity: 0.9, depthWrite: false })); mark.rotation.x = -Math.PI / 2; mark.position.y = 0.02; mark.visible = false; scene.add(mark);

  /* ---------- the visitor ---------- */
  const me = { x: ST[0].spot[0], z: ST[0].spot[1], yaw: ST[0].yaw, pitch: -0.02, target: null, going: null, turnTo: null, bob: 0, dist: 0 };
  const keys = {}; let active = false, paused = false, running = true, near = -2, impulse = 0, wallNear = -1, scrT = 0, scrN = 0, stickF = 0, stickT = 0;
  function resolve(p) {
    const m = portrait ? 2.2 : 0.7; p.x = Math.max(HALL.x0 + m, Math.min(HALL.x1 - m, p.x)); p.z = Math.max(HALL.z0 + m, Math.min(HALL.z1 - m, p.z));
    for (let i = 0; i < obstacles.length; i++) { const c = obstacles[i], cr = portrait && c.wide ? c.wide : c.r, dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d < cr) { const k = cr / (d || 0.001); p.x = c.x + dx * k; p.z = c.z + dz * k; } }
  }
  function goTo(i, open) { const s = ST[i]; if (!s) return; const k = STOPS.findIndex((q) => q.st === i); if (k >= 0) stopAt = k; active = true; me.target = { x: s.spot[0], z: s.spot[1] }; me.going = { i, open: !!open }; me.turnTo = null; me.pitchTo = portrait && s.screen ? -0.05 : 0.02; mark.visible = false; }

  function walkTo(p, cb, tilt) { active = true; me.target = { x: p.x, z: p.z }; me.going = { yaw: p.yaw, cb, stuck: 0 }; me.turnTo = null; me.pitchTo = tilt == null ? 0.02 : tilt; mark.visible = false; }
  function actBig(i) { const b = BIG[i]; if (!b || b.anim) return; const n = STOPS.findIndex((q) => q.big === i); if (n >= 0) stopAt = n; if (o.onLeave) o.onLeave(); if (b.pasted) { walkTo(b.spot, () => { if (o.onStory) o.onStory(b.j); }, portrait ? -0.26 : 0.04); return; } walkTo(b.spot, () => { if (!b.pasted && !b.anim) { b.anim = 0.0001; if (o.onPasteStart) o.onPasteStart(b.j); } }); }
  function actPrinter() { walkTo(noteSpot, () => { if (o.onPrinter) o.onPrinter(); }); }
  function actPrint(k) { const p = PRINTS[k]; if (!p) return; const n = STOPS.findIndex((q) => q.p === p); if (n >= 0) stopAt = n; if (o.onLeave) o.onLeave(); walkTo(p.spot, () => { if (o.onStory) o.onStory(p.j); }, portrait ? -0.3 : 0.02); }
  /* one path through the hall: Keep walking goes to the next stop on it, work by work */
  const STOPS = []; let stopAt = 0;
  const sSt = (i) => STOPS.push({ st: i }), sBig = (id) => { const k = BIG.findIndex((b) => b.id === id); if (k >= 0) STOPS.push({ big: k }); };
  const sPr = (id, n) => { const p = PRINTS.filter((q) => q.id === id && !q.words)[n || 0]; if (p) STOPS.push({ p }); };
  sSt(0); sPr('DgnVyofDjWd'); sPr('DgHlWgPDaLh'); sSt(1); sPr('DgaMuwGNiye'); sPr('DgVURu7DTiq'); sPr('Dg4gbhujz0u'); sPr('Df1j096iKFI'); sBig('DgP9A0BCcC1');
  sBig('DgCYdZMmIjK'); sSt(2); sBig('DgzW84jDhFZ'); sSt(3); STOPS.push({ printer: 1 }); sPr('DgroiWoAWuI'); sSt(4); sPr('DgfCC0ACBE-'); sBig('Df97b_OGepu'); sSt(5);
  function step(dir) {
    const n = Math.max(0, Math.min(STOPS.length - 1, stopAt + dir)); if (n === stopAt) return n; stopAt = n; const q = STOPS[n]; if (o.onLeave) o.onLeave();
    if (q.st != null) goTo(q.st, false);
    else if (q.p) walkTo(q.p.spot, () => { if (o.onStory) o.onStory(q.p.j); }, portrait ? -0.3 : 0.02);
    else if (q.big != null) { const b = BIG[q.big]; walkTo(b.spot, () => { if (b.pasted && o.onStory) o.onStory(b.j); }, portrait ? (b.pasted ? -0.26 : -0.1) : 0.04); }
    else walkTo(noteSpot, () => {}, portrait ? -0.06 : 0);
    return n;
  }
  /* An upright phone sees a narrow slice of the hall. There the visitor stands further back from
     every screen and print, and cannot walk right up against a wall or a screen. */
  let portrait = false, placed = false; const SPOT0 = ST.map((s) => s.spot.slice());
  function place() {
    portrait = (o.canvas.clientWidth || window.innerWidth) / (o.canvas.clientHeight || window.innerHeight || 1) < 0.8;
    ST.forEach((s, i) => { s.spot = s.screen && portrait ? [SPOT0[i][0], s.screen[1] > 0 ? -0.7 : 0.7] : SPOT0[i].slice(); if (s.rug) { s.rug.position.set(s.spot[0], 0.013, s.spot[1]); s.ring.position.set(s.spot[0], 0.014, s.spot[1]); } });
    PRINTS.forEach((p) => { p.spot = standAt(p.side, p.u, p.back + (portrait ? 1.6 : 0)); });
    BIG.forEach((b) => { b.spot = standAt(b.side, b.u, portrait ? 5.8 : 3.5); });
    const n = standAt('n', PRN.x + 0.1, portrait ? 4.8 : 3.1); noteSpot.x = n.x; noteSpot.z = n.z;
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let drag = null;
  o.canvas.addEventListener('pointerdown', (e) => { if (!active || paused) return; drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false }; try { o.canvas.setPointerCapture(e.pointerId); } catch (err) {} });
  o.canvas.addEventListener('pointermove', (e) => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 7) drag.moved = true;
    if (drag.moved) { const k = 0.0042 * (e.pointerType === 'touch' ? 1.35 : 1); me.yaw += dx * k; me.pitch = Math.max(-0.6, Math.min(0.5, me.pitch + dy * k)); me.turnTo = null; me.pitchTo = null; }
  });
  const up = (e) => {
    if (!drag) return; const d = drag; drag = null; if (d.moved || performance.now() - d.t > 600 || paused) return;
    const r = o.canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(clickable, false)[0];
    if (hit && hit.object.userData.big != null) return actBig(hit.object.userData.big);
    if (hit && hit.object.userData.printer) return actPrinter();
    if (hit && hit.object.userData.print != null) return actPrint(hit.object.userData.print);
    if (hit) { if (o.onLeave) o.onLeave(); return goTo(hit.object.userData.station, !!hit.object.userData.open); }          /* only the screen itself opens; the circle and the guide just bring you there */
    const f = ray.intersectObject(floor, false)[0];
    if (f) { if (o.onLeave) o.onLeave(); const p = { x: f.point.x, z: f.point.z }; resolve(p); me.target = p; me.going = null; me.turnTo = null; mark.position.set(p.x, 0.02, p.z); mark.visible = true; }
  };
  o.canvas.addEventListener('pointerup', up); o.canvas.addEventListener('pointercancel', () => { drag = null; });
  o.canvas.addEventListener('wheel', (e) => { if (!active || paused) return; e.preventDefault(); impulse = Math.max(-1, Math.min(1, impulse - e.deltaY * 0.004)); }, { passive: false });
  const MOVE = { w: 'f', arrowup: 'f', s: 'b', arrowdown: 'b', a: 'l', d: 'r', arrowleft: 'tl', arrowright: 'tr', q: 'tl', e: 'tr' };
  window.addEventListener('keydown', (e) => { if (!active || paused || e.metaKey || e.ctrlKey || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test((e.target || {}).tagName || '')) return; const k = MOVE[e.key.toLowerCase()]; if (k) { keys[k] = true; e.preventDefault(); } });
  window.addEventListener('keyup', (e) => { const k = MOVE[(e.key || '').toLowerCase()]; if (k) keys[k] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  function resize() { const w = o.canvas.clientWidth || window.innerWidth, h = o.canvas.clientHeight || window.innerHeight; if (!w || !h) return; renderer.setSize(w, h, false); if ((w / h < 0.8) !== portrait || !placed) { placed = true; place(); } camera.aspect = w / h; camera.fov = w / h < 0.8 ? 84 : w / h < 1.3 ? 68 : 60; camera.updateProjectionMatrix(); }
  window.addEventListener('resize', resize); resize();

  function frame() {
    requestAnimationFrame(frame); if (!running) return;
    const dt = Math.min(0.1, clock.getDelta()), T = clock.elapsedTime;
    let moving = 0;
    if (!active) me.yaw = ST[0].yaw + (o.calm ? 0 : Math.sin(T * 0.25) * 0.22);          /* before the visitor walks in: a slow look round */
    else if (!paused) {
      const turn = (keys.tl ? 1 : 0) - (keys.tr ? 1 : 0) + stickT; if (turn) { me.yaw += turn * dt * 1.9; me.turnTo = null; }
      let f = (keys.f ? 1 : 0) - (keys.b ? 1 : 0) + impulse + stickF, s = (keys.r ? 1 : 0) - (keys.l ? 1 : 0); impulse *= Math.pow(0.02, dt);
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
        let dy = me.turnTo - me.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); me.yaw += dy * Math.min(1, dt * 5);
        if (Math.abs(dy) < 0.03) { me.turnTo = null; const g = me.going; me.going = null; if (g) { if (g.cb) g.cb(); else o.onArrive(g.i, g.open); } }
      }
      if (moving > 0.001) { me.bob += moving * 2.6; me.dist += moving; if (me.dist > 0.78) { me.dist = 0; o.onStep(); } }
    }
    camera.position.set(me.x, EYE + (moving > 0.001 && !o.calm ? Math.sin(me.bob) * 0.032 : 0), me.z);
    if (me.pitchTo != null && !drag && !me.target) { me.pitch += (me.pitchTo - me.pitch) * Math.min(1, dt * 4); if (Math.abs(me.pitchTo - me.pitch) < 0.004) me.pitchTo = null; }
    camera.rotation.set(0, 0, 0); camera.rotateY(me.yaw); camera.rotateX(me.pitch);

    /* which station is the visitor standing at */
    let n = -1, nd = portrait ? 1.4 : 2.3; if (active) ST.forEach((s, i) => { const d = Math.hypot(s.spot[0] - me.x, s.spot[1] - me.z); if (d < nd) { nd = d; n = i; } });
    if (n !== near) { near = n; if (n >= 0 && !me.going) { const k = STOPS.findIndex((q) => q.st === n); if (k >= 0) stopAt = k; } o.onNear(n); }          /* wandering into a screen's circle moves the place in the sequence; passing through on the way elsewhere does not */

    ST.forEach((s, i) => { if (s.ring) { const k = 1 + Math.sin(T * 2 + i) * 0.035; s.ring.scale.set(k, k, 1); s.ring.material.opacity = i === near ? 0.9 : 0.4; } });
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
      if (!b.pasted) { b.hole.material.opacity = 0.62 + Math.sin(T * 3 + i) * 0.3; const fx = -Math.sin(b.spot.yaw), fz = -Math.cos(b.spot.yaw), back = portrait ? 5.8 : 3.5, along = Math.max(0, Math.min(back, (me.x - b.spot.x) * fx + (me.z - b.spot.z) * fz)), d = Math.hypot(b.spot.x + fx * along - me.x, b.spot.z + fz * along - me.z); if (active && d < wd && Math.cos(me.yaw - b.spot.yaw) > 0.25) { wd = d; wn = i; } }          /* anywhere between the standing place and the print, turned toward it */
    });
    const pd = Math.hypot(noteSpot.x - me.x, noteSpot.z - me.z); if (active && pd < 2.1 && pd < wd) wn = 99;
    if (wn !== wallNear) { wallNear = wn; if (o.onWallNear) o.onWallNear(wn < 0 ? -1 : wn === 99 ? -2 : BIG[wn].j, wn >= 0 && wn < 99 && !BIG[wn].pasted); }
    stepNote(dt); led.visible = noteAnim ? Math.sin(T * 30) > 0 : Math.sin(T * 2.2) > -0.6;

    renderer.render(scene, camera);
  }
  syncWall(); frame();
  const refresh = () => { redraw.forEach((f) => f()); };
  logo.onload = () => { logoOk = true; refresh(); }; if (o.logo) logo.src = o.logo;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { refresh(); setTimeout(refresh, 1200); });

  return {
    goTo, refresh, resize, walkTo, setNote, step, sync: syncWall,
    stick(f, t) { stickF = paused ? 0 : f * 0.85; stickT = paused ? 0 : t * 0.75; },
    stop() { return { at: stopAt, of: STOPS.length }; },
    teleport(x, z, yaw, pitch) { me.x = x; me.z = z; if (yaw != null) me.yaw = yaw; if (pitch != null) me.pitch = pitch; me.target = null; me.going = null; me.turnTo = null; },
    act() { if (wallNear === 99) actPrinter(); else if (wallNear >= 0) actBig(wallNear); return wallNear >= 0; },
    wall() { return BIG.map((b) => ({ id: b.id, pasted: b.pasted, spot: b.spot })); }, notePlace() { return noteSpot; },
    enter() { active = true; },
    reset() { active = false; paused = false; me.x = ST[0].spot[0]; me.z = ST[0].spot[1]; me.yaw = ST[0].yaw; me.pitch = -0.02; me.target = null; me.going = null; me.turnTo = null; near = -2; wallNear = -1; stopAt = 0; syncWall(); },
    setPaused(v) { paused = !!v; for (const k in keys) keys[k] = false; drag = null; stickF = stickT = 0; },
    setRunning(v) { running = !!v; if (running) clock.getDelta(); },
    near() { return near; },
    debug() { return { x: +me.x.toFixed(2), z: +me.z.toFixed(2), yaw: +me.yaw.toFixed(2), near, active, paused, wallNear, stop: stopAt }; }
  };
}

window.CP_HALL3D = { create, supported };
window.dispatchEvent(new Event('cp-hall3d-ready'));
})();

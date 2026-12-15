/* Sound for the exhibition hall: ambient music and small effects.
   Everything is generated in the browser with the Web Audio API, so there
   are no audio files to host or license. To use a recorded track instead,
   set `music: 'assets/your-track.mp3'` in data.js. */
window.CP_SOUND = (function () {
  'use strict';
  var KEY = 'cp_showcase_sound';
  var ctx = null, master, musicBus, sfxBus, reverb, started = false, timer = null, audioEl = null;
  var on = true;
  try { if (localStorage.getItem(KEY) === 'off') on = false; } catch (e) {}

  /* Maqam Bayati on D: D, E half-flat, F, G, A, B flat, C. Cents above D. */
  var SCALE = [0, 150, 300, 500, 700, 800, 1000];
  var D2 = 73.416;
  function freq(deg, oct) {             /* deg can run past the octave in both directions */
    var n = SCALE.length, o = Math.floor(deg / n), i = ((deg % n) + n) % n;
    return D2 * Math.pow(2, (oct || 0) + o + SCALE[i] / 1200);
  }

  /* ---------- plucked string (Karplus-Strong), cached per pitch ---------- */
  var plucks = {};
  function pluckBuffer(f) {
    var key = f.toFixed(2); if (plucks[key]) return plucks[key];
    var sr = ctx.sampleRate, len = Math.floor(sr * 3.2), buf = ctx.createBuffer(1, len, sr), y = buf.getChannelData(0);
    var D = sr / f - 0.5, Ni = Math.floor(D), fr = D - Ni, damp = 0.9965, i, prev = 0;
    for (i = 0; i <= Ni + 2; i++) { var w = Math.random() * 2 - 1; prev = prev * 0.55 + w * 0.45; y[i] = prev; }   /* soft pick */
    for (i = Ni + 3; i < len; i++) {
      var a = (1 - fr) * y[i - Ni] + fr * y[i - Ni - 1], b = (1 - fr) * y[i - Ni - 1] + fr * y[i - Ni - 2];
      y[i] = damp * 0.5 * (a + b);
    }
    for (i = 0; i < 200; i++) y[i] *= i / 200;
    plucks[key] = buf; return buf;
  }
  function pluck(f, when, vol, bus) {
    var s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = pluckBuffer(f);
    g.gain.value = vol; s.connect(g); g.connect(bus || musicBus); s.start(when); return s;
  }

  function impulse(sec) {
    var sr = ctx.sampleRate, len = Math.floor(sr * sec), b = ctx.createBuffer(2, len, sr);
    for (var c = 0; c < 2; c++) { var d = b.getChannelData(c); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    return b;
  }
  function noise(sec) {
    var b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b;
  }
  var noiseBuf = null;

  /* ---------- the ambient piece ---------- */
  var mel = 7, nextNote = 0, nextPad = 0, drone = [];
  function startMusic(src) {
    if (src) {                                    /* a recorded track was provided */
      audioEl = new Audio(src); audioEl.loop = true; audioEl.volume = 0;
      var node = ctx.createMediaElementSource(audioEl); node.connect(musicBus); audioEl.volume = 1; audioEl.play().catch(function () {});
      return;
    }
    /* drone on D and A, slowly breathing */
    [[D2, 0.11], [D2 * 1.5, 0.05], [D2 * 2, 0.035]].forEach(function (p, i) {
      var o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = i ? 'sine' : 'triangle'; o.frequency.value = p[0]; lp.type = 'lowpass'; lp.frequency.value = 420;
      g.gain.value = p[1]; lfo.frequency.value = 0.05 + i * 0.023; lg.gain.value = p[1] * 0.45; lfo.connect(lg); lg.connect(g.gain);
      o.connect(lp); lp.connect(g); g.connect(musicBus); g.connect(reverb); o.start(); lfo.start(); drone.push(o, lfo);
    });
    /* the room itself: a soft, slowly moving murmur under everything */
    var rm = ctx.createBufferSource(), rf = ctx.createBiquadFilter(), rg = ctx.createGain(), rl = ctx.createOscillator(), rlg = ctx.createGain();
    rm.buffer = noiseBuf; rm.loop = true; rf.type = 'bandpass'; rf.frequency.value = 380; rf.Q.value = 0.6; rg.gain.value = 0.05;
    rl.frequency.value = 0.13; rlg.gain.value = 0.02; rl.connect(rlg); rlg.connect(rg.gain); rm.connect(rf); rf.connect(rg); rg.connect(musicBus); rm.start(); rl.start();
    nextNote = ctx.currentTime + 2.5; nextPad = ctx.currentTime + 0.5;
    timer = setInterval(schedule, 250);
  }
  var CHORDS = [[0, 2, 4], [3, 5, 7], [-1, 2, 4], [0, 3, 4], [-3, 0, 2]];      /* scale degrees */
  function pad(when) {
    var ch = CHORDS[Math.floor(Math.random() * CHORDS.length)], dur = 11 + Math.random() * 5;
    ch.forEach(function (deg) {
      for (var k = 0; k < 2; k++) {
        var o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
        o.type = 'sawtooth'; o.frequency.value = freq(deg, 1); o.detune.value = k ? 7 : -7;
        lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 0.4;
        g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(0.022, when + 4.5); g.gain.setValueAtTime(0.022, when + dur - 5); g.gain.linearRampToValueAtTime(0, when + dur);
        o.connect(lp); lp.connect(g); g.connect(reverb); g.connect(musicBus); o.start(when); o.stop(when + dur + 0.1);
      }
    });
    return dur * 0.72;
  }
  function schedule() {
    if (!ctx || ctx.state !== 'running') return;
    var now = ctx.currentTime;
    while (nextPad < now + 0.6) nextPad += pad(nextPad);
    while (nextNote < now + 0.6) {
      /* a short phrase: a wandering line that leans back toward the tonic */
      var n = Math.random() < 0.55 ? 1 : (Math.random() < 0.6 ? 2 : 3), t = nextNote;
      for (var i = 0; i < n; i++) {
        var step = [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)];
        if (mel > 11) step = -Math.abs(step); if (mel < 3) step = Math.abs(step);
        if (Math.random() < 0.18) mel = [7, 4, 11][Math.floor(Math.random() * 3)]; else mel += step;
        var s = pluck(freq(mel, 1), t, 0.2 + Math.random() * 0.1, reverb); pluck(freq(mel, 1), t, 0.09, musicBus);
        t += [0.32, 0.48, 0.64][Math.floor(Math.random() * 3)];
      }
      nextNote = t + 1.6 + Math.random() * 3.2;
    }
  }

  /* ---------- effects ---------- */
  function env(node, when, a, d, peak) {
    node.gain.setValueAtTime(0.0001, when); node.gain.exponentialRampToValueAtTime(peak, when + a); node.gain.exponentialRampToValueAtTime(0.0001, when + a + d);
  }
  function tone(f, when, dur, vol, type, to) {
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, when);
    if (to) o.frequency.exponentialRampToValueAtTime(to, when + dur);
    env(g, when, 0.008, dur, vol); o.connect(g); g.connect(sfxBus); o.start(when); o.stop(when + dur + 0.05);
  }
  function hiss(when, dur, vol, type, f, to) {
    var s = ctx.createBufferSource(), g = ctx.createGain(), bq = ctx.createBiquadFilter(); s.buffer = noiseBuf;
    bq.type = type; bq.frequency.setValueAtTime(f, when); if (to) bq.frequency.exponentialRampToValueAtTime(to, when + dur);
    env(g, when, 0.01, dur, vol); s.connect(bq); bq.connect(g); g.connect(sfxBus); s.start(when, Math.random()); s.stop(when + dur + 0.05);
  }
  var foot = 0, lastStep = 0, engine = null;
  var FX = {
    step: function (t) { foot ^= 1; hiss(t, 0.07, 0.10, 'lowpass', foot ? 260 : 330); },
    click: function (t) { tone(880, t, 0.05, 0.05, 'sine'); },
    ticket: function (t) { hiss(t, 0.22, 0.14, 'highpass', 2400, 5200); hiss(t + 0.16, 0.1, 0.1, 'highpass', 3200); },
    door: function (t) { hiss(t, 0.9, 0.16, 'bandpass', 300, 1400); tone(92, t + 0.28, 0.25, 0.18, 'sine', 60); },
    stamp: function (t) { tone(140, t, 0.16, 0.5, 'sine', 62); hiss(t, 0.05, 0.22, 'lowpass', 1400); pluck(freq(7, 1), t + 0.09, 0.3, sfxBus); pluck(freq(11, 1), t + 0.2, 0.22, sfxBus); },
    right: function (t) { pluck(freq(4, 1), t, 0.34, sfxBus); pluck(freq(7, 1), t + 0.13, 0.34, sfxBus); },
    wrong: function (t) { pluck(freq(1, 0), t, 0.4, sfxBus); pluck(freq(0, 0), t + 0.16, 0.34, sfxBus); },
    pick: function (t) { pluck(freq(7, 1), t, 0.2, sfxBus); },
    publish: function (t) { tone(520, t, 0.09, 0.09, 'sine', 780); hiss(t, 0.25, 0.06, 'highpass', 3000); },
    like: function (t) { tone(1320 + Math.random() * 300, t, 0.05, 0.035, 'sine'); },
    fall: function (t) { tone(520, t, 2.2, 0.05, 'triangle', 150); },
    alert: function (t) { tone(740, t, 0.12, 0.1, 'square'); tone(740, t + 0.2, 0.12, 0.1, 'square'); tone(98, t, 0.3, 0.2, 'sine', 70); },
    heart: function (t) { pluck(freq(7, 1), t, 0.3, sfxBus); pluck(freq(9, 1), t + 0.12, 0.3, sfxBus); pluck(freq(11, 1), t + 0.24, 0.3, sfxBus); },
    open: function (t) { hiss(t, 0.35, 0.08, 'bandpass', 500, 1800); },
    close: function (t) { hiss(t, 0.3, 0.08, 'bandpass', 1600, 500); }
  };

  /* ---------- public ---------- */
  function start(musicSrc) {
    if (started || !on) return;
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      ctx = new AC(); started = true;
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
      sfxBus = ctx.createGain(); sfxBus.gain.value = 0.8; sfxBus.connect(master);
      reverb = ctx.createConvolver(); reverb.buffer = impulse(3.6);
      var wet = ctx.createGain(); wet.gain.value = 0.55; reverb.connect(wet); wet.connect(musicBus);
      noiseBuf = noise(2);
      musicBus.gain.linearRampToValueAtTime(0.85, ctx.currentTime + 5);
      startMusic(musicSrc);
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { started = false; ctx = null; }
  }
  function sfx(name) { if (!ctx || !on || ctx.state !== 'running' || !FX[name]) return; try { FX[name](ctx.currentTime + 0.01); } catch (e) {} }
  function walking() { var n = Date.now(); if (n - lastStep > 290) { lastStep = n; sfx('step'); } }
  function drive(go) {
    if (!ctx || !on) return;
    try {
      if (go && !engine) {
        var o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 58;
        o.frequency.linearRampToValueAtTime(84, ctx.currentTime + 1.6); lp.type = 'lowpass'; lp.frequency.value = 240;
        g.gain.value = 0; g.gain.linearRampToValueAtTime(0.09, ctx.currentTime + 0.4); o.connect(lp); lp.connect(g); g.connect(sfxBus); o.start(); engine = { o: o, g: g };
      } else if (!go && engine) {
        var e = engine; engine = null; e.o.frequency.linearRampToValueAtTime(40, ctx.currentTime + 0.5); e.g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.55); e.o.stop(ctx.currentTime + 0.6);
      }
    } catch (err) {}
  }
  function duck(yes) { if (ctx && musicBus) musicBus.gain.linearRampToValueAtTime(yes ? 0.3 : 0.85, ctx.currentTime + 0.8); }
  function set(v, musicSrc) {
    on = !!v; try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) {}
    if (on) { if (!started) start(musicSrc); else if (ctx) { ctx.resume(); if (audioEl) audioEl.play().catch(function () {}); } }
    else if (ctx) { ctx.suspend(); if (audioEl) audioEl.pause(); }
    return on;
  }
  document.addEventListener('visibilitychange', function () {
    if (!ctx || !on) return; if (document.hidden) ctx.suspend(); else ctx.resume();
  });
  return { start: start, sfx: sfx, walking: walking, drive: drive, duck: duck, set: set, isOn: function () { return on; }, running: function () { return !!ctx && ctx.state === 'running'; } };
})();

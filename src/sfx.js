// Hold the Fort — sound (from Rio Showdown /next sfx.js). WebAudio synth (from app.html, layered for impact) + Bella's announcer lines from snd/.
// Nothing plays until unlock() runs from a tap, so autoplay rules never block the game.
(function () {
  var AC = null, master = null, comp = null, echo = null, muted = false, buf = {}, last = {};
  function now() { return AC ? AC.currentTime : 0; }
  function unlock() {
    if (!AC) {
      try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
      master = AC.createGain(); master.gain.value = 0.85; master.connect(comp); comp.connect(AC.destination);
      // outdoor slap-back: a short echo off the canyon walls
      echo = AC.createDelay(1); echo.delayTime.value = 0.13; var fb = AC.createGain(); fb.gain.value = 0.22; var lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
      echo.connect(lp); lp.connect(fb); fb.connect(echo); lp.connect(master);
      ['battle', 'cannons', 'hurry', 'over', 'pick', 'repair', 'safe', 'sunk'].forEach(function (k) {
        fetch('snd/' + k + '.mp3').then(function (r) { return r.arrayBuffer(); }).then(function (a) { return new Promise(function (ok, no) { AC.decodeAudioData(a, ok, no); }); }).then(function (b) { buf[k] = b; }).catch(function () {});
      });
    }
    if (AC.state === 'suspended') AC.resume();
  }
  function out(wet) { var g = AC.createGain(); g.connect(master); if (wet) { var s = AC.createGain(); s.gain.value = wet; g.connect(s); s.connect(echo); } return g; }
  var nbuf = null;
  function noiseBuf() { if (nbuf) return nbuf; var n = AC.sampleRate * 2; nbuf = AC.createBuffer(1, n, AC.sampleRate); var d = nbuf.getChannelData(0); for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return nbuf; }
  function noise(dur, freq, gain, type, opt) {
    opt = opt || {}; var t = now() + (opt.at || 0);
    var s = AC.createBufferSource(); s.buffer = noiseBuf(); s.loop = true;
    var f = AC.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.setValueAtTime(freq, t); if (opt.f1) f.frequency.exponentialRampToValueAtTime(opt.f1, t + dur); f.Q.value = opt.q || 0.8;
    var g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + (opt.atk || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out(opt.wet)); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function tone(f0, f1, dur, gain, type, opt) {
    opt = opt || {}; var t = now() + (opt.at || 0);
    var o = AC.createOscillator(), g = AC.createGain(); o.type = type || 'triangle';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    if (opt.vib) { var l = AC.createOscillator(), lg = AC.createGain(); l.frequency.value = opt.vib; lg.gain.value = f0 * 0.012; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur); }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + (opt.atk || 0.005)); g.gain.setValueAtTime(gain, t + (opt.hold || 0)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var dst = out(opt.wet); if (opt.lp) { var f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = opt.lp; o.connect(f); f.connect(g); } else o.connect(g);
    g.connect(dst); o.start(t); o.stop(t + dur + 0.05);
  }
  function gate(k, ms) { var n = performance.now(); if (last[k] && n - last[k] < ms) return false; last[k] = n; return true; }
  var S = {
    shot: function (v) { if (!gate('shot', 55)) return; v = v || 1; noise(0.05, 2800, 0.28 * v, 'bandpass', { q: 0.7 }); noise(0.18, 600, 0.26 * v, 'lowpass', { wet: 0.4 }); tone(260, 60, 0.07, 0.12 * v); },
    rifle: function () { if (!gate('rifle', 70)) return; noise(0.04, 3500, 0.32, 'bandpass'); noise(0.35, 900, 0.3, 'lowpass', { f1: 200, wet: 0.6 }); tone(180, 45, 0.12, 0.18); },
    gat: function () { if (!gate('gat', 60)) return; noise(0.035, 3000, 0.2, 'bandpass'); noise(0.08, 700, 0.16); },
    melee: function () { if (!gate('melee', 60)) return; noise(0.06, 1200, 0.22, 'bandpass', { q: 2 }); tone(140, 60, 0.09, 0.2, 'sine'); },
    hit: function () { if (!gate('hit', 45)) return; tone(190, 70, 0.06, 0.12); noise(0.04, 1800, 0.08, 'bandpass'); },
    throw: function () { if (!gate('throw', 80)) return; noise(0.22, 900, 0.07, 'bandpass', { f1: 2400, q: 3 }); },
    glass: function () { noise(0.25, 5200, 0.16, 'highpass'); tone(2400, 1800, 0.12, 0.05, 'sine', { at: 0.01 }); tone(3100, 2600, 0.1, 0.04, 'sine', { at: 0.04 }); noise(0.4, 900, 0.12, 'lowpass', { at: 0.03 }); },
    // impact layering: sub thump + crunch + rumble tail + debris crackle
    boom: function (size) {
      if (!gate('boom', 40)) return; size = size || 1;
      tone(95, 28, 0.55 * size, 0.55 * Math.min(1.4, size), 'sine');
      noise(0.12, 1600, 0.45 * size, 'lowpass', { f1: 300 });
      noise(0.9 * size, 320, 0.5 * size, 'lowpass', { f1: 60, wet: 0.7, atk: 0.01 });
      for (var i = 0; i < 4; i++) noise(0.05, 4000 + Math.random() * 2000, 0.05 * size, 'highpass', { at: 0.15 + Math.random() * 0.5 });
    },
    cannon: function () { tone(70, 24, 0.7, 0.6, 'sine'); noise(0.1, 2200, 0.4, 'lowpass', { f1: 200 }); noise(1.0, 200, 0.6, 'lowpass', { f1: 50, wet: 0.9 }); },
    whistle: function () { if (!gate('whistle', 120)) return; tone(1700, 380, 0.7, 0.05, 'sine'); },
    big: function () { tone(60, 20, 1.3, 0.7, 'sine'); noise(0.2, 2000, 0.6, 'lowpass', { f1: 200 }); noise(1.8, 260, 0.8, 'lowpass', { f1: 40, wet: 1, atk: 0.02 }); for (var i = 0; i < 9; i++) noise(0.07, 3000 + Math.random() * 3000, 0.07, 'highpass', { at: 0.2 + Math.random() * 1.1 }); },
    drop: function () { tone(330, 540, 0.08, 0.12); noise(0.18, 500, 0.18, 'lowpass', { at: 0.05 }); tone(110, 50, 0.15, 0.2, 'sine', { at: 0.05 }); },
    card: function () { noise(0.12, 2500, 0.1, 'bandpass', { f1: 6000, q: 2 }); tone(500, 900, 0.08, 0.06); },
    pick: function () { tone(700, 980, 0.05, 0.07); },
    ice: function () { tone(1600, 500, 0.6, 0.12, 'sine'); noise(0.6, 6000, 0.14, 'highpass'); tone(2400, 2000, 0.3, 0.05, 'sine', { at: 0.1 }); },
    no: function () { tone(170, 110, 0.15, 0.18, 'square', { lp: 900 }); tone(150, 100, 0.15, 0.14, 'square', { lp: 900, at: 0.11 }); },
    herd: function () { for (var i = 0; i < 10; i++) noise(0.12, 180 + Math.random() * 100, 0.35, 'lowpass', { at: i * 0.13 }); noise(1.6, 120, 0.45, 'lowpass', { wet: 0.5 }); tone(160, 120, 0.5, 0.1, 'sawtooth', { lp: 700, at: 0.2, vib: 6 }); },
    volley: function () { for (var i = 0; i < 8; i++) { noise(0.04, 3000, 0.16, 'bandpass', { at: i * 0.04 + Math.random() * 0.03 }); } noise(0.5, 700, 0.3, 'lowpass', { wet: 0.8 }); },
    bugle: function () { // charge call: G4 C5 E5 G5 . E5 G5
      var n = [[392, 0, 0.14], [523, 0.15, 0.14], [659, 0.3, 0.14], [784, 0.45, 0.32], [659, 0.8, 0.12], [784, 0.93, 0.5]];
      n.forEach(function (q) { tone(q[0], q[0] * 0.995, q[2] + 0.05, 0.16, 'sawtooth', { at: q[1], lp: 2200, vib: 5.5, atk: 0.02, hold: q[2] * 0.7, wet: 0.6 }); tone(q[0] * 2, q[0] * 2, q[2], 0.04, 'square', { at: q[1], lp: 3000, atk: 0.02, hold: q[2] * 0.6 }); });
    },
    rally: function () { tone(220, 880, 0.5, 0.12, 'sine', { wet: 0.6 }); noise(0.6, 1200, 0.2, 'bandpass', { f1: 5000 }); },
    fuse: function () { noise(1.5, 5000, 0.12, 'highpass', { atk: 0.05 }); for (var i = 0; i < 12; i++) noise(0.02, 7000, 0.08, 'highpass', { at: Math.random() * 1.4 }); },
    alarm: function () { for (var i = 0; i < 3; i++) { tone(880, 880, 0.16, 0.1, 'square', { at: i * 0.32, lp: 2500 }); tone(660, 660, 0.14, 0.1, 'square', { at: i * 0.32 + 0.16, lp: 2500 }); } },
    rumble: function () { noise(2.2, 160, 0.35, 'lowpass', { atk: 0.3 }); for (var i = 0; i < 10; i++) noise(0.06, 900, 0.1, 'bandpass', { at: i * 0.2, q: 4 }); },
    collapse: function () { noise(2.4, 400, 0.7, 'lowpass', { f1: 60, wet: 1, atk: 0.05 }); for (var i = 0; i < 16; i++) noise(0.08, 1500 + Math.random() * 2500, 0.15, 'bandpass', { at: 0.1 + Math.random() * 1.6, q: 3 }); tone(48, 22, 2, 0.5, 'sine'); },
    tick: function () { tone(1200, 1200, 0.04, 0.06, 'square', { lp: 3000 }); },
    star: function (i) { tone(660 * Math.pow(1.26, i || 0), 1320 * Math.pow(1.26, i || 0), 0.25, 0.14, 'triangle', { wet: 0.5 }); noise(0.3, 6000, 0.08, 'highpass'); },
    fanfare: function (win) {
      var n = win ? [[523, 0], [659, 0.12], [784, 0.24], [1046, 0.4]] : [[392, 0], [349, 0.22], [311, 0.44], [262, 0.7]];
      n.forEach(function (q, i) { tone(q[0], q[0], i === 3 ? 0.9 : 0.24, 0.15, 'sawtooth', { at: q[1], lp: 2400, vib: 5, atk: 0.02, hold: 0.15, wet: 0.6 }); });
    },
    splash: function (v) { if (!gate('splash', 60)) return; v = v || 1; noise(0.5 * v, 1800, 0.3 * v, 'bandpass', { f1: 400, q: 0.6 }); noise(0.9, 600, 0.18 * v, 'lowpass', { at: 0.05, f1: 200 }); tone(420, 120, 0.12, 0.08, 'sine'); for (var i = 0; i < 5; i++) noise(0.05, 3000 + Math.random() * 2000, 0.05 * v, 'bandpass', { at: 0.12 + Math.random() * 0.4, q: 3 }); },
    crumble: function () { if (!gate('crumble', 70)) return; noise(0.08, 1400, 0.4, 'lowpass', { f1: 300 }); tone(90, 40, 0.3, 0.35, 'sine'); for (var i = 0; i < 9; i++) noise(0.05, 900 + Math.random() * 2400, 0.12, 'bandpass', { at: 0.04 + Math.random() * 0.5, q: 3 }); noise(0.8, 300, 0.2, 'lowpass', { at: 0.05, wet: 0.5 }); },
    place: function (n) { if (!gate('place', 40)) return; tone(150, 60, 0.12, 0.38, 'sine'); noise(0.06, 900, 0.28, 'lowpass', { f1: 200 }); noise(0.3, 500, 0.12, 'lowpass', { at: 0.03 }); tone(520 + (n || 0) * 60, 640 + (n || 0) * 60, 0.06, 0.05, 'triangle', { at: 0.02 }); },
    rot: function () { if (!gate('rot', 50)) return; noise(0.07, 2200, 0.1, 'bandpass', { q: 2, f1: 3800 }); tone(380, 520, 0.05, 0.06, 'triangle'); },
    secured: function () { var n = [[392, 0], [523, 0.1], [659, 0.2], [784, 0.3], [1046, 0.46]]; n.forEach(function (q, i) { tone(q[0], q[0], i === 4 ? 0.9 : 0.22, 0.13, 'sawtooth', { at: q[1], lp: 2600, vib: 5, atk: 0.02, hold: 0.12, wet: 0.7 }); tone(q[0] * 1.5, q[0] * 1.5, 0.2, 0.04, 'triangle', { at: q[1] }); }); noise(0.9, 6000, 0.06, 'highpass', { at: 0.4 }); },
    raider: function () { if (!gate('raider', 300)) return; tone(300, 520, 0.18, 0.08, 'sawtooth', { lp: 1400, vib: 9 }); tone(360, 620, 0.2, 0.06, 'sawtooth', { lp: 1400, vib: 7, at: 0.15 }); },
    dig: function () { if (!gate('dig', 120)) return; noise(0.05, 2500, 0.18, 'bandpass', { q: 4 }); tone(240, 160, 0.06, 0.1, 'square', { lp: 1200 }); },
    reload: function () { if (!gate('reload', 120)) return; noise(0.03, 3000, 0.07, 'bandpass', { q: 5 }); noise(0.03, 2000, 0.06, 'bandpass', { q: 5, at: 0.06 }); },
    countdown: function (hi) { tone(hi ? 880 : 440, hi ? 880 : 440, hi ? 0.5 : 0.18, 0.15, 'square', { lp: 2000 }); }
  };
  function play(k, a) { if (muted || !AC || AC.state !== 'running' || !S[k]) return; try { S[k](a); } catch (e) {} }
  function say(k) { if (muted || !AC || !buf[k]) return; var s = AC.createBufferSource(); s.buffer = buf[k]; var g = AC.createGain(); g.gain.value = 1.3; s.connect(g); g.connect(comp); s.start(); }
  window.SFX = { unlock: unlock, play: play, say: say, mute: function (m) { muted = m; }, get muted() { return muted; } };
})();

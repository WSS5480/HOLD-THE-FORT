// Hold the Fort — procedural textures (particles, decals). Copied from Rio Showdown /next tex.js. Drawn once at boot into canvas textures.
(function () {
  var PI = Math.PI, TAU = Math.PI * 2;
  function mk(sc, key, w, h, fn) { if (sc.textures.exists(key)) sc.textures.remove(key); var t = sc.textures.createCanvas(key, w, h), c = t.getContext(); fn(c, w, h); t.refresh(); return t; }
  function rnd(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function radial(c, x, y, r, stops) { var g = c.createRadialGradient(x, y, 0, x, y, r); stops.forEach(function (s) { g.addColorStop(s[0], s[1]); }); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function star(c, x, y, r, r2, n) { c.beginPath(); for (var i = 0; i < n * 2; i++) { var a = -Math.PI / 2 + i * Math.PI / n, q = i % 2 ? r2 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); }

  function make(sc) {
    var R = rnd(7);
    mk(sc, 'soft', 64, 64, function (c) { radial(c, 32, 32, 32, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.6)'], [1, 'rgba(255,255,255,0)']]); });
    mk(sc, 'glow', 128, 128, function (c) { radial(c, 64, 64, 64, [[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,0.75)'], [0.5, 'rgba(255,255,255,0.22)'], [1, 'rgba(255,255,255,0)']]); });
    mk(sc, 'smoke', 96, 96, function (c) {
      for (var i = 0; i < 14; i++) { var a = R() * TAU, d = R() * 22, r = 14 + R() * 16; radial(c, 48 + Math.cos(a) * d, 48 + Math.sin(a) * d, r, [[0, 'rgba(255,255,255,0.55)'], [0.6, 'rgba(255,255,255,0.25)'], [1, 'rgba(255,255,255,0)']]); }
    });
    mk(sc, 'spark', 32, 6, function (c) { var g = c.createLinearGradient(0, 0, 32, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,1)'); c.fillStyle = g; rr(c, 0, 1, 32, 4, 2); c.fill(); });
    mk(sc, 'dot', 12, 12, function (c) { radial(c, 6, 6, 6, [[0, '#fff'], [0.6, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']]); });
    mk(sc, 'ring', 128, 128, function (c) { var g = c.createRadialGradient(64, 64, 40, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.72, 'rgba(255,255,255,0.15)'); g.addColorStop(0.88, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
    mk(sc, 'ringthin', 128, 128, function (c) { c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath(); c.arc(64, 64, 60, 0, TAU); c.stroke(); });
    mk(sc, 'flash', 128, 128, function (c) {
      radial(c, 64, 64, 64, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,250,220,0.8)'], [1, 'rgba(255,240,200,0)']]);
      c.globalCompositeOperation = 'lighter'; c.fillStyle = 'rgba(255,255,230,0.6)';
      for (var i = 0; i < 10; i++) { var a = i / 10 * TAU + R() * 0.3, l = 40 + R() * 24; c.beginPath(); c.moveTo(64 + Math.cos(a + 0.12) * 8, 64 + Math.sin(a + 0.12) * 8); c.lineTo(64 + Math.cos(a) * l, 64 + Math.sin(a) * l); c.lineTo(64 + Math.cos(a - 0.12) * 8, 64 + Math.sin(a - 0.12) * 8); c.fill(); }
    });
    mk(sc, 'muzzle', 48, 32, function (c) {
      c.globalCompositeOperation = 'lighter'; radial(c, 8, 16, 14, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,200,80,0)']]);
      c.fillStyle = 'rgba(255,230,140,0.95)'; c.beginPath(); c.moveTo(4, 10); c.lineTo(48, 16); c.lineTo(4, 22); c.fill();
      c.fillStyle = 'rgba(255,170,60,0.8)'; c.beginPath(); c.moveTo(6, 4); c.lineTo(30, 16); c.lineTo(6, 28); c.fill();
    });
    mk(sc, 'tracer', 64, 4, function (c) { var g = c.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, 'rgba(255,220,140,0)'); g.addColorStop(0.8, 'rgba(255,240,190,0.9)'); g.addColorStop(1, 'rgba(255,255,255,1)'); c.fillStyle = g; c.fillRect(0, 0, 64, 4); });
    mk(sc, 'ember', 16, 16, function (c) { radial(c, 8, 8, 8, [[0, 'rgba(255,255,220,1)'], [0.4, 'rgba(255,170,40,0.9)'], [1, 'rgba(255,80,0,0)']]); });
    mk(sc, 'glint', 24, 24, function (c) { c.fillStyle = '#fff'; star(c, 12, 12, 12, 1.6, 4); c.fill(); radial(c, 12, 12, 5, [[0, '#fff'], [1, 'rgba(255,255,255,0)']]); });
    mk(sc, 'shadow', 64, 32, function (c) { c.save(); c.scale(1, 0.5); radial(c, 32, 32, 32, [[0, 'rgba(0,0,0,0.75)'], [0.55, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]); c.restore(); });
    mk(sc, 'cloud', 256, 160, function (c) { c.save(); c.scale(1, 160 / 256); for (var i = 0; i < 9; i++) { var x = 60 + R() * 136, y = 70 + R() * 116, r = 40 + R() * 40; radial(c, x, y, r, [[0, 'rgba(0,0,0,0.6)'], [1, 'rgba(0,0,0,0)']]); } c.restore(); });
    mk(sc, 'crater', 96, 64, function (c) {
      c.save(); c.scale(1, 64 / 96); radial(c, 48, 48, 48, [[0, 'rgba(20,12,6,0.85)'], [0.45, 'rgba(40,24,12,0.6)'], [0.8, 'rgba(60,40,20,0.18)'], [1, 'rgba(0,0,0,0)']]);
      for (var i = 0; i < 18; i++) { var a = R() * TAU, d = 20 + R() * 24; c.fillStyle = 'rgba(25,15,8,' + (0.3 + R() * 0.4) + ')'; c.beginPath(); c.arc(48 + Math.cos(a) * d, 48 + Math.sin(a) * d, 1.5 + R() * 3, 0, TAU); c.fill(); }
      c.restore();
    });
    // fireball: turbulent hot core -> orange -> deep red edge (normal blend so it reads on bright sand)
    mk(sc, 'fireball', 128, 128, function (c) {
      for (var i = 0; i < 22; i++) { var a = R() * TAU, d = R() * 30, r = 18 + R() * 22; radial(c, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r, [[0, 'rgba(255,170,60,0.9)'], [0.6, 'rgba(220,70,10,0.75)'], [1, 'rgba(120,20,0,0)']]); }
      for (i = 0; i < 10; i++) { var a2 = R() * TAU, d2 = R() * 16, r2 = 10 + R() * 14; radial(c, 64 + Math.cos(a2) * d2, 64 + Math.sin(a2) * d2, r2, [[0, 'rgba(255,250,210,1)'], [0.5, 'rgba(255,210,90,0.85)'], [1, 'rgba(255,140,30,0)']]); }
    });
    mk(sc, 'puff', 128, 128, function (c) { // dense billowing smoke
      for (var i = 0; i < 18; i++) { var a = R() * TAU, d = R() * 30, r = 16 + R() * 20, g = 40 + R() * 40 | 0; radial(c, 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r, [[0, 'rgba(' + g + ',' + (g - 4) + ',' + (g - 8) + ',0.85)'], [0.7, 'rgba(' + g + ',' + g + ',' + g + ',0.45)'], [1, 'rgba(0,0,0,0)']]); }
      for (i = 0; i < 8; i++) { var a3 = -PI * 0.75 + R() * 0.8, d3 = 10 + R() * 20; radial(c, 64 + Math.cos(a3) * d3, 64 + Math.sin(a3) * d3, 10 + R() * 8, [[0, 'rgba(140,130,120,0.5)'], [1, 'rgba(140,130,120,0)']]); }
    });
    mk(sc, 'ringthick', 160, 160, function (c) { c.lineWidth = 12; c.strokeStyle = 'rgba(60,30,0,0.55)'; c.beginPath(); c.arc(80, 82, 70, 0, TAU); c.stroke(); var g = c.createLinearGradient(0, 0, 0, 160); g.addColorStop(0, '#fff3b0'); g.addColorStop(1, '#e09a18'); c.strokeStyle = g; c.lineWidth = 8; c.beginPath(); c.arc(80, 80, 70, 0, TAU); c.stroke(); });
    mk(sc, 'chev', 32, 24, function (c) { c.fillStyle = 'rgba(70,40,0,0.6)'; c.beginPath(); c.moveTo(2, 22); c.lineTo(16, 6); c.lineTo(30, 22); c.lineTo(24, 22); c.lineTo(16, 13); c.lineTo(8, 22); c.fill(); c.fillStyle = '#ffd84a'; c.beginPath(); c.moveTo(2, 19); c.lineTo(16, 3); c.lineTo(30, 19); c.lineTo(24, 19); c.lineTo(16, 10); c.lineTo(8, 19); c.fill(); });
    mk(sc, 'hat', 40, 40, function (c) { // cowboy hat seen from above
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.ellipse(21, 22, 18, 15, 0, 0, TAU); c.fill();
      radial(c, 20, 20, 18, [[0, '#8a6038'], [0.75, '#6b4626'], [1, '#3e2814']]);
      radial(c, 20, 19, 9, [[0, '#a8794a'], [0.8, '#7a5230'], [1, '#4a3018']]);
      c.strokeStyle = '#2a1a0c'; c.lineWidth = 1.5; c.beginPath(); c.arc(20, 19, 9.5, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(20, 11); c.lineTo(20, 27); c.stroke();
    });
    mk(sc, 'beam', 64, 256, function (c) { var g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.6, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0.9)'); c.fillStyle = g; var h = c.createLinearGradient(0, 0, 64, 0); c.fillRect(0, 0, 64, 256); c.globalCompositeOperation = 'destination-in'; h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.5, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = h; c.fillRect(0, 0, 64, 256); });
    mk(sc, 'stain', 64, 40, function (c) { c.save(); c.scale(1, 40 / 64); radial(c, 32, 32, 30, [[0, 'rgba(50,25,10,0.5)'], [1, 'rgba(0,0,0,0)']]); c.restore(); });
    // debris frames: wood splinters, stones
    mk(sc, 'debris', 48, 12, function (c) {
      c.fillStyle = '#6b4a2b'; c.fillRect(1, 4, 10, 4); c.fillStyle = '#8a6a44'; c.fillRect(1, 4, 10, 1.5);
      c.fillStyle = '#7d7468'; c.beginPath(); c.moveTo(14, 2); c.lineTo(22, 4); c.lineTo(20, 10); c.lineTo(13, 9); c.fill();
      c.fillStyle = '#5a4030'; c.beginPath(); c.moveTo(26, 3); c.lineTo(34, 6); c.lineTo(28, 10); c.fill();
      c.fillStyle = '#9b8f7d'; c.beginPath(); c.arc(41, 6, 4, 0, TAU); c.fill();
    });
    var dt = sc.textures.get('debris'); for (var i = 0; i < 4; i++) dt.add(i, 0, i * 12, 0, 12, 12);
    mk(sc, 'chunk', 16, 16, function (c) { c.fillStyle = '#5b4632'; c.beginPath(); c.moveTo(2, 4); c.lineTo(12, 1); c.lineTo(15, 10); c.lineTo(6, 15); c.fill(); c.fillStyle = 'rgba(255,255,255,0.25)'; c.beginPath(); c.moveTo(2, 4); c.lineTo(12, 1); c.lineTo(9, 6); c.fill(); });
    // birds: wings up/down
    mk(sc, 'bird', 48, 14, function (c) {
      c.strokeStyle = '#1a1410'; c.lineWidth = 2.2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(1, 3); c.quadraticCurveTo(7, 9, 12, 9); c.quadraticCurveTo(17, 9, 23, 3); c.stroke();
      c.beginPath(); c.moveTo(25, 11); c.quadraticCurveTo(30, 6, 36, 7); c.quadraticCurveTo(42, 6, 47, 11); c.stroke();
    });
    var bt = sc.textures.get('bird'); bt.add(0, 0, 0, 0, 24, 14); bt.add(1, 0, 24, 0, 24, 14);
    mk(sc, 'tumble', 48, 48, function (c) {
      c.strokeStyle = 'rgba(120,88,48,0.95)'; c.lineWidth = 1.4;
      for (var i = 0; i < 46; i++) { var a = R() * TAU, b = a + 1 + R() * 2.5, r = 8 + R() * 14; c.beginPath(); c.arc(24 + (R() - 0.5) * 6, 24 + (R() - 0.5) * 6, r, a, b); c.stroke(); }
      c.strokeStyle = 'rgba(70,50,25,0.9)'; for (i = 0; i < 18; i++) { var a2 = R() * TAU, r2 = 4 + R() * 18; c.beginPath(); c.arc(24, 24, r2, a2, a2 + 1.2); c.stroke(); }
    });
    // Dynamite Wagon (top-down, faces down)
    mk(sc, 'wagon', 72, 112, function (c) {
      c.fillStyle = '#1b130c'; [[6, 18], [56, 18], [6, 78], [56, 78]].forEach(function (p) { rr(c, p[0], p[1], 10, 22, 3); c.fill(); });
      c.fillStyle = '#3a2717'; rr(c, 14, 10, 44, 86, 5); c.fill();
      for (var i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#6f4b2a' : '#7d5532'; c.fillRect(17, 13 + i * 13.5, 38, 12); }
      c.fillStyle = '#5a3c22'; c.fillRect(33, 96, 6, 16);
      // barrels + dynamite crates
      [[26, 28], [46, 28]].forEach(function (p) { radial(c, p[0], p[1], 9, [[0, '#9a6b3c'], [0.8, '#5d3b1d'], [1, '#2a1a0c']]); c.strokeStyle = '#2b2b2b'; c.lineWidth = 1.5; c.beginPath(); c.arc(p[0], p[1], 6, 0, TAU); c.stroke(); });
      c.fillStyle = '#b8261b'; for (i = 0; i < 6; i++) { rr(c, 19 + i * 6, 46, 5, 22, 2); c.fill(); }
      c.fillStyle = '#e0d2b0'; c.fillRect(19, 54, 35, 4); c.fillStyle = '#b8261b'; for (i = 0; i < 6; i++) { rr(c, 19 + i * 6, 72, 5, 18, 2); c.fill(); }
      c.fillStyle = '#e8d8a8'; c.font = 'bold 9px sans-serif'; c.fillText('TNT', 26, 85);
      c.strokeStyle = '#2a1c10'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(36, 46); c.quadraticCurveTo(44, 38, 40, 30); c.stroke();
    });
    mk(sc, 'bottle', 14, 26, function (c) { c.fillStyle = '#58c43c'; rr(c, 2, 9, 10, 16, 4); c.fill(); c.fillStyle = '#3e8a2a'; c.fillRect(5, 2, 4, 8); c.fillStyle = '#8b5a2b'; c.fillRect(5, 0, 4, 3); c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillRect(4, 11, 2, 10); });
    mk(sc, 'dstick', 10, 26, function (c) { c.fillStyle = '#c42a1c'; rr(c, 1, 6, 8, 20, 3); c.fill(); c.fillStyle = '#e8d9b0'; c.fillRect(1, 13, 8, 3); c.strokeStyle = '#222'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(5, 6); c.lineTo(6, 0); c.stroke(); });
    mk(sc, 'ball', 20, 20, function (c) { radial(c, 10, 10, 10, [[0, '#6d6d6d'], [0.35, '#3a3a3a'], [1, '#0d0d0d']]); c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); c.arc(7, 7, 2.5, 0, TAU); c.fill(); });
    mk(sc, 'keg', 30, 30, function (c) { radial(c, 15, 15, 14, [[0, '#b07a44'], [0.75, '#6a4220'], [1, '#2b1a0b']]); c.strokeStyle = '#2b2b2b'; c.lineWidth = 2; c.beginPath(); c.arc(15, 15, 9, 0, TAU); c.stroke(); c.fillStyle = '#e8d9b0'; c.font = 'bold 8px sans-serif'; c.fillText('XXX', 8, 18); });
    // cattle (top-down, faces down)
    mk(sc, 'cow', 34, 56, function (c) {
      c.fillStyle = '#4b2e1a'; c.beginPath(); c.ellipse(17, 26, 12, 20, 0, 0, TAU); c.fill();
      c.fillStyle = '#efe6d6'; c.beginPath(); c.ellipse(13, 22, 5, 7, 0.4, 0, TAU); c.fill(); c.beginPath(); c.ellipse(21, 33, 4, 5, -0.3, 0, TAU); c.fill();
      c.fillStyle = '#3a2214'; c.beginPath(); c.ellipse(17, 47, 7, 7, 0, 0, TAU); c.fill();
      c.strokeStyle = '#e9dcc0'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(3, 41); c.quadraticCurveTo(10, 48, 17, 45); c.quadraticCurveTo(24, 48, 31, 41); c.stroke();
    });
    mk(sc, 'rubble', 128, 112, function (c) {
      c.save(); c.scale(1, 0.85); radial(c, 64, 70, 62, [[0, 'rgba(20,12,6,0.85)'], [0.7, 'rgba(40,26,14,0.5)'], [1, 'rgba(0,0,0,0)']]); c.restore();
      for (var i = 0; i < 70; i++) {
        var a = R() * TAU, d = Math.pow(R(), 0.7) * 46, x = 64 + Math.cos(a) * d, y = 58 + Math.sin(a) * d * 0.8, s = 3 + R() * 9, g = 70 + R() * 70 | 0;
        c.fillStyle = R() < 0.45 ? 'rgb(' + (g + 30) + ',' + (g * 0.7 | 0) + ',' + (g * 0.45 | 0) + ')' : 'rgb(' + g + ',' + (g - 6) + ',' + (g - 14) + ')';
        c.save(); c.translate(x, y); c.rotate(R() * TAU); c.fillRect(-s / 2, -s / 3, s, s * 0.66); c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(-s / 2, s / 6, s, s * 0.16); c.restore();
      }
      c.strokeStyle = '#2d1e12'; c.lineWidth = 3; for (i = 0; i < 6; i++) { var a3 = R() * TAU, d3 = 10 + R() * 30; c.beginPath(); c.moveTo(64 + Math.cos(a3) * d3, 58 + Math.sin(a3) * d3 * 0.8); c.lineTo(64 + Math.cos(a3 + 0.5) * (d3 + 16), 58 + Math.sin(a3 + 0.5) * (d3 + 16) * 0.8); c.stroke(); }
    });
    mk(sc, 'ice', 64, 64, function (c) { c.strokeStyle = 'rgba(220,245,255,0.95)'; c.lineWidth = 3; for (var i = 0; i < 6; i++) { var a = i / 6 * TAU; c.beginPath(); c.moveTo(32, 32); c.lineTo(32 + Math.cos(a) * 28, 32 + Math.sin(a) * 28); c.stroke(); c.beginPath(); c.moveTo(32 + Math.cos(a) * 16, 32 + Math.sin(a) * 16); c.lineTo(32 + Math.cos(a + 0.4) * 22, 32 + Math.sin(a + 0.4) * 22); c.moveTo(32 + Math.cos(a) * 16, 32 + Math.sin(a) * 16); c.lineTo(32 + Math.cos(a - 0.4) * 22, 32 + Math.sin(a - 0.4) * 22); c.stroke(); } });
    mk(sc, 'badge', 128, 128, function (c) { // Ranger star badge
      radial(c, 64, 64, 60, [[0, '#fff3c4'], [0.6, '#e2b24a'], [1, '#8a5b14']]);
      c.fillStyle = '#5a3a0c'; star(c, 64, 66, 46, 19, 5); c.fill();
      var g = c.createLinearGradient(30, 20, 100, 110); g.addColorStop(0, '#fff6cf'); g.addColorStop(0.5, '#e8b649'); g.addColorStop(1, '#a8701c'); c.fillStyle = g; star(c, 64, 63, 42, 17, 5); c.fill();
      c.fillStyle = '#7a4e10'; c.beginPath(); c.arc(64, 63, 10, 0, TAU); c.fill(); c.fillStyle = '#ffe9a8'; c.beginPath(); c.arc(62, 61, 7, 0, TAU); c.fill();
    });
    mk(sc, 'caustic', 128, 64, function (c) {
      c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1.2;
      for (var i = 0; i < 26; i++) { var y = R() * 64, x = R() * 128, l = 10 + R() * 22; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y - 2 - R() * 2, x + l, y); c.stroke(); if (x + l > 128) { c.beginPath(); c.moveTo(x - 128, y); c.quadraticCurveTo(x - 128 + l / 2, y - 3, x - 128 + l, y); c.stroke(); } }
    });
    mk(sc, 'grain', 128, 128, function (c) { var d = c.createImageData(128, 128); for (var i = 0; i < d.data.length; i += 4) { var v = R() * 255 | 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 22; } c.putImageData(d, 0, 0); });
    mk(sc, 'arrow', 48, 48, function (c) { c.fillStyle = 'rgba(255,60,40,0.95)'; c.beginPath(); c.moveTo(24, 46); c.lineTo(4, 22); c.lineTo(15, 22); c.lineTo(15, 2); c.lineTo(33, 2); c.lineTo(33, 22); c.lineTo(44, 22); c.closePath(); c.fill(); });
    mk(sc, 'hex', 32, 32, function (c) { c.fillStyle = 'rgba(255,255,255,0.9)'; star(c, 16, 16, 15, 6, 6); c.fill(); });
  }


  // red edge vignette (your tower is hit) and dark vignette, sized to the screen
  function vignette(sc, key, w, h, rgb, inner) {
    mk(sc, key, Math.ceil(w), Math.ceil(h), function (c) {
      // elliptical: scale a circle to the screen so the edges darken evenly
      c.save(); c.translate(w / 2, h / 2); c.scale(w / h, 1);
      var r = h * 0.5 * 1.42, g = c.createRadialGradient(0, 0, r * (inner || 0.5), 0, 0, r);
      g.addColorStop(0, 'rgba(' + rgb + ',0)'); g.addColorStop(0.55, 'rgba(' + rgb + ',0.28)'); g.addColorStop(1, 'rgba(' + rgb + ',1)'); c.fillStyle = g; c.fillRect(-r * 2, -r, r * 4, r * 2); c.restore();
    });
  }
  window.TEX = { make: make, vignette: vignette, mk: mk, rr: rr, radial: radial, star: star };
})();

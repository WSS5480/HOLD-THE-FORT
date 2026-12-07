// Hold the Fort — the board: painted ground, walls, forts, cannons, boats, rafts, raiders, shells, and every effect.
// Everything visible is synced from the engine state each frame (syncWorld); engine events (onEvent) add the motion,
// impact and sound on top. Art is a data swap (see build.js): painted files in art/new win, fallbacks keep it playable.
(function () {
  'use strict';
  var F = window.Fort, SFX = window.SFX, TEX = window.TEX;
  var PI = Math.PI, TAU = PI * 2;
  var WEST = '"Rockwell Extra Bold", Rockwell, "Bookman Old Style", Georgia, "Times New Roman", serif';
  var FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function hexLerp(c1, c2, t) { var r = lerp(c1 >> 16 & 255, c2 >> 16 & 255, t), g = lerp(c1 >> 8 & 255, c2 >> 8 & 255, t), b = lerp(c1 & 255, c2 & 255, t); return (r << 16) | (g << 8) | (b | 0); }
  function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15); return (n >>> 0) / 4294967296; }
  var tapped = false; // browsers refuse vibrate before the first tap (and log it); stay quiet until then
  function buzz(p) { if (!tapped) return; try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }
  var ART = window.ART || {}, SHEETS = window.SHEETS || {}, ANIM = window.ANIM || {};
  var painted = function (k) { return !!(ART[k] && ART[k].painted); };
  var SHEETKEYS = { boat1: 1, boat2: 1, raft: 1 };
  var POLES = [[0.719, 0.0], [0.7625, 0.051], [0.785, 0.0]]; // painted flagpole tips in fort1..3 (measured from the alpha)

  var W = window.FW = {};
  W.buzz = buzz; W.tapped = function () { tapped = true; }; W.WEST = WEST; W.FONT = FONT;

  // ======================================================================= art
  W.preloadArt = function () {
    var L = this.load;
    Object.keys(ART).forEach(function (k) { L.image('a_' + k, ART[k].src); });
    L.image('s_cannon', 'art/anim/cannon_b.webp'); L.image('s_bandits', 'art/anim/bandits_f.webp');
  };
  // cut a 4x3 sheet into frames and measure each frame's painted bounds (frames drift inside their cells)
  W.cutSheet = function (key, cols, rows, thr) {
    thr = thr || 60;
    var t = this.textures.get(key), src = t.getSourceImage(), fw = Math.floor(src.width / cols), fh = Math.floor(src.height / rows);
    var cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height; var c = cv.getContext('2d'); c.drawImage(src, 0, 0);
    var bb = [];
    for (var i = 0; i < cols * rows; i++) {
      var x0 = (i % cols) * fw, y0 = Math.floor(i / cols) * fh; t.add(i, 0, x0, y0, fw, fh);
      var d = c.getImageData(x0, y0, fw, fh).data, mx = fw, my = fh, Mx = -1, My = -1, sx = 0, n = 0;
      for (var y = 0; y < fh; y += 2) for (var x = 0; x < fw; x += 2) if (d[(y * fw + x) * 4 + 3] > thr) { if (x < mx) mx = x; if (x > Mx) Mx = x; if (y < my) my = y; if (y > My) My = y; sx += x; n++; }
      bb.push(Mx < 0 ? [0, 0, fw, fh, fw / 2] : [mx, my, Mx + 2, My + 2, sx / n]);
    }
    return { key: key, fw: fw, fh: fh, bb: bb, cols: cols };
  };
  W.prepArt = function () {
    var sc = this; this.SH = {};
    // sheets: painted 4x3 grids (row 0 steaming, row 1 firing, row 2 sinking); optional json: swap, size, turn
    Object.keys(SHEETKEYS).forEach(function (k) {
      if (!painted(k) || !sc.textures.exists('a_' + k)) return;
      var j = SHEETS[k] || {}, m = sc.cutSheet('a_' + k, 4, 3, j.alpha || 200), fr = [];
      for (var i = 0; i < 12; i++) fr.push(i);
      Object.keys(j.swap || {}).forEach(function (a) { fr[+a] = j.swap[a]; });
      m.rows = [fr.slice(0, 4), fr.slice(4, 8), fr.slice(8, 12)]; m.j = j; sc.SH[k] = m;
    });
    this.SH.cannon = this.cutSheet('s_cannon', 4, 3); this.SH.bandits = this.cutSheet('s_bandits', 4, 3);
    // walls are autotiled from the painted block: sand top + timber cap on every exposed edge + adobe/stone face on the
    // south side, so a ring reads as one continuous rampart instead of a row of crates (see wallTex)
    this.wallH = 0.8; this.wallM = 0.34; this.wallK = 1 + this.wallH + this.wallM; this.wallTexs = {};
    this.wallKey = this.wallTex(15, 0);
    this.rubbleKey = painted('rubble') ? 'a_rubble' : 'rubble';
    this.craterKey = painted('crater') ? 'a_crater' : 'crater';
    // fort ruin fallback: the fort painting darkened, top knocked off
    if (!painted('fort_ruin')) {
      var fs = this.textures.get('a_fort1').getSourceImage();
      TEX.mk(this, 'fortruin', fs.width, fs.height, function (c, w, h) {
        c.save(); c.beginPath(); c.moveTo(0, h * 0.42); for (var x = 0; x <= w; x += w / 10) c.lineTo(x, h * (0.36 + Math.random() * 0.14)); c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.clip();
        c.filter = 'brightness(0.45) sepia(0.4)'; c.drawImage(fs, 0, 0); c.restore();
      });
    }
    this.ruinKey = painted('fort_ruin') ? 'a_fort_ruin' : 'fortruin';
    // raft fallback: lashed logs
    if (!this.SH.raft) TEX.mk(this, 'raftfb', 96, 120, function (c) {
      for (var i = 0; i < 5; i++) { var x = 10 + i * 16, g = c.createLinearGradient(x, 0, x + 15, 0); g.addColorStop(0, '#3e2412'); g.addColorStop(0.5, '#8a5a30'); g.addColorStop(1, '#3a2210'); c.fillStyle = g; TEX.rr(c, x, 8 + (i % 2) * 6, 15, 100, 7); c.fill(); }
      c.strokeStyle = '#c8a870'; c.lineWidth = 3; [30, 84].forEach(function (y) { c.beginPath(); c.moveTo(8, y); c.lineTo(90, y); c.stroke(); });
    });
    // flag (blue field, gold star): flies over every fort you hold
    TEX.mk(this, 'flag', 48, 34, function (c) {
      var g = c.createLinearGradient(0, 0, 0, 34); g.addColorStop(0, '#2f6fc8'); g.addColorStop(1, '#173f88'); c.fillStyle = g; c.fillRect(0, 0, 48, 34);
      c.fillStyle = '#ffd24a'; TEX.star(c, 20, 17, 11, 4.6, 5); c.fill(); c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(0, 0, 48, 4); c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, 30, 48, 4);
    });
    TEX.mk(this, 'wsh', 40, 40, function (c) { c.filter = 'blur(5px)'; c.fillStyle = 'rgba(0,0,0,0.9)'; c.fillRect(8, 8, 24, 24); });
    TEX.mk(this, 'px', 4, 4, function (c) { c.fillStyle = '#fff'; c.fillRect(0, 0, 4, 4); });
    TEX.mk(this, 'cross', 96, 96, function (c) {
      c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 7; c.beginPath(); c.arc(48, 48, 30, 0, TAU); c.stroke();
      c.strokeStyle = '#fff'; c.lineWidth = 3.5; c.beginPath(); c.arc(48, 48, 30, 0, TAU); c.stroke();
      [[48, 4, 48, 26], [48, 70, 48, 92], [4, 48, 26, 48], [70, 48, 92, 48]].forEach(function (l) { c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 6; c.beginPath(); c.moveTo(l[0], l[1]); c.lineTo(l[2], l[3]); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(l[0], l[1]); c.lineTo(l[2], l[3]); c.stroke(); });
      c.fillStyle = '#ff4a2a'; c.beginPath(); c.arc(48, 48, 4, 0, TAU); c.fill();
    });
    TEX.mk(this, 'spray', 48, 96, function (c) { // water column
      for (var i = 0; i < 30; i++) { var y = Math.random() * 90, w = (1 - y / 96) * 6 + 2, x = 24 + (Math.random() - 0.5) * (8 + y * 0.35); TEX.radial(c, x, 96 - y, w * 2.4, [[0, 'rgba(255,255,255,0.85)'], [1, 'rgba(220,240,255,0)']]); }
    });
    TEX.mk(this, 'foam', 64, 32, function (c) { c.save(); c.scale(1, 0.5); TEX.radial(c, 32, 32, 30, [[0, 'rgba(255,255,255,0)'], [0.55, 'rgba(255,255,255,0.0)'], [0.75, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']]); c.restore(); });
  };

  // ======================================================================= build
  W.buildWorld = function () {
    var sc = this, L = this.L, ADD = Phaser.BlendModes.ADD;
    // ground: the painting's river band (GROUND.top..bank of its height) is laid exactly on the engine's water rows; the
    // land below continues as a mirrored copy where the painting runs out (tall boards), and it stretches to the screen width
    var gs = this.textures.get('a_ground').getSourceImage(), G = SHEETS.ground || (painted('ground') ? { top: 0.035, bank: 0.272 } : { top: 0, bank: 0.2 });
    var ky = F.WATER * this.uy / ((G.bank - G.top) * gs.height), kx = Math.max(ky, this.VW / gs.width);
    var gy = this.Y(0) - G.top * gs.height * ky;
    L.back.add(this.add.rectangle(0, 0, this.VW, this.VH, 0x3a2e1c).setOrigin(0));
    this.groundImg = this.add.image(this.VW / 2, gy, 'a_ground').setOrigin(0.5, 0).setScale(kx, ky); L.back.add(this.groundImg);
    var gEnd = gy + gs.height * ky;
    if (gEnd < this.VH) L.back.add(this.add.image(this.VW / 2, gEnd - 1, 'a_ground').setOrigin(0.5, 0).setScale(kx, ky).setFlipY(true));
    this.gTop = gy; this.gBot = gEnd;
    // river life: drifting caustics + glints over the water rows
    var ry0 = Math.max(0, this.Y(0) - this.uy * 2), ry1 = this.Y(F.WATER) - this.uy * 0.2;
    this.caus = [0, 1].map(function (i) {
      var t = sc.add.tileSprite(0, ry0, sc.VW, ry1 - ry0, 'caustic').setOrigin(0).setBlendMode(ADD).setAlpha(i ? 0.14 : 0.22).setTint(i ? 0xffffff : 0xc8f4ff);
      if (i) { t.tileScaleX = 1.7; t.tileScaleY = 1.3; } L.water.add(t); return t;
    });
    this.riverY = [ry0, ry1];
    // territory wash + grid
    this.wakeG = this.add.graphics(); L.water.add(this.wakeG); this.trails = [];
    this.terrG = this.add.graphics(); L.terr.add(this.terrG); this.terrSig = '';
    this.gridG = this.add.graphics(); L.terr.add(this.gridG); this.drawGrid(); this.gridG.setAlpha(0);
    this.ghostG = this.add.graphics(); L.top.add(this.ghostG);
    this.ringG = this.add.graphics(); L.top.add(this.ringG); // reload rings sit above every smoke and flash
    this.markG = this.add.graphics(); L.low.add(this.markG);
    // particles (Rio's set, plus water)
    function em(layer, tex, cfg) { var e = sc.add.particles(0, 0, tex, Object.assign({ emitting: false }, cfg)); layer.add(e); return e; }
    var velRot = { onEmit: function (p) { return Phaser.Math.RadToDeg(Math.atan2(p.velocityY, p.velocityX)); }, onUpdate: function (p) { return Phaser.Math.RadToDeg(Math.atan2(p.velocityY, p.velocityX)); } };
    this.P = {
      spark: em(L.fx, 'spark', { lifespan: { min: 180, max: 480 }, speed: { min: 140, max: 420 }, angle: { min: 0, max: 360 }, scaleX: { start: 0.9, end: 0.1 }, scaleY: { start: 0.8, end: 0.3 }, rotate: velRot, gravityY: 260, tint: [0xfff1b0, 0xffc040, 0xff8a20, 0xffffff], blendMode: ADD, maxParticles: 260 }),
      ember: em(L.fx, 'dot', { lifespan: { min: 500, max: 1300 }, speed: { min: 50, max: 210 }, angle: { min: 0, max: 360 }, gravityY: -40, scale: { start: 0.55, end: 0 }, tint: [0xffc040, 0xff8a20, 0xffe080], blendMode: ADD, maxParticles: 160 }),
      fire: em(L.fx, 'soft', { lifespan: { min: 280, max: 620 }, speedY: { min: -70, max: -30 }, speedX: { min: -12, max: 12 }, scale: { start: 0.42, end: 0.05 }, alpha: { start: 0.9, end: 0 }, tint: [0xffd36a, 0xff8a24, 0xff5a10], blendMode: ADD, maxParticles: 260 }),
      smoke: em(L.smoke, 'smoke', { lifespan: { min: 700, max: 1500 }, speedX: { min: 10, max: 34 }, speedY: { min: -30, max: -8 }, scale: { start: 0.26, end: 0.95 }, alpha: { start: 0.42, end: 0 }, rotate: { min: 0, max: 360 }, tint: [0x6a625a, 0x8a8278, 0xa49c90], maxParticles: 200 }),
      steam: em(L.smoke, 'smoke', { lifespan: { min: 1600, max: 2600 }, speedY: { min: -14, max: -4 }, speedX: { min: 14, max: 26 }, scale: { start: 0.14, end: 0.8 }, alpha: { start: 0.42, end: 0 }, rotate: { min: 0, max: 360 }, tint: [0x8a847c, 0xa8a29a, 0x6e6862], maxParticles: 160 }),
      dust: em(L.smoke, 'smoke', { lifespan: { min: 500, max: 1100 }, speed: { min: 20, max: 90 }, angle: { min: 0, max: 360 }, scale: { start: 0.16, end: 0.55 }, alpha: { start: 0.55, end: 0 }, rotate: { min: 0, max: 360 }, tint: [0xc9a46c, 0xb08a58, 0xd8bb88], maxParticles: 260 }),
      debris: em(L.fx, 'debris', { frame: [0, 1, 2, 3], lifespan: { min: 500, max: 1000 }, speed: { min: 150, max: 340 }, angle: { min: 200, max: 340 }, gravityY: 560, rotate: { start: 0, end: 720 }, scale: { min: 0.6, max: 1.2 }, alpha: { start: 1, end: 0.6 }, maxParticles: 200 }),
      stone: em(L.fx, 'chunk', { lifespan: { min: 600, max: 1100 }, speed: { min: 120, max: 300 }, angle: { min: 210, max: 330 }, gravityY: 620, rotate: { start: 0, end: 540 }, scale: { min: 0.45, max: 1.0 }, tint: [0xb8a890, 0x9a8a74, 0xd0c0a0], maxParticles: 200 }),
      drop: em(L.fx, 'dot', { lifespan: { min: 500, max: 900 }, speed: { min: 60, max: 220 }, angle: { min: 230, max: 310 }, gravityY: 520, scale: { start: 0.7, end: 0.2 }, tint: [0xffffff, 0xdff4ff, 0xbfe8ff], alpha: { start: 0.95, end: 0.2 }, maxParticles: 260 }),
      stackL: em(L.smoke, 'smoke', { lifespan: { min: 1600, max: 2800 }, speedX: { min: -30, max: -14 }, speedY: { min: -22, max: -10 }, scale: { start: 0.12, end: 0.75 }, alpha: { start: 0.55, end: 0 }, rotate: { min: 0, max: 360 }, tint: [0x2a2622, 0x3e3934, 0x55504a], maxParticles: 220 }),
      stackR: em(L.smoke, 'smoke', { lifespan: { min: 1600, max: 2800 }, speedX: { min: 14, max: 30 }, speedY: { min: -22, max: -10 }, scale: { start: 0.12, end: 0.75 }, alpha: { start: 0.55, end: 0 }, rotate: { min: 0, max: 360 }, tint: [0x2a2622, 0x3e3934, 0x55504a], maxParticles: 220 }),
      spray: em(L.units, 'dot', { lifespan: { min: 250, max: 450 }, speed: { min: 20, max: 55 }, angle: { min: 240, max: 300 }, gravityY: 260, scale: { start: 0.35, end: 0.1 }, alpha: { start: 0.8, end: 0 }, tint: 0xeef8ff, maxParticles: 120 }),
      bubble: em(L.water, 'dot', { lifespan: { min: 300, max: 700 }, speed: { min: 2, max: 8 }, angle: { min: 0, max: 360 }, scale: { start: 0.15, end: 0.5 }, alpha: { start: 0.9, end: 0 }, tint: 0xeaf8ff, maxParticles: 200 }),
      wake: em(L.water, 'soft', { lifespan: { min: 500, max: 1100 }, speed: { min: 2, max: 14 }, angle: { min: 0, max: 360 }, scale: { start: 0.12, end: 0.42 }, alpha: { start: 0.5, end: 0 }, tint: 0xf2faff, maxParticles: 300 }),
      glint: em(L.water, 'glint', { lifespan: { min: 300, max: 800 }, scale: { start: 0, end: 0.45, ease: 'Sine.easeInOut', yoyo: true }, alpha: { start: 1, end: 0 }, blendMode: ADD, maxParticles: 40, tint: 0xeaffff }),
      gold: em(L.fx, 'glint', { lifespan: { min: 500, max: 1000 }, speedY: { min: -70, max: -25 }, speedX: { min: -20, max: 20 }, scale: { start: 0.6, end: 0 }, rotate: { min: 0, max: 180 }, tint: [0xffe27a, 0xffc230, 0xffffff], blendMode: ADD, maxParticles: 200 })
    };
    this.P.glint.addEmitZone({ type: 'random', source: new Phaser.Geom.Rectangle(0, ry0, this.VW, ry1 - ry0) }); this.P.glint.frequency = 140; this.P.glint.start();
    // light: one multiply wash (day -> dusk over the rounds), warm sun glow, vignette, breach pulse, white flash
    this.shade = this.add.image(0, 0, 'px').setOrigin(0).setDisplaySize(this.VW, this.VH).setBlendMode(Phaser.BlendModes.MULTIPLY).setTint(0xffffff); L.sky.add(this.shade);
    this.sun = this.add.image(this.VW * 0.95, this.VH * 0.02, 'glow').setDisplaySize(this.VW * 1.9, this.VW * 1.9).setBlendMode(ADD).setTint(0xffb060).setAlpha(0.12); L.sky.add(this.sun);
    TEX.vignette(this, 'vig', this.VW, this.VH, '15,6,0', 0.62); L.sky.add(this.add.image(0, 0, 'vig').setOrigin(0).setAlpha(0.5));
    TEX.vignette(this, 'vigred', this.VW, this.VH, '255,30,10', 0.55); this.vigRed = this.add.image(0, 0, 'vigred').setOrigin(0).setAlpha(0); L.sky.add(this.vigRed);
    this.flash = this.add.image(0, 0, 'px').setOrigin(0).setDisplaySize(this.VW, this.VH).setAlpha(0); L.sky.add(this.flash);
    this.cross = this.add.image(0, 0, 'cross').setDisplaySize(46, 46).setVisible(false); L.top.add(this.cross);
    this.leadRing = this.add.image(0, 0, 'ringthin').setTint(0xffd24a).setDisplaySize(30, 18).setVisible(false); L.top.add(this.leadRing);
    // forts
    this.fortV = F.newGame(1).forts.map(function (f, i) { return new FortView(sc, i, f); });
  };
  // one wall tile for a neighbour mask (1 N, 2 E, 4 S, 8 W = that side is open) and a variant; drawn at 2x.
  // Three-quarter stone rampart: the cell's footprint is the walkway (raised by wallH), open edges carry a raised stone
  // parapet with merlons that throw small shadows on the walkway, the south side shows a tall coursed-stone face, and open
  // east/west ends show a dark side. Block seams always fall on the tile edges, so runs and corners join without a break.
  W.wallTex = function (mask, v) {
    var key = 'wt_' + mask + '_' + v; if (this.textures.exists(key)) return key;
    var Q = 2, ux = this.ux, uy = this.uy, TW = Math.ceil(ux * Q), top = Math.round(uy * Q), FH = Math.round(uy * this.wallH * Q);
    var pH = Math.round(uy * 0.15 * Q), mH = Math.round(uy * 0.19 * Q), HEAD = pH + mH, TH = HEAD + top + FH, bd = Math.max(4, Math.round(TW * 0.2));
    var src = this.textures.get('a_wall').getSourceImage(), pt = painted('wall'), R = rngT(mask * 31 + v * 7 + 3);
    var faceSrc = pt ? [84, 92, 96, 58] : [0, 0, 96, 96], sandSrc = pt ? [62 + v * 6, 24, 60, 22] : [0, 0, 96, 96];
    TEX.mk(this, key, TW, TH, function (c) {
      c.translate(0, HEAD);
      // --- coursed stone, used for the south face and the parapet fronts
      function stone(x, y, w, h, courses, dark) {
        c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
        c.drawImage(src, faceSrc[0], faceSrc[1], faceSrc[2], faceSrc[3], x, y, w, h);
        c.fillStyle = 'rgba(70,52,36,0.55)'; c.fillRect(x, y, w, h); // pull the painting toward weathered limestone
        var ch = h / courses;
        for (var k = 0; k < courses; k++) {
          var yy = y + k * ch, n = 2 + ((k + v) % 2), cuts = [0], i;
          for (i = 1; i < n; i++) cuts.push(Math.round(w * (i / n + (R() - 0.5) * 0.18)));
          cuts.push(w);
          for (i = 0; i < n; i++) {
            var bx = x + cuts[i], bw = cuts[i + 1] - cuts[i], t = 150 + R() * 50 | 0;
            c.fillStyle = 'rgba(' + t + ',' + (t * 0.86 | 0) + ',' + (t * 0.68 | 0) + ',0.5)'; c.fillRect(bx + 1, yy + 1, bw - 2, ch - 2);
            c.fillStyle = 'rgba(255,240,215,0.32)'; c.fillRect(bx + 1, yy + 1, bw - 2, Math.max(1, ch * 0.14)); // lit top lip
            c.fillStyle = 'rgba(30,18,8,0.35)'; c.fillRect(bx + 1, yy + ch - Math.max(1.5, ch * 0.16), bw - 2, Math.max(1.5, ch * 0.16));
            c.fillStyle = 'rgba(28,18,10,0.9)'; c.fillRect(bx, yy, 1.5, ch); // mortar
          }
          c.fillStyle = 'rgba(28,18,10,0.9)'; c.fillRect(x, yy, w, 1.5);
        }
        var g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(0,0,0,' + (dark ? 0.1 : 0.0) + ')'); g.addColorStop(1, 'rgba(15,8,2,' + (dark ? 0.55 : 0.42) + ')'); c.fillStyle = g; c.fillRect(x, y, w, h);
        c.restore();
      }
      function slab(x, y, w, h, lite) { // a lit stone top
        c.fillStyle = lite ? '#d9c39c' : '#c4ab84'; c.fillRect(x, y, w, h);
        c.drawImage(src, sandSrc[0], sandSrc[1], sandSrc[2] * 0.5, sandSrc[3], x, y, w, h); c.fillStyle = 'rgba(235,215,180,0.45)'; c.fillRect(x, y, w, h);
        c.fillStyle = 'rgba(255,248,230,0.55)'; c.fillRect(x, y, w, 1.5); c.fillRect(x, y, 1.5, h);
        c.strokeStyle = 'rgba(40,24,10,0.55)'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      }
      // --- south face: tall coursed stone with a darker footing and the cap's shadow line
      stone(0, top, TW, FH, 3, false);
      c.fillStyle = 'rgba(20,12,6,0.55)'; c.fillRect(0, top + FH - Math.max(2, FH * 0.1), TW, Math.max(2, FH * 0.1));
      // --- walkway: packed earth, darker than the prairie, darkest along its inner edges
      c.fillStyle = '#6e5236'; c.fillRect(0, 0, TW, top);
      c.globalAlpha = 0.5; c.drawImage(src, sandSrc[0], sandSrc[1], sandSrc[2], sandSrc[3], 0, 0, TW, top); c.globalAlpha = 1;
      c.fillStyle = 'rgba(60,38,20,0.35)'; c.fillRect(0, 0, TW, top);
      // --- parapets on open edges (raised by pH), merlons on top (raised by mH more), shadows cast to the south-east
      var shw = Math.max(3, Math.round(TW * 0.12));
      function sh(x, y, w, h) { c.fillStyle = 'rgba(15,8,2,0.42)'; c.fillRect(x, y, w, h); }
      if (mask & 1) sh(0, bd, TW, shw);
      if (mask & 8) sh(bd, 0, shw, top);
      // west/east parapets (back to front so the corners overlap right)
      function sideRail(x) { slab(x, -pH, bd, top, true); stone(x, top - pH, bd, pH, 1, true); }
      function merlonsH(y0) { // two merlons along a north/south rail whose top face starts at y0
        [[0.08, 0.36], [0.56, 0.36]].forEach(function (m) {
          var x = Math.round(TW * m[0]), w = Math.round(TW * m[1]);
          sh(x + w, y0 - mH + 2, 2.5, bd + mH - 2);
          slab(x, y0 - mH, w, bd, true); stone(x, y0 - mH + bd, w, mH, 1, true);
        });
      }
      function merlonsV(x0) {
        [[0.1, 0.32], [0.58, 0.32]].forEach(function (m) {
          var y = Math.round(top * m[0]), h = Math.round(top * m[1]);
          slab(x0, y - pH - mH, bd, h, true); stone(x0, y - pH - mH + h, bd, mH, 1, true);
        });
      }
      if (mask & 1) { slab(0, -pH, TW, bd, true); stone(0, bd - pH, TW, pH, 1, true); }
      if (mask & 8) sideRail(0);
      if (mask & 2) sideRail(TW - bd);
      if (mask & 1) merlonsH(-pH);
      if (mask & 8) merlonsV(0);
      if (mask & 2) merlonsV(TW - bd);
      if (mask & 4) { slab(0, top - bd - pH, TW, bd, true); stone(0, top - pH, TW, pH, 1, true); merlonsH(top - bd - pH); }
      // --- open east/west ends: the outer side of the wall in shade, full height
      if (mask & 8) { var g1 = c.createLinearGradient(0, 0, Math.max(3, TW * 0.08), 0); g1.addColorStop(0, 'rgba(10,6,2,0.75)'); g1.addColorStop(1, 'rgba(10,6,2,0)'); c.fillStyle = g1; c.fillRect(0, -pH, Math.max(3, TW * 0.08), top + FH + pH); }
      if (mask & 2) { var g2 = c.createLinearGradient(TW, 0, TW - Math.max(3, TW * 0.1), 0); g2.addColorStop(0, 'rgba(10,6,2,0.85)'); g2.addColorStop(1, 'rgba(10,6,2,0)'); c.fillStyle = g2; c.fillRect(TW - Math.max(3, TW * 0.1), -pH, Math.max(3, TW * 0.1), top + FH + pH); }
      // crisp line where the walkway meets the face
      c.fillStyle = 'rgba(15,8,3,0.7)'; c.fillRect(0, top - 1, TW, 2);
    });
    return key;
  };
  function rngT(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  W.wallMask = function (i) {
    var c = i % F.COLS, r = (i - c) / F.COLS, has = this.wallV;
    return (r > 0 && has.get(i - F.COLS) ? 0 : 1) | (c < F.COLS - 1 && has.get(i + 1) ? 0 : 2) | (r < F.ROWS - 1 && has.get(i + F.COLS) ? 0 : 4) | (c > 0 && has.get(i - 1) ? 0 : 8);
  };
  W.refreshWall = function (i) {
    var w = this.wallV.get(i); if (!w || w.dropping) return;
    w.img.setTexture(this.wallTex(this.wallMask(i), w.v));
  };
  W.refreshAround = function (i) { this.refreshWall(i); this.refreshWall(i - 1); this.refreshWall(i + 1); this.refreshWall(i - F.COLS); this.refreshWall(i + F.COLS); };
  W.drawGrid = function () {
    var g = this.gridG; g.clear(); g.lineStyle(1, 0xfff2d0, 0.35);
    for (var c = 0; c <= F.COLS; c++) g.lineBetween(this.X(c), this.Y(F.WATER), this.X(c), this.Y(F.ROWS));
    for (var r = F.WATER; r <= F.ROWS; r++) g.lineBetween(this.X(0), this.Y(r), this.X(F.COLS), this.Y(r));
  };

  // ======================================================================= new game: clear the board
  W.newGame = function (seed) {
    var sc = this;
    if (this.wallV) this.wallV.forEach(function (w) { w.img.destroy(); w.sh.destroy(); });
    if (this.rubV) this.rubV.forEach(function (r) { r.destroy(); });
    [this.canV, this.boatV, this.raftV, this.raidV, this.shellV, this.teleV].forEach(function (m) { if (m) m.forEach(function (v) { v.destroy(); }); });
    (this.decals || []).forEach(function (d) { d.destroy(); });
    (this.fires || []).forEach(function (f) { f.destroy(); });
    Object.keys(this.P).forEach(function (k) { if (k !== 'glint') sc.P[k].killAll(); });
    this.s = F.newGame(seed); this.s.ev = [];
    this.wallV = new Map(); this.rubV = new Map(); this.canV = new Map(); this.boatV = new Map(); this.raftV = new Map(); this.raidV = new Map(); this.shellV = new Map(); this.teleV = new Map();
    this.decals = []; this.fires = []; this.trails = []; (this.foamPool || []).forEach(function (o) { o.setVisible(false); }); (this.slicks || []).forEach(function (o) { o.destroy(); }); this.slicks = []; this.dropQ = {}; this.terrSig = ''; this.terrG.clear(); this.sweeps = [];
    this.fortV.forEach(function (f) { f.reset(); });
    this.slowT = 0; this.speed = 1; this.freeze = 0; this.lastSunk = -9; this.lastSay = {};
  };

  // ======================================================================= per-frame sync
  W.syncWorld = function (dt, rdt) {
    var s = this.s, sc = this, i;
    this.ambient(rdt);
    // walls: diff against the engine; new blocks drop in (staggered when a piece/ring event queued them), lost blocks crumble
    for (i = 0; i < F.COLS * F.ROWS; i++) {
      var has = s.walls[i], v = this.wallV.get(i);
      if (has && !v) this.addWall(i);
      else if (!has && v) this.crumble(i);
    }
    this.syncTerr();
    // cannons
    var seen = {};
    s.cannons.forEach(function (k) { seen[k.id] = 1; var cv = sc.canV.get(k.id); if (!cv) { cv = new CannonView(sc, k); sc.canV.set(k.id, cv); } cv.update(dt, k); });
    this.canV.forEach(function (cv, id) { if (!seen[id]) { cv.destroy(); sc.canV.delete(id); } });
    // boats
    seen = {};
    s.ships.forEach(function (q) { seen[q.id] = 1; var bv = sc.boatV.get(q.id); if (!bv && (q.sink > 0 || q.queued)) return; if (!bv) { bv = new BoatView(sc, q); sc.boatV.set(q.id, bv); } bv.update(dt, q); });
    this.boatV.forEach(function (bv, id) { if (!seen[id] && !bv.leaving) bv.gone(); if (bv.dead) sc.boatV.delete(id); else if (bv.leaving) bv.update(dt, null); });
    // rafts + raiders
    seen = {};
    s.rafts.forEach(function (q) { seen[q.id] = 1; if (q.delay > 0) return; var rv = sc.raftV.get(q.id); if (!rv) { rv = new RaftView(sc, q); sc.raftV.set(q.id, rv); } rv.update(dt, q); });
    this.raftV.forEach(function (rv, id) { if (!seen[id] && !rv.leaving) rv.gone(); if (rv.dead) sc.raftV.delete(id); else if (rv.leaving) rv.update(dt, null); });
    seen = {};
    s.raiders.forEach(function (q) { seen[q.id] = 1; var rv = sc.raidV.get(q.id); if (!rv) { rv = new RaiderView(sc, q); sc.raidV.set(q.id, rv); } rv.update(dt, q); });
    this.raidV.forEach(function (rv, id) { if (!seen[id] && !rv.leaving) rv.gone(); if (rv.dead) sc.raidV.delete(id); else if (rv.leaving) rv.update(dt, null); });
    this.teleV.forEach(function (tv, id) { tv.update(rdt); if (tv.dead) sc.teleV.delete(id); });
    // shells
    seen = {};
    s.shots.forEach(function (sh) { seen[sh.id] = 1; var v = sc.shellV.get(sh.id); if (!v) { v = new ShellView(sc, sh); sc.shellV.set(sh.id, v); } v.update(sh); });
    this.shellV.forEach(function (v, id) { if (!seen[id]) { v.destroy(); sc.shellV.delete(id); } });
    // forts
    this.fortV.forEach(function (fv, k) { fv.update(rdt, s.forts[k]); });
    // reload rings
    this.drawWakes(rdt);
    this.drawRings();
  };
  W.ambient = function (dt) {
    var sc = this, t = this.gt;
    this.caus.forEach(function (c, i) { c.tilePositionX += dt * (i ? -10 : 15); c.tilePositionY += dt * (i ? 2 : -1.2); });
    // day -> dusk across the rounds (a slow ease, never jumps)
    var r = this.s ? this.s.round : 1, p = clamp((r - 1) / 5, 0, 1);
    var want = p < 0.5 ? hexLerp(0xffffff, 0xffd8b0, p * 2) : hexLerp(0xffd8b0, 0xb89ac8, (p - 0.5) * 2);
    this.shadeCol = this.shadeCol === undefined ? want : hexLerp(this.shadeCol, want, Math.min(1, dt * 0.6));
    this.shade.setTint(this.shadeCol); this.sun.setAlpha(0.1 + p * 0.22).setTint(p < 0.5 ? 0xffb060 : 0xff7a40);
    this.dusk = p;
  };

  // ------------------------------------------------------------------ walls
  W.addWall = function (i) {
    var c = i % F.COLS, r = (i - c) / F.COLS, x = this.X(c + 0.5), y = this.Y(r + 1), ux = this.ux, uy = this.uy, sc = this;
    var v = Math.floor(hash(i * 7 + 3) * 3), w = { v: v };
    this.wallV.set(i, w);
    var img = this.add.image(x, y, this.wallTex(this.wallMask(i), v)).setOrigin(0.5, 1).setDisplaySize(ux + 0.6, uy * this.wallK).setDepth(y);
    img.setTint(hexLerp(0xffffff, 0xe8d8c0, hash(i * 3 + 1))); this.L.units.add(img);
    var sh = this.add.image(x + ux * 0.28, y + uy * 0.16, 'wsh').setDisplaySize(ux * 1.25, uy * 0.62).setAlpha(0.42); this.L.low.add(sh);
    w.img = img; w.sh = sh; w.bs = [img.scaleX, img.scaleY];
    var rub = this.rubV.get(i); if (rub) { this.tweens.add({ targets: rub, alpha: 0, duration: 200, onComplete: function () { rub.destroy(); } }); this.rubV.delete(i); }
    var q = this.dropQ[i];
    if (q === undefined) { this.refreshAround(i); return w; }
    delete this.dropQ[i];
    // drop in: falls from above, lands with a thud, squash, dust; the joins with its neighbours close on landing
    w.dropping = true; img.y = y - uy * 2.6; img.setAlpha(0); sh.setAlpha(0);
    this.tweens.add({ targets: img, y: y, alpha: 1, duration: 200, delay: q, ease: 'Quad.easeIn', onComplete: function () {
      w.dropping = false; sc.refreshAround(i);
      sc.burst('dust', 5, x, y - uy * 0.1); sc.tweens.add({ targets: img, scaleY: w.bs[1] * 0.82, scaleX: w.bs[0] * 1.06, duration: 60, yoyo: true, ease: 'Quad.easeOut' });
      sc.tweens.add({ targets: sh, alpha: 0.42, duration: 120 });
      if (!sc.dropSnd || sc.gt - sc.dropSnd > 0.05) { sc.dropSnd = sc.gt; SFX.play('place', (sc.dropN = (sc.dropN || 0) + 1) % 5); }
    } });
    return w;
  };
  W.crumble = function (i) {
    var w = this.wallV.get(i); this.wallV.delete(i); this.refreshAround(i);
    var c = i % F.COLS, r = (i - c) / F.COLS, x = this.X(c + 0.5), y = this.Y(r + 1), ux = this.ux, uy = this.uy, sc = this;
    var img = w.img; img.setTint(0xfff0d8);
    this.tweens.add({ targets: img, x: x + 3, duration: 35, yoyo: true, repeat: 2 });
    this.tweens.add({ targets: img, scaleY: w.bs[1] * 0.25, scaleX: w.bs[0] * 1.15, alpha: 0, delay: 90, duration: 260, ease: 'Quad.easeIn', onComplete: function () { img.destroy(); } });
    this.tweens.add({ targets: w.sh, alpha: 0, duration: 300, onComplete: function () { w.sh.destroy(); } });
    var rub = this.add.image(x, y - uy * 0.35, this.rubbleKey).setAlpha(0); rub.setScale(ux * 1.25 / rub.frame.width).setRotation((hash(i) - 0.5) * 0.4); this.L.low.add(rub);
    this.tweens.add({ targets: rub, alpha: 0.95, delay: 120, duration: 200 });
    this.rubV.set(i, rub);
    this.burst('stone', 9, x, y - uy * 0.5); this.burst('dust', 10, x, y - uy * 0.4);
  };

  // ------------------------------------------------------------------ territory wash + sweep when a ring closes
  W.syncTerr = function () {
    var s = this.s, sig = s.terr.join('');
    if (sig === this.terrSig) return; this.terrSig = sig;
    var g = this.terrG, ux = this.ux, uy = this.uy; g.clear();
    g.fillStyle(0xffd27a, 0.16);
    for (var i = 0; i < F.COLS * F.ROWS; i++) if (s.terr[i]) { var c = i % F.COLS, r = (i - c) / F.COLS; g.fillRect(this.X(c), this.Y(r), ux, uy); }
    // gold edge where the territory meets a wall
    g.lineStyle(2, 0xffe6a0, 0.55);
    for (i = 0; i < F.COLS * F.ROWS; i++) if (s.terr[i]) {
      var c2 = i % F.COLS, r2 = (i - c2) / F.COLS, x = this.X(c2), y = this.Y(r2);
      if (!s.terr[i - F.COLS]) g.lineBetween(x, y, x + ux, y);
      if (!s.terr[i + F.COLS]) g.lineBetween(x, y + uy, x + ux, y + uy);
      if (c2 === 0 || !s.terr[i - 1]) g.lineBetween(x, y, x, y + uy);
      if (c2 === F.COLS - 1 || !s.terr[i + 1]) g.lineBetween(x + ux, y, x + ux, y + uy);
    }
  };
  W.sweep = function (cells, ox, oy) { // light up newly held squares in a wave from the closing piece
    var sc = this, ux = this.ux, uy = this.uy;
    cells.forEach(function (p) {
      var d = Math.hypot(p[0] + 0.5 - ox, p[1] + 0.5 - oy), x = sc.X(p[0] + 0.5), y = sc.Y(p[1] + 0.5);
      var q = sc.img(sc.L.terr, 'px').setPosition(x, y).setDisplaySize(ux, uy).setTint(0xffe08a).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
      sc.tweens.add({ targets: q, alpha: 0.75, duration: 90, delay: d * 45, yoyo: true, hold: 60, onComplete: function () { q.setVisible(false); } });
      sc.time.delayedCall(d * 45, function () { if (Math.random() < 0.5 * sc.fxk) sc.P.gold.emitParticleAt(x, y, 1); });
    });
  };

  // ======================================================================= events -> motion, impact, sound
  W.onEvent = function (e) {
    var sc = this, s = this.s, ux = this.ux, uy = this.uy, k;
    this.evc[e.e] = (this.evc[e.e] || 0) + 1;
    var title = this.mode === 'title';
    switch (e.e) {
      case 'pick':
        e.walls.forEach(function (p, j) { var a = Math.atan2(p[1] - s.forts[e.i].r - 1, p[0] - s.forts[e.i].c - 1); sc.dropQ[F.idx(p[0], p[1])] = 80 + ((a + PI) / TAU) * 900; });
        this.fortV[e.i].claim();
        if (!title) { SFX.say('pick'); buzz(20); }
        break;
      case 'cannon': var cv = this.canV.get(e.id); if (!title) { SFX.play('drop'); buzz(12); } break;
      case 'piece':
        e.cells.forEach(function (p, j) { sc.dropQ[F.idx(p[0], p[1])] = j * 45; });
        if (!title) buzz(14);
        this.lastPiece = e.cells;
        break;
      case 'closed':
        var pc = this.lastPiece || e.cells, ox = 0, oy = 0; pc.forEach(function (p) { ox += p[0] + 0.5; oy += p[1] + 0.5; }); ox /= pc.length; oy /= pc.length;
        this.time.delayedCall(220, function () { sc.sweep(e.cells, ox, oy); });
        if (title) break;
        this.floatText(this.X(ox), this.Y(oy) - uy, '+' + e.cells.length + ' SQUARES', '#ffe08a', 15);
        if (e.forts.length) { this.time.delayedCall(260, function () { sc.banner('FORT SECURED!', '#ffd24a', true); SFX.play('secured'); sc.say('safe', 3); buzz([20, 40, 30]); }); e.forts.forEach(function (i) { sc.fortV[i].claim(); }); }
        else SFX.play('star', 1);
        break;
      case 'phase':
        if (title) break;
        if (e.p === 'cannons') { /* one written instruction only: the HUD label + hint say what to do; the banner just names the round */ if (s.round > 1) this.banner(s.cannonsLeft ? 'ROUND ' + s.round : 'NO ROOM FOR MORE CANNONS', '#ffe9b0'); this.say('cannons', 6); }
        if (e.p === 'battle') { this.banner('BATTLE!', '#ff8a4a', true); SFX.play('alarm'); this.say('battle', 0); buzz([30, 30, 30]); }
        if (e.p === 'repair') {
          this.banner('REBUILD!', '#9fe0ff', true); this.say('repair', 0); this.hurried = false;
          // the first piece is in the tray from the first frame of the phase, with a little pop
          this.trayK = 1; this.trayBlocks.forEach(function (b) { b.setAlpha(1); }); this.trayPop = 1; this.tweens.add({ targets: this, trayPop: 0, duration: 350, ease: 'Back.easeOut' });
        }
        this.phaseT = 0;
        break;
      case 'fire':
        var kv = this.canV.get(e.from); if (kv) kv.fire(e.shot);
        if (!title) buzz(10);
        break;
      case 'shipfire':
        var bv = this.boatV.get(e.ship); if (bv) bv.fire(e.shot);
        // landing marker for every incoming shell: fair warning, and it reads at a glance
        this.incoming(e.shot);
        break;
      case 'shiphit':
        var hv = this.boatV.get(e.id); if (hv) hv.hit();
        this.explode(this.X(e.x), this.Y(e.y), 0.8, 1.0);
        this.burst('debris', 8, this.X(e.x), this.Y(e.y));
        break;
      case 'sunk':
        var sv = this.boatV.get(e.id); if (sv) sv.sink();
        this.explode(this.X(e.x), this.Y(e.y), 1.3, 1.8);
        this.splash(this.X(e.x), this.Y(e.y), 1.1);
        this.hitStop(0.09);
        if (title) break;
        this.floatText(this.X(e.x), this.Y(e.y) - uy * 0.8, '+' + e.pts, '#ffd24a', 22);
        if (this.gt - this.lastSunk > 5) { this.say('sunk', 0); this.lastSunk = this.gt; }
        buzz([25, 30, 50]);
        if (e.last && s.left > 1.5) { this.slowT = 1.3; this.zoomBeat(this.X(e.x), this.Y(e.y)); }
        this.lastKill = 'boat';
        break;
      case 'raftsunk':
        var rv = this.raftV.get(e.id); if (rv) rv.sink(); this.lastKill = 'raft';
        this.explode(this.X(e.x), this.Y(e.y), 0.8, 1); this.splash(this.X(e.x), this.Y(e.y), 1.1);
        if (!title) this.floatText(this.X(e.x), this.Y(e.y) - uy * 0.6, '+' + e.pts, '#ffd24a', 18);
        var tv0 = this.teleV.get(e.id); if (tv0) tv0.end();
        break;
      case 'clear': // everything is down: name what was last
        if (!title) { var lk = this.lastKill; this.time.delayedCall(450, function () { sc.banner(lk === 'boat' ? 'RIVER CLEAR!' : 'ALL CLEAR!', '#9fe0ff', true); }); }
        break;
      case 'splash': this.splash(this.X(e.x), this.Y(e.y), 1); break;
      case 'dirt':
        this.explode(this.X(e.x), this.Y(e.y), 0.55, 0.6);
        break;
      case 'hit': break;
      case 'wall':
        var power = e.by === 'raider' ? 0.5 : 1.15;
        if (e.by !== 'raider') this.explode(this.X(e.x), this.Y(e.y) - uy * 0.3, 0.85, power);
        else { SFX.play('dig'); this.pickPuff(this.X(e.x), this.Y(e.y) - uy * 0.2, 1.4); this.shake(80, 0.0016); }
        SFX.play('crumble');
        if (e.breach && e.breach.length && !title) {
          this.vigRed.setAlpha(0.85); this.tweens.killTweensOf(this.vigRed); this.tweens.add({ targets: this.vigRed, alpha: 0, duration: 900, ease: 'Quad.easeIn' });
          this.banner('WALL BREACHED!', '#ff6a4a'); buzz([60, 40, 60]);
          e.breach.forEach(function (i) { sc.fortV[i].breach(); });
        }
        break;
      case 'raft': this.teleV.set(e.id, new TeleView(this, e)); break;
      case 'raftgo': break;
      case 'land':
        var lv = this.raftV.get(e.id); if (lv) lv.land();
        var t2 = this.teleV.get(e.id); if (t2) t2.end();
        this.splash(this.X(e.x), this.Y(e.y) - uy * 0.2, 0.8);
        if (!title) { this.banner('RAIDERS LANDED!', '#ff8a5a'); SFX.play('raider'); buzz([40, 30, 40]); }
        break;
      case 'raiderdown':
        var dv = this.raidV.get(e.id); if (dv) dv.die(); this.lastKill = 'raider';
        this.explode(this.X(e.x), this.Y(e.y), 0.55, 0.7);
        if (!title) this.floatText(this.X(e.x), this.Y(e.y) - uy, '+' + e.pts, '#ffd24a', 16);
        break;
      case 'flee':
        e.ids.forEach(function (id) { var a = sc.raidV.get(id) || sc.raftV.get(id); if (a) a.flee(); var tv = sc.teleV.get(id); if (tv) tv.end(); });
        break;
      case 'round':
        if (!title) this.time.delayedCall(200, function () { sc.banner('+' + e.pts + '  ·  ' + e.area + ' SQ · ' + e.forts + ' FORT' + (e.forts > 1 ? 'S' : ''), '#ffe08a'); });
        break;
      case 'over':
        this.fortV.forEach(function (f) { if (f.held) f.ruin(); });
        if (!title) this.gameOver(); else this.time.delayedCall(2500, function () { if (sc.mode === 'title') sc.restartAttract(); });
        break;
    }
  };
  // pickaxe strike on a wall: a puff of pale dust and chips where the blade lands
  W.pickPuff = function (x, y, k) {
    k = k || 1; var R = this.ux * 0.6 * k;
    var pf = this.img(this.L.fx, 'smoke').setPosition(x, y).setDisplaySize(R * 0.5, R * 0.4).setTint(0xd8c6a4).setAlpha(0);
    this.life(pf, 520, { displayWidth: R * 2.2, displayHeight: R * 1.6, y: y - R * 0.6, x: x + R * 0.3 }, 0.75, 0.15, 0, 'Cubic.easeOut');
    this.burst('stone', Math.round(4 * k), x, y); this.burst('dust', Math.round(5 * k), x, y);
  };
  W.say = function (k, gap) { var n = this.gt; if (gap && this.lastSay[k] && n - this.lastSay[k] < gap) return; this.lastSay[k] = n; SFX.say(k); };

  // ======================================================================= effects (Rio's toolbox, tuned for the river)
  W.burst = function (k, n, x, y) { n = Math.max(1, Math.round(n * this.fxk)); this.P[k].explode(n, x, y); };
  W.img = function (layer, tex) {
    var p = this.pool[tex] || (this.pool[tex] = []), o = null;
    for (var i = 0; i < p.length; i++) if (!p[i].visible) { o = p[i]; break; }
    if (!o) { if (p.length > 70) { o = p[0]; this.tweens.killTweensOf(o); } else { o = this.add.image(0, 0, tex); p.push(o); } }
    if (o.displayList !== layer) layer.add(o);
    o.setVisible(true).setAlpha(1).setScale(1).setRotation(0).setTint(0xffffff).setBlendMode(Phaser.BlendModes.NORMAL).setOrigin(0.5).setDepth(0).setFlip(false, false);
    return o;
  };
  W.life = function (o, dur, to, peak, fin, delay, ease) {
    var from = {}, ks = Object.keys(to), E = Phaser.Tweens.Builders.GetEaseFunction(ease || 'Cubic.easeOut');
    o.setAlpha(0);
    this.tweens.addCounter({ from: 0, to: 1, duration: dur, delay: delay || 0,
      onStart: function () { ks.forEach(function (k) { from[k] = o[k]; }); },
      onUpdate: function (tw) { var t = tw.getValue(), e = E(t); ks.forEach(function (k) { o[k] = from[k] + (to[k] - from[k]) * e; }); o.setAlpha(peak * (t < fin ? t / fin : 1 - (t - fin) / (1 - fin))); },
      onComplete: function () { o.setVisible(false); } });
  };
  W.fadeOut = function (o, props) { props.targets = o; props.onComplete = function () { o.setVisible(false); }; this.tweens.add(props); };
  W.muzzle = function (x, y, a, s) {
    var m = this.img(this.L.fx, 'muzzle').setOrigin(0.1, 0.5).setPosition(x, y).setRotation(a).setBlendMode(Phaser.BlendModes.ADD).setScale(0.45 * s, 0.55 * s);
    this.fadeOut(m, { alpha: 0, scaleX: 0.7 * s, duration: 100 });
    var g = this.img(this.L.fx, 'glow').setPosition(x, y).setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setScale(0.45 * s).setAlpha(0.9);
    this.fadeOut(g, { alpha: 0, scale: 0.7 * s, duration: 150 });
    var f = this.img(this.L.fx, 'flash').setPosition(x, y).setBlendMode(Phaser.BlendModes.ADD).setScale(0.16 * s).setRotation(Math.random() * TAU);
    this.fadeOut(f, { alpha: 0, scale: 0.3 * s, duration: 90 });
  };
  W.explode = function (x, y, r, power) {
    var sc = this, R = r * this.ux, ADD = Phaser.BlendModes.ADD, i;
    var fl = this.img(this.L.fx, 'glow').setPosition(x, y).setBlendMode(ADD).setTint(0xfff6d8).setDisplaySize(R * 1.2, R * 1.1);
    this.fadeOut(fl, { displayWidth: R * 4, displayHeight: R * 3.4, alpha: 0, duration: 200, ease: 'Quad.easeOut' });
    var fl2 = this.img(this.L.fx, 'flash').setPosition(x, y).setBlendMode(ADD).setTint(0xffe6a0).setDisplaySize(R * 1.5, R * 1.5).setRotation(Math.random() * TAU);
    this.fadeOut(fl2, { displayWidth: R * 3.2, displayHeight: R * 3.2, alpha: 0, duration: 160 });
    var nb = Math.max(2, Math.round((power > 1.5 ? 8 : power > 0.9 ? 6 : 4) * this.fxk));
    for (i = 0; i < nb; i++) {
      var a = Math.random() * TAU, d = (0.25 + Math.random() * 0.6) * R * (i ? 1 : 0), sz = R * (i ? 0.7 + Math.random() * 0.6 : 1.3);
      var f = this.img(this.L.fx, 'fireball').setPosition(x + Math.cos(a) * d * 0.5, y + Math.sin(a) * d * 0.4).setRotation(Math.random() * TAU).setDisplaySize(sz * 0.25, sz * 0.25).setDepth(2);
      var dl = i * 20;
      this.tweens.add({ targets: f, displayWidth: sz * 1.3, displayHeight: sz * 1.2, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.8 - R * 0.15, rotation: f.rotation + (Math.random() - 0.5), duration: 130, delay: dl, ease: 'Cubic.easeOut' });
      this.tweens.addCounter({ from: 0, to: 1, duration: 300, delay: dl + 50, onUpdate: (function (f) { return function (tw) { f.setTint(hexLerp(0xffffff, 0x3a1a0c, tw.getValue())); }; })(f) });
      this.fadeOut(f, { alpha: 0, y: f.y - R * 0.6, displayWidth: sz * 1.6, displayHeight: sz * 1.45, duration: 360, delay: dl + 110, ease: 'Quad.easeIn' });
    }
    var core = this.img(this.L.fx, 'glow').setPosition(x, y).setBlendMode(ADD).setTint(0xffb040).setDisplaySize(R * 2.4, R * 2).setAlpha(0.9).setDepth(3);
    this.fadeOut(core, { alpha: 0, duration: 400, delay: 60 });
    var ring = this.img(this.L.fx, 'ring').setPosition(x, y).setTint(0xfff4dc).setDisplaySize(R * 0.4, R * 0.28).setDepth(4);
    this.fadeOut(ring, { displayWidth: R * 3.6, displayHeight: R * 2.4, alpha: 0, duration: 360, ease: 'Cubic.easeOut' });
    this.burst('spark', Math.round(14 * power + 6), x, y);
    this.burst('ember', Math.round(5 * power), x, y);
    var onLand = y > this.Y(F.WATER);
    if (onLand) {
      var ring2 = this.img(this.L.low, 'ring').setPosition(x, y + R * 0.1).setTint(0xb89060).setAlpha(0.85).setDisplaySize(R * 0.6, R * 0.38);
      this.fadeOut(ring2, { displayWidth: R * 4.4, displayHeight: R * 2.8, alpha: 0, duration: 650, ease: 'Cubic.easeOut' });
      this.burst('debris', Math.round(6 * power + 3), x, y); this.burst('dust', Math.round(9 * power), x, y + R * 0.2);
      this.decal(this.craterKey, x, y + R * 0.1, R * 1.7, R * 1.15);
    }
    // smoke: dark and thick over the water (wrecks), light dust-grey and short over land so it never buries your own fort
    var np = Math.max(1, Math.round((power > 1.5 ? 6 : 3) * this.fxk));
    for (i = 0; i < np; i++) {
      var pa = Math.random() * TAU, pd = Math.random() * R * 0.6, ps = R * (0.9 + Math.random() * 0.7);
      var pf = this.img(this.L.smoke, onLand ? 'smoke' : 'puff').setPosition(x + Math.cos(pa) * pd, y + Math.sin(pa) * pd * 0.7).setRotation(Math.random() * TAU).setDisplaySize(ps * 0.4, ps * 0.4).setAlpha(0);
      if (onLand) pf.setTint(i % 2 ? 0xb8ac98 : 0x9a9080);
      this.life(pf, onLand ? 900 + Math.random() * 500 : 1600 + Math.random() * 900, { displayWidth: ps * 1.9, displayHeight: ps * 1.7, y: pf.y - R * (1.0 + Math.random() * 0.7), x: pf.x + R * (onLand ? 1.1 : 0.4), rotation: pf.rotation + 0.6 }, onLand ? 0.5 : 0.85, 0.12, 50 + i * 30, 'Sine.easeOut');
    }
    this.shake(150 + power * 140, Math.min(0.009, 0.003 * power));
    if (power >= 2) { this.flash.setAlpha(0.2); this.tweens.add({ targets: this.flash, alpha: 0, duration: 220 }); }
    SFX.play('boom', Math.min(1.7, 0.6 + power * 0.35));
  };
  W.splash = function (x, y, s) {
    var sc = this, R = this.ux * s;
    for (var i = 0; i < 3; i++) {
      var col = this.img(this.L.fx, 'spray').setOrigin(0.5, 1).setPosition(x + (i - 1) * R * 0.28, y).setDisplaySize(R * (i === 1 ? 0.8 : 0.5), R * 0.2).setAlpha(0.72);
      this.tweens.add({ targets: col, displayHeight: Math.min(this.ux * 2.4, R * (i === 1 ? 2.2 : 1.3)), duration: 180 + i * 30, ease: 'Cubic.easeOut' });
      this.fadeOut(col, { alpha: 0, displayHeight: R * 0.6, y: y + R * 0.1, delay: 230 + i * 40, duration: 420, ease: 'Quad.easeIn' });
    }
    [0, 160].forEach(function (dl) {
      var ring = sc.img(sc.L.water, 'foam').setPosition(x, y).setDisplaySize(R * 0.5, R * 0.25).setAlpha(0.9);
      sc.fadeOut(ring, { displayWidth: R * 3.2, displayHeight: R * 1.4, alpha: 0, duration: 900, delay: dl, ease: 'Cubic.easeOut' });
    });
    this.burst('drop', Math.round(18 * s), x, y - R * 0.3);
    if (y < this.Y(F.WATER)) { var me = this; [300, 700].forEach(function (dl) { me.time.delayedCall(dl, function () { me.ripple(x, y, s * 1.3); }); }); }
    this.shake(90, 0.0018 * s);
    SFX.play('splash', s);
  };
  // foam wake along each vessel's real path: a widening, fading foam ribbon from the stern and the two arms of the V bow
  // wave spreading out from the bow track. Drawn every frame from world-space samples, so it follows the turns.
  // side view: the wake is a flat foam streak on the surface trailing aft, widening and fading (world-space samples)
  W.drawWakes = function (dt) {
    var sc = this, LIFE = 2.8, pool = this.foamPool || (this.foamPool = []), n = 0, ux = this.ux;
    function stamp(x, y, w, h, a) { var o = pool[n]; if (!o) { o = sc.add.image(0, 0, 'soft').setTint(0xf4fbff); sc.L.water.add(o); pool.push(o); } n++; o.setVisible(true).setPosition(x, y).setDisplaySize(w, h).setRotation(0).setAlpha(a); }
    this.trails = this.trails.filter(function (tr) {
      var P = tr.pts; P.forEach(function (p) { p.age += dt; });
      while (P.length && P[0].age > LIFE) P.shift();
      if (!P.length) return tr.alive;
      var raft = tr.kind === 'raft';
      P.forEach(function (p) { var k = 1 - p.age / LIFE; stamp(p.x, p.y + p.age * 1.5, ux * (0.7 + p.age * 0.7), ux * (0.1 + p.age * 0.06), (raft ? 0.2 : 0.34) * k * k * Math.min(1, p.f)); });
      return true;
    });
    for (var j = n; j < pool.length; j++) if (pool[j].visible) pool[j].setVisible(false);
  };
  // an expanding ring of ripples on the water
  W.ripple = function (x, y, s) {
    var R = this.ux * (s || 1), r = this.img(this.L.water, 'ringthin').setPosition(x, y).setTint(0xeaf6ff).setDisplaySize(R * 0.4, R * 0.22).setAlpha(0.45);
    this.fadeOut(r, { displayWidth: R * 2.4, displayHeight: R * 1.25, alpha: 0, duration: 1500, ease: 'Sine.easeOut' });
  };
  // oil and debris slick where a vessel went down: spreads, drifts with the current, fades
  W.slick = function (x, y, len, hd) {
    var sc = this, o = this.add.image(x, y, 'soft').setTint(0x1a140e).setAlpha(0.55).setRotation(hd).setDisplaySize(len * 0.6, len * 0.3); this.L.water.add(o); this.slicks.push(o);
    this.tweens.add({ targets: o, displayWidth: len * 1.4, displayHeight: len * 0.7, x: x + this.ux * 1.4, alpha: 0, duration: 9000, ease: 'Sine.easeOut', onComplete: function () { o.destroy(); } });
    var sh = this.add.image(x, y, 'soft').setTint(0x9a8ab0).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.12).setRotation(hd + 0.4).setDisplaySize(len * 0.4, len * 0.2); this.L.water.add(sh); this.slicks.push(sh); // oily sheen
    this.tweens.add({ targets: sh, displayWidth: len * 1.0, displayHeight: len * 0.45, x: x + this.ux * 1.5, alpha: 0, duration: 7000, onComplete: function () { sh.destroy(); } });
    for (var i = 0; i < 5; i++) { var d = this.add.image(x + (Math.random() - 0.5) * len * 0.6, y + (Math.random() - 0.5) * len * 0.25, 'debris', i % 4).setRotation(Math.random() * TAU).setScale(0.7 + Math.random() * 0.5); this.L.water.add(d); this.slicks.push(d);
      this.tweens.add({ targets: d, x: d.x + this.ux * (1.2 + Math.random()), rotation: d.rotation + (Math.random() - 0.5) * 2, alpha: 0, duration: 7000 + Math.random() * 3000, onComplete: (function (d) { return function () { d.destroy(); }; })(d) }); }
  };
  W.decal = function (tex, x, y, w, h) {
    var d = this.add.image(x, y, tex).setDisplaySize(w, h).setAlpha(0.85).setRotation((Math.random() - 0.5) * 0.5); this.L.low.add(d); this.decals.push(d);
    if (this.decals.length > 40) { var o = this.decals.shift(); this.tweens.add({ targets: o, alpha: 0, duration: 600, onComplete: function () { o.destroy(); } }); }
    return d;
  };
  W.incoming = function (sh) {
    var x = this.X(sh.x), y = this.Y(sh.y), mk = this.img(this.L.low, 'ringthin').setPosition(x, y).setTint(0xff3a20).setAlpha(0.85).setDisplaySize(this.ux * 2, this.ux * 1.2);
    this.tweens.add({ targets: mk, displayWidth: this.ux * 0.8, displayHeight: this.ux * 0.48, duration: sh.d * 1000, onComplete: function () { mk.setVisible(false); } });
  };
  W.floatText = function (x, y, s, col, size) {
    var t = null;
    for (var i = 0; i < this.txtPool.length; i++) if (!this.txtPool[i].visible) { t = this.txtPool[i]; break; }
    if (!t) { if (this.txtPool.length >= 20) return; t = this.txt(0, 0, '', 18, { st: 4, font: WEST }); this.L.top.add(t); this.txtPool.push(t); }
    t.setText(s).setFontSize(size || 18).setColor(col || '#fff').setVisible(true).setAlpha(1).setScale(1);
    x = clamp(x, t.width / 2 + 6, this.VW - t.width / 2 - 6); t.setPosition(x, y).setScale(1.8);
    this.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.easeOut' });
    this.tweens.add({ targets: t, y: y - 34, duration: 900, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: t, alpha: 0, delay: 650, duration: 300, onComplete: function () { t.setVisible(false); } });
  };
  W.shake = function (ms, k) { /* Steve: the game read as jumpy — shake is now rare and gentle: only big hits, at most ~2.5 px */ k = Math.min(0.003, k * 0.4); if (k < 0.001) return; if (this.cam.shakeEffect.isRunning && this.cam.shakeEffect.intensity.x > k) return; this.cam.shake(ms, k, true); };
  W.hitStop = function (s) { this.freeze = Math.max(this.freeze, s); };
  // slow-motion beat on the last sinking: a gentle push-in on the wreck, kept inside the board, then back out
  W.zoomBeat = function (x, y) {
    var cam = this.cam, Q = this.Q, Z = 1.14, VW = this.VW, VH = this.VH, hw = VW / Z / 2, hh = VH / Z / 2;
    cam.pan(clamp(x, hw, VW - hw), clamp(y, hh, VH - hh), 320, 'Sine.easeOut', true); cam.zoomTo(Q * Z, 320, 'Sine.easeOut', true);
    this.time.delayedCall(1150, function () { cam.pan(VW / 2, VH / 2, 500, 'Sine.easeInOut', true); cam.zoomTo(Q, 500, 'Sine.easeInOut', true); });
  };
  W.drawRings = function () {
    var g = this.ringG, s = this.s, sc = this; g.clear();
    if (this.mode !== 'play' || s.phase !== 'battle') return;
    this.canV.forEach(function (cv) {
      var k = cv.k; if (!k || !k.live) return;
      var x = cv.x, y = cv.y + sc.uy * 0.05, r = sc.ux * 0.42;
      if (k.cd > 0) { g.lineStyle(4, 0x000000, 0.45); g.strokeEllipse(x, y, r * 2, r * 1.1); g.lineStyle(3, 0xffc040, 0.95); g.beginPath(); var a0 = -PI / 2, p = 1 - k.cd / 2.2; for (var i = 0; i <= 20; i++) { var a = a0 + TAU * p * i / 20; if (i) g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.55); else g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.55); } g.strokePath(); }
      else { var pu = 0.6 + 0.4 * Math.sin(sc.gt * 6 + k.id); g.lineStyle(2.5, 0x8cff6a, 0.5 + 0.4 * pu); g.strokeEllipse(x, y, r * 2, r * 1.1); }
    });
  };

  // ======================================================================= views
  // ---- fort: painted building on its 2x2, glow while you pick, flag while held, ruin when lost
  function FortView(sc, i, f) {
    this.sc = sc; this.i = i; this.c = f.c; this.r = f.r;
    var x = sc.X(f.c + 1), by = sc.Y(f.r + 2), key = 'a_fort' + (i % 3 + 1), pt = painted('fort' + (i % 3 + 1)); // wide boards reuse the three fort paintings
    this.x = x; this.by = by; this.pt = pt;
    this.glow = sc.add.image(x, sc.Y(f.r + 1.2), 'glow').setTint(0xffd060).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(sc.ux * 4.4, sc.uy * 3.4).setAlpha(0); sc.L.low.add(this.glow);
    this.ring = sc.add.image(x, sc.Y(f.r + 1.3), 'ringthick').setDisplaySize(sc.ux * 3.4, sc.uy * 2.2).setAlpha(0); sc.L.low.add(this.ring);
    this.sh = sc.add.image(x + sc.ux * 0.3, by - sc.uy * 0.35, 'shadow').setDisplaySize(sc.ux * 3.4, sc.uy * 1.5).setAlpha(0.6); sc.L.low.add(this.sh);
    var img = this.img = sc.add.image(x, by, key);
    if (pt) { img.setOrigin(0.5, 0.92); img.setScale(sc.ux * 2.9 / img.frame.width); }
    else { img.setOrigin(0.5, 0.5).setPosition(x, sc.Y(f.r + 1)); img.setScale(sc.ux * 2.3 / img.frame.width); }
    img.setDepth(by); sc.L.units.add(img); this.bs = img.scale;
    this.top = pt ? by - img.displayHeight * 0.92 : sc.Y(f.r) - sc.uy * 0.2;
    // flag flies from the painted pole (pole tip as a fraction of the image; json "pole" overrides), or a short pole of ours
    var pole = (SHEETS['fort' + (i % 3 + 1)] || {}).pole || (pt ? POLES[i % 3] : null);
    if (pole) { this.px = x + (pole[0] - 0.5) * img.displayWidth; this.py = this.top + pole[1] * img.displayHeight + 2; this.pole = null; }
    else { this.px = x + img.displayWidth * 0.06; this.py = this.top - 18; this.pole = sc.add.rectangle(this.px, this.top + 2, 2, 22, 0x2a1a0e).setOrigin(0.5, 1).setDepth(by + 0.1); sc.L.units.add(this.pole); }
    this.fw = Math.max(16, sc.ux * 0.75); this.fh = this.fw * 0.7;
    this.flag = sc.add.rope(this.px + this.fw / 2, this.py + this.fh / 2, 'flag', null, 8, true); this.flag.setScale(this.fw / 48, this.fh / 34).setDepth(by + 0.2); sc.L.units.add(this.flag);
    // held: warm lamplight in the windows (stronger at dusk). Not held: greyed, with a "?" badge on the empty pole
    this.win = sc.add.image(x, by - img.displayHeight * 0.32, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffa040).setDisplaySize(img.displayWidth * 0.9, img.displayHeight * 0.55).setDepth(by + 0.3).setAlpha(0); sc.L.units.add(this.win);
    this.qb = sc.add.container(this.px, this.py - 4).setDepth(by + 0.4); sc.L.units.add(this.qb);
    var qg = sc.add.graphics(); qg.fillStyle(0x1a0e06, 0.8); qg.fillCircle(0, 0, 10); qg.lineStyle(2, 0xd8c8a8, 0.9); qg.strokeCircle(0, 0, 10);
    this.qb.add([qg, sc.txt(0, 0, '?', 14, { color: '#f0e0c0', st: 0, shadow: false })]); this.qb.setAlpha(0);
    this.reset();
  }
  FortView.prototype.reset = function () {
    this.held = false; this.everHeld = false; this.ruined = false; this.flagK = 0; this.dmg = 0;
    this.img.setTexture('a_fort' + (this.i % 3 + 1)).setScale(this.bs).setTint(0xffffff).setAlpha(1); this.glow.setAlpha(0); this.ring.setAlpha(0);
  };
  FortView.prototype.claim = function () {
    var sc = this.sc;
    if (this.ruined) { this.img.setTexture('a_fort' + (this.i % 3 + 1)).setScale(this.bs); this.ruined = false; }
    this.dmg = 0;
    sc.tweens.add({ targets: this.img, scaleY: this.bs * 1.06, duration: 120, yoyo: true, ease: 'Quad.easeOut' });
    sc.burst('gold', 14, this.x, this.top + 10);
  };
  FortView.prototype.breach = function () { this.dmg = 1; var sc = this.sc; sc.tweens.add({ targets: this.img, x: this.x + 3, duration: 40, yoyo: true, repeat: 3 }); };
  FortView.prototype.ruin = function () {
    var sc = this.sc; if (this.ruined) return; this.ruined = true;
    sc.explode(this.x, this.by - sc.uy * 0.8, 1.6, 2.2);
    sc.time.delayedCall(260, function () { sc.explode(this.x - sc.ux * 0.6, this.by - sc.uy * 0.4, 1.0, 1.2); }, null, this);
    var img = this.img, me = this;
    sc.tweens.add({ targets: img, scaleY: this.bs * 0.6, alpha: 0.2, duration: 380, ease: 'Quad.easeIn', onComplete: function () {
      img.setTexture(sc.ruinKey); img.setScale(me.bs * (sc.textures.get('a_fort' + (me.i % 3 + 1)).getSourceImage().width / img.frame.width)); img.setAlpha(0);
      sc.tweens.add({ targets: img, alpha: 1, duration: 300 });
    } });
    this.dmg = 2;
  };
  FortView.prototype.update = function (dt, f) {
    var sc = this.sc, s = sc.s, t = sc.gt;
    var picking = sc.mode === 'play' && s.phase === 'pick';
    var pu = 0.5 + 0.5 * Math.sin(t * 4 + this.i);
    this.glow.setAlpha(picking ? 0.35 + 0.35 * pu : (f.alive ? 0.06 : 0));
    this.ring.setAlpha(picking ? 0.6 + 0.4 * pu : 0).setDisplaySize(sc.ux * (3.2 + pu * 0.4), sc.uy * (2.0 + pu * 0.3));
    if (f.alive && !this.held) { this.held = true; this.everHeld = true; }
    if (!f.alive && this.held) this.held = false;
    var lost = this.everHeld && !f.alive && s.phase !== 'repair' && s.phase !== 'pick';
    if (lost && !this.ruined && s.phase !== 'over') { this.ruin(); }
    if (f.alive && this.ruined && !s.over) this.claim();
    this.flagK = lerp(this.flagK, this.held && !this.dmg ? 1 : 0, Math.min(1, dt * 4));
    var pts = this.flag.points, n = pts.length;
    for (var k = 0; k < n; k++) pts[k].y = Math.sin(t * 7 + k * 0.9 + this.i) * (k / (n - 1)) * 3.2;
    this.flag.setDirty();
    // raised up the pole when you take the fort, lowered when it is breached
    this.flag.setAlpha(Math.min(1, this.flagK * 1.5)).setY(this.py + this.fh / 2 + (1 - this.flagK) * this.fh * 2.2); if (this.pole) this.pole.setAlpha(Math.min(1, this.flagK * 2));
    var unheld = sc.mode === 'play' && !picking && !f.alive && !this.ruined && !this.everHeld; // never yours yet
    if (!picking) this.img.setTint(this.ruined ? 0xd8c0b0 : f.alive ? 0xffffff : unheld ? 0x8c8478 : 0xd8d0c8);
    this.qb.setAlpha(lerp(this.qb.alpha, unheld ? 0.95 : 0, Math.min(1, dt * 5))).setY(this.py - 6 + Math.sin(t * 2.5 + this.i) * 2.5);
    var lamp = f.alive && !this.dmg ? 0.2 + 0.32 * (sc.dusk || 0) + 0.06 * Math.sin(t * 9 + this.i * 2) + 0.04 * Math.sin(t * 23) : 0;
    this.win.setAlpha(lerp(this.win.alpha, lamp, Math.min(1, dt * 4)));
    // smoke from a breached or ruined fort
    if (this.dmg && Math.random() < dt * (this.dmg > 1 ? 10 : 4)) sc.P.smoke.emitParticleAt(this.x + (Math.random() - 0.5) * sc.ux * 1.6, this.top + sc.uy * 0.8, 1);
    if (this.dmg > 1 && Math.random() < dt * 12 * sc.fxk) sc.P.fire.emitParticleAt(this.x + (Math.random() - 0.5) * sc.ux * 1.4, this.by - sc.uy * (0.5 + Math.random() * 0.7), 1);
  };

  // ---- cannon: Rio's painted crew + gun from behind (barrel up the screen, toward the river)
  function CannonView(sc, k) {
    this.sc = sc; this.id = k.id; this.k = k; var j = ANIM.cannon.b, m = sc.SH.cannon;
    this.j = j; this.figH = sc.uy * 1.6;
    this.x = sc.X(k.c + 0.5); this.y = sc.Y(k.r + 1) - sc.uy * 0.12;
    this.sh = sc.add.image(this.x + sc.ux * 0.12, this.y, 'shadow').setDisplaySize(sc.ux * 1.3, sc.uy * 0.55).setAlpha(0.55); sc.L.low.add(this.sh);
    this.spr = sc.add.sprite(this.x, this.y, m.key, 0); sc.L.units.add(this.spr);
    this.fireT = 9; this.rot = 0; this.wantRot = 0; this.spawn = 0; this.landed = false;
  }
  CannonView.prototype.fire = function (sh) {
    var sc = this.sc; this.fireT = 0;
    var ang = Math.atan2(sc.Y(sh.y) - this.y, sc.X(sh.x) - this.x); this.wantRot = clamp(ang + PI / 2, -0.9, 0.9) * 0.45; this.rot = this.wantRot;
    var m = this.muzzle();
    sc.muzzle(m.x, m.y, ang, 1.6); sc.burst('smoke', 2, m.x, m.y); sc.burst('dust', 4, this.x, this.y);
    // a pale powder puff that rolls forward with the shot and drifts off up-wind, clear of the gun and its reload ring
    var pf = sc.img(sc.L.smoke, 'smoke').setPosition(m.x, m.y).setDisplaySize(sc.ux * 0.6, sc.ux * 0.6).setAlpha(0).setTint(0xe6ded2);
    sc.life(pf, 850, { displayWidth: sc.ux * 2.0, displayHeight: sc.ux * 1.7, y: m.y - sc.ux * 1.5, x: m.x + Math.cos(ang) * sc.ux * 0.9 + sc.ux * 0.7 }, 0.55, 0.1, 0, 'Sine.easeOut');
    sc.shake(90, 0.0022); SFX.play('cannon');
  };
  CannonView.prototype.muzzle = function () { return { x: this.x + Math.sin(this.rot) * this.figH * 0.8, y: this.y - this.figH * 0.86 }; };
  CannonView.prototype.update = function (dt, k) {
    var sc = this.sc, j = this.j, m = sc.SH.cannon; this.k = k;
    this.spawn += dt; this.fireT += dt;
    // frame: idle; FIRE frame on the shot, recover, crew rams and loads through the reload, back to idle when ready
    var fr = j.walk[0];
    if (this.fireT < 0.09) fr = j.attack[j.fire];
    else if (this.fireT < 0.2) fr = j.attack[3];
    else if (k.cd > 0) { var p = 1 - k.cd / 2.2; fr = p < 0.5 ? j.attack[0] : j.attack[1]; }
    var an = j.anchor[fr], sc0 = this.figH / j.height;
    var kick = this.fireT < 0.35 ? -Math.exp(-this.fireT * 9) * (this.fireT < 0.02 ? this.fireT / 0.02 : 1) : 0;
    var k2 = Math.min(1, this.spawn / 0.3), fall = k2 < 1 ? (1 - k2 * k2) * sc.uy * 3 : 0;
    if (k2 >= 1 && !this.landed) { this.landed = true; if (sc.mode === 'play') { sc.burst('dust', 10, this.x, this.y); sc.shake(70, 0.002); } }
    var land = this.spawn > 0.3 && this.spawn < 0.45 ? Math.sin((this.spawn - 0.3) / 0.15 * PI) : 0;
    this.rot = lerp(this.rot, this.wantRot, Math.min(1, dt * 3));
    var ox = -Math.sin(this.rot) * kick * sc.uy * 0.45, oy = -kick * sc.uy * 0.32;
    this.spr.setTexture(m.key, fr).setOrigin(an[0] / 192, an[1] / 192).setPosition(this.x + ox, this.y + oy - fall).setRotation(this.rot)
      .setScale(sc0 * (1 + land * 0.12 - kick * 0.05), sc0 * (1 - land * 0.1 + kick * 0.04)).setDepth(this.y).setAlpha(k2 < 1 ? 0.4 + 0.6 * k2 : 1);
    this.spr.setTint(k.live ? 0xffffff : 0x8a8078);
    this.sh.setAlpha(0.55 * k2);
    if (!this.k.live && Math.random() < dt * 1.5) sc.P.smoke.emitParticleAt(this.x, this.y - this.figH * 0.4, 1);
  };
  CannonView.prototype.destroy = function () { this.spr.destroy(); this.sh.destroy(); };

  // ---- vessels: clean side-profile sheets (art/side, 4x3 grid of 320x240 frames, bow RIGHT; rows: under way / firing /
  // destruction). Drawn upright, never rotated to a heading; mirrored for direction. Each frame is anchored at its own
  // waterline (keel measured from the alpha minus json "wl"): the hull above it is drawn, the part below is cropped away
  // and shown again faintly as the hull seen through the water, with a foam line on the surface and a soft dark smear.
  // Motion is the engine's (horizontal glide with eased speed, stop + turn-about at the ends); the view adds only a heave
  // of 1 px over 4.6 s and pitch under 0.6 degrees. Nothing else moves the hull vertically until it sinks.
  var VESSEL = { boat1: 3.75, boat2: 5.0, raft: 2.0 }; // hull length in cells
  function Vessel(sc, q, kind) {
    this.sc = sc; this.id = q.id; this.kind = kind; this.q = q;
    var m = this.m = sc.SH[kind] || null, j = this.j = (m && m.j) || {};
    if (m) { this.spr = sc.add.sprite(0, 0, m.key, 0); this.fw = m.fw; this.fh = m.fh; this.k = sc.ux * VESSEL[kind] / ((j.bow || m.fw) - (j.stern || 0)); this.cx = ((j.bow || m.fw) + (j.stern || 0)) / 2; }
    else { this.spr = sc.add.sprite(0, 0, 'a_boat1'); this.fw = this.spr.width; this.fh = this.spr.height; this.k = sc.ux * VESSEL[kind] / this.fw; this.cx = this.fw / 2; }
    this.len = sc.ux * VESSEL[kind];
    this.under = sc.add.sprite(0, 0, this.spr.texture.key, 0).setTint(0x3e6a70).setAlpha(0.32); sc.L.water.add(this.under);
    this.smear = sc.add.image(0, 0, 'soft').setTint(0x0a1418).setAlpha(0.3); sc.L.water.add(this.smear);
    sc.L.units.add(this.spr);
    this.fl = sc.add.sprite(0, 0, this.spr.texture.key, 0).setBlendMode(Phaser.BlendModes.ADD).setTintFill(0xffd090).setAlpha(0).setVisible(false); sc.L.units.add(this.fl);
    this.foam = sc.add.image(0, 0, 'soft').setTint(0xf4fbff); sc.L.units.add(this.foam);
    this.bowW = sc.add.image(0, 0, 'soft').setTint(0xf4fbff); sc.L.units.add(this.bowW);
    this.pips = sc.add.graphics(); sc.L.top.add(this.pips);
    this.trail = { pts: [], alive: true, kind: kind }; (sc.trails || (sc.trails = [])).push(this.trail);
    this.x = sc.X(q.x); this.y = sc.Y(q.y); this.face = (q.dir || (q.vx < 0 ? -1 : 1));
    this.t = Math.random() * 4; this.fireT = 9; this.hitT = 9; this.sinkT = -1; this.leaving = false; this.dead = false; this.sampT = 0; this.spd = 0;
    this.tilt = (q.id % 2 ? 1 : -1); this.wy = this.y;
  }
  Vessel.prototype.keel = function (fr) { var m = this.m; return m ? Math.min(m.fh, m.bb[fr][3]) : this.fh; };
  Vessel.prototype.wl = function (fr) { return this.keel(fr) - (this.j.wl || 0); };
  // a point on the hull: frame x, height above the waterline (frame px) -> world, mirrored with the facing
  Vessel.prototype.at = function (fx, hAbove) { return { x: this.x + (fx - this.cx) * this.k * this.face, y: this.wy - hAbove * this.k }; };
  Vessel.prototype.fire = function (sh) {
    var sc = this.sc, j = this.j, tx = sc.X(sh.x), ty = sc.Y(sh.y), best = null, bd = 1e9;
    this.fireT = 0;
    (j.guns || [[this.cx, 40]]).forEach(function (g) { var p = this.at(g[0], g[1] - (j.wl || 0)), d = Math.hypot(tx - p.x, ty - p.y); if (d < bd) { bd = d; best = p; } }, this);
    var a = Math.atan2(ty - best.y, tx - best.x);
    sh.__mx = best.x; sh.__my = best.y;
    sc.muzzle(best.x, best.y, a, this.kind === 'raft' ? 0.6 : j.codeFlash ? 1.3 : 1.0);
    var pf = sc.img(sc.L.smoke, 'smoke').setPosition(best.x, best.y).setDisplaySize(sc.ux * 0.5, sc.ux * 0.5).setTint(0xeee8de).setAlpha(0);
    sc.life(pf, 1300, { displayWidth: sc.ux * 2.2, displayHeight: sc.ux * 1.6, x: best.x + Math.cos(a) * sc.ux * 0.5 - this.face * this.spd * sc.ux * 0.8, y: best.y - sc.ux * 0.5 }, 0.65, 0.1, 0, 'Sine.easeOut');
    if (this.kind === 'raft') SFX.play('rifle'); else { SFX.play('shot', 0.9); SFX.play('whistle'); }
  };
  Vessel.prototype.hit = function () { this.hitT = 0; };
  Vessel.prototype.sink = function () { if (this.sinkT < 0) this.sinkT = 0; };
  Vessel.prototype.gone = function () { this.leaving = true; if (this.sinkT < 0 && this.landT === undefined) this.sinkT = 0; };
  Vessel.prototype.update = function (dt, q) {
    var sc = this.sc, m = this.m, j = this.j, ux = sc.ux; this.t += dt; this.fireT += dt; this.hitT += dt;
    var flipK = 1, flipping = false;
    if (q) {
      this.q = q; this.x = sc.X(q.x); this.y = sc.Y(q.y);
      this.spd = this.kind === 'raft' ? Math.abs(q.vx || 0) : (q.spd || 0);
      var dir = q.dir || (q.vx < 0 ? -1 : 1);
      if (q.flip > 0) { var p = 1 - q.flip / 0.6; flipping = true; flipK = Math.max(0.03, Math.abs(Math.cos(p * PI))); this.face = p < 0.5 ? dir : -dir; } else this.face = dir;
    } else if (this.landT === undefined) { this.x += dt * ux * 0.1; this.spd = 0; } // a wreck drifts with the current
    var sinking = this.sinkT >= 0, sk = 0; if (sinking) { this.sinkT += dt; sk = clamp(this.sinkT / 3.4, 0, 1); }
    var fr = 0;
    if (m) {
      var R = m.rows;
      if (sinking) fr = R[2][this.sinkT < 0.5 ? 0 : this.sinkT < 1.2 ? 1 : this.sinkT < 2.0 ? 2 : 3];
      else if (this.fireT < 0.48) fr = R[1][Math.min(3, Math.floor(this.fireT / 0.12))];
      else fr = R[0][Math.floor(this.t * (this.kind === 'raft' ? 3 : Math.max(2, 8 * this.spd))) % 4];
    }
    var wl = this.wl(fr), keel = this.keel(fr), top = m ? m.bb[fr][1] : 0, hAbove = (wl - top) * this.k;
    // the only motion the view adds while afloat: a slow, tiny heave and pitch
    var heave = sinking ? 0 : Math.sin(this.t * TAU / 4.6 + this.id) * 1.0, pitch = sinking ? 0 : Math.sin(this.t * TAU / 5.3 + this.id * 1.7) * 0.009;
    var down = 0, tilt = 0;
    if (sinking) { var e = sk * sk * (3 - 2 * sk); down = e * hAbove * 1.08; tilt = this.tilt * 0.11 * Math.min(1, this.sinkT / 1.6); }
    this.wy = this.y; // the water surface at this hull
    if (this.landT !== undefined) { this.landT += dt; this.fade = Math.max(0, 1 - Math.max(0, this.landT - 0.4) / 0.9); } else this.fade = 1;
    var a = this.fade * (sinking && sk > 0.92 ? (1 - sk) / 0.08 : 1);
    var sx = this.k * flipK, cropH = Math.max(0, wl - down / this.k);
    var setup = function (o) { o.setFrame(fr).setOrigin(this.cx / this.fw, wl / this.fh).setFlipX(this.face < 0).setScale(sx, this.k).setPosition(this.x, this.y + heave + down).setRotation(pitch + tilt); }.bind(this);
    setup(this.spr); this.spr.setCrop(0, 0, this.fw, cropH).setAlpha(a).setDepth(this.y + 0.5).setTint(sinking ? hexLerp(0xffffff, 0x8a7868, Math.min(1, sk * 1.4)) : 0xffffff);
    setup(this.under); this.under.setCrop(0, cropH, this.fw, keel - cropH + 2).setAlpha(0.3 * a);
    var hf = this.hitT < 0.18 ? 1 - this.hitT / 0.18 : 0;
    this.fl.setVisible(hf > 0); if (hf > 0) { setup(this.fl); this.fl.setCrop(0, 0, this.fw, cropH).setAlpha(0.5 * hf * a).setDepth(this.y + 0.51); }
    var L = this.len * flipK;
    this.smear.setPosition(this.x, this.y + ux * 0.12).setDisplaySize(L * 1.0, ux * 0.42).setAlpha(0.32 * a);
    // foam line where the hull meets the water, and the bow wave (grows with speed)
    var sp = this.spd, bowX = this.x + ((j.bow || this.fw) - this.cx) * this.k * this.face * flipK;
    this.foam.setPosition(this.x, this.y + 1).setDisplaySize(L * 0.98, ux * 0.13).setAlpha((0.42 + 0.1 * Math.sin(this.t * 3)) * a).setDepth(this.y + 0.52);
    this.bowW.setPosition(bowX - this.face * ux * 0.1, this.y).setDisplaySize(ux * (0.4 + sp * 0.9), ux * (0.14 + sp * 0.16)).setAlpha(Math.min(0.85, 0.15 + sp * 0.9) * a * (sinking ? 0 : 1)).setDepth(this.y + 0.53);
    var vis = this.x > -this.len && this.x < sc.VW + this.len;
    // wake streak aft along the surface (world-space samples at the stern)
    this.sampT -= dt;
    if (this.sampT <= 0 && !sinking && this.landT === undefined && vis && sp > 0.05) {
      this.sampT = 0.07; var st = this.at(j.stern || 0, 0); this.trail.pts.push({ x: st.x, y: this.y + 1, age: 0, f: clamp(sp / 0.8, 0.2, 1.2) });
    }
    if (vis && !sinking && this.landT === undefined && sp > 0.05) {
      if (j.wheel && Math.random() < 0.6 * sc.fxk * sp) { var wp = this.at(j.wheel[0] + (Math.random() - 0.5) * 50, 0); sc.P.spray.emitParticleAt(wp.x, this.y - 1, 1); if (Math.random() < 0.6) sc.P.wake.emitParticleAt(wp.x, this.y + 1, 1); }
      if (j.churn === 'prop' && Math.random() < 0.5 * sc.fxk) { var pp = this.at((j.stern || 0) + 6, 0); sc.P.wake.emitParticleAt(pp.x, this.y + 1, 1); }
    }
    if (vis && !sinking && this.landT === undefined && j.stacks) {
      var em = this.face > 0 ? sc.P.stackL : sc.P.stackR, me = this;
      j.stacks.forEach(function (s2) { if (Math.random() < dt * (me.kind === 'boat1' ? 10 : 6) * sc.fxk) { var p2 = me.at(s2[0], s2[1] - (j.wl || 0)); em.emitParticleAt(p2.x, p2.y, 1); } });
    }
    if (q && q.hp < q.max && !sinking && vis && Math.random() < dt * 10 * sc.fxk) { var fp = this.at(this.cx + (Math.random() - 0.5) * 120, 30 + Math.random() * 30); sc.P.fire.emitParticleAt(fp.x, fp.y, 1); if (Math.random() < 0.4) sc.P.stackL.emitParticleAt(fp.x, fp.y, 1); }
    // sinking: fire and smoke, bubbles on the surface while it goes down, a slick and debris left behind
    if (sinking) {
      if (this.sinkT < 1.8 && Math.random() < dt * 22 * sc.fxk) { var fq = this.at(this.cx + (Math.random() - 0.5) * 200, 20 + Math.random() * 40); fq.y += down; sc.P.fire.emitParticleAt(fq.x, fq.y, 1); sc.P.stackL.emitParticleAt(fq.x, fq.y, 1); }
      if (this.sinkT > 0.6 && this.sinkT < 3.4 && Math.random() < dt * 30 * sc.fxk) sc.P.bubble.emitParticleAt(this.x + (Math.random() - 0.5) * this.len * 0.8, this.y + (Math.random() - 0.3) * 3, 1);
      if (this.sinkT > 1.5 && !this.slicked) { this.slicked = true; sc.slick(this.x, this.y, this.len, 0); }
      if (this.sinkT > 0.8 && this.sinkT < 3.0 && Math.random() < dt * 1.5) sc.ripple(this.x + (Math.random() - 0.5) * this.len * 0.5, this.y, 1.0);
    }
    // health pips: small, a fixed height over the hull (no heave)
    var g = this.pips; g.clear();
    if (q && !sinking && q.max > 1 && vis) { var py = this.y - hAbove - 6; for (var i = 0; i < q.max; i++) { var px = this.x + (i - (q.max - 1) / 2) * 7; g.fillStyle(0x000000, 0.55); g.fillCircle(px, py, 3.2); g.fillStyle(i < q.hp ? 0xff5a3a : 0x3a2a22, 1); g.fillCircle(px, py, 2.2); } }
    this.lastY = this.spr.y; // for the level test
    if ((sinking && this.sinkT >= 3.4) || (this.landT !== undefined && this.fade <= 0)) this.destroy();
  };
  Vessel.prototype.destroy = function () { if (this.dead) return; this.dead = true; this.trail.alive = false; [this.spr, this.under, this.smear, this.fl, this.foam, this.bowW, this.pips].forEach(function (o) { o.destroy(); }); };

  function BoatView(sc, q) { Vessel.call(this, sc, q, q.type === 'boat2' ? 'boat2' : 'boat1'); }
  BoatView.prototype = Object.create(Vessel.prototype);


  // ---- raft telegraph: pulsing marker where it will land + a countdown, from the moment the battle starts
  function TeleView(sc, e) {
    this.sc = sc; this.e = e; this.t = 0; this.dead = false; this.ending = false;
    this.x = sc.X(e.x); this.y = sc.Y(F.WATER) + sc.uy * 0.1; this.at = e.at; this.t0 = sc.s.t;
    this.ring = sc.add.image(this.x, this.y, 'ringthick').setTint(0xff4a2a).setDisplaySize(sc.ux * 1.6, sc.uy * 0.9); sc.L.low.add(this.ring);
    this.arrow = sc.add.image(this.x, this.y - sc.uy * 1.2, 'arrow').setDisplaySize(sc.ux * 0.8, sc.ux * 0.8).setBlendMode(Phaser.BlendModes.ADD); sc.L.top.add(this.arrow);
    this.lab = sc.txt(this.x, this.y + sc.uy * 0.9, '', 12, { color: '#ffd0c0', st: 3 }); sc.L.top.add(this.lab);
    var fx = sc.X(clamp(e.from !== undefined ? e.from : e.x, 0, F.COLS)), ly = sc.Y(F.RAFT.lane) + 2; // the raft's path along the bank lane
    this.line = sc.add.tileSprite(Math.min(fx, this.x), ly, Math.max(3, Math.abs(this.x - fx)), 3, 'px').setOrigin(0, 0.5).setTint(0xff6a4a).setAlpha(0.35); sc.L.water.add(this.line);
  }
  TeleView.prototype.end = function () { if (this.ending) return; this.ending = true; var me = this; this.sc.tweens.add({ targets: [this.ring, this.arrow, this.lab, this.line], alpha: 0, duration: 300, onComplete: function () { me.destroy(); } }); };
  TeleView.prototype.update = function (dt) {
    if (this.ending) return; var sc = this.sc; this.t += dt;
    var left = Math.max(0, this.at - (sc.s.t - this.t0)), pu = 0.5 + 0.5 * Math.sin(this.t * 8);
    this.ring.setAlpha(0.55 + 0.4 * pu).setDisplaySize(sc.ux * (1.4 + pu * 0.4), sc.uy * (0.8 + pu * 0.2));
    this.arrow.setY(this.y - sc.uy * (1.3 + pu * 0.3)).setAlpha(0.7 + 0.3 * pu);
    this.lab.setText(left > 0.5 ? 'RAFT ' + Math.ceil(left) : 'LANDING!');
    this.line.setAlpha(0.18 + 0.15 * pu);
    if (sc.s.phase !== 'battle') this.end();
  };
  TeleView.prototype.destroy = function () { if (this.dead) return; this.dead = true; [this.ring, this.arrow, this.lab, this.line].forEach(function (o) { o.destroy(); }); };

  // ---- raft: the same side-profile vessel poling along the bank lane to its landing spot, crew firing cover
  function RaftView(sc, q) { Vessel.call(this, sc, q, 'raft'); this.gunT = 1.5 + Math.random(); }
  RaftView.prototype = Object.create(Vessel.prototype);
  RaftView.prototype.land = function () { this.landT = 0; this.leaving = true; };
  RaftView.prototype.flee = function () { if (this.landT === undefined && this.sinkT < 0) this.landT = 0; this.leaving = true; }; // poles away and fades
  RaftView.prototype.update = function (dt, q) {
    var sc = this.sc;
    // covering fire as it nears the bank (no damage; it reads as a threat)
    this.gunT -= dt;
    if (q && this.gunT <= 0 && this.x > 0 && this.x < sc.VW && this.sinkT < 0 && this.landT === undefined && sc.mode === 'play') {
      this.gunT = 1.6 + Math.random() * 1.4; var tgt = { x: q.x + (Math.random() - 0.5) * 3, y: F.WATER + 1.5 }; this.fire(tgt);
    }
    Vessel.prototype.update.call(this, dt, q);
  };

  // ---- raider: Rio's bandit sheet (faces the viewer): walks to the nearest wall, hacks at it, falls when shot
  function RaiderView(sc, q) {
    this.sc = sc; this.id = q.id; this.j = ANIM.bandits.f; this.figH = sc.uy * 2.15; this.t = 0; this.phase = 0; this.dirX = -1;
    this.leaving = false; this.dead = false; this.dieT = -1; this.fleeT = -1; this.spawn = 0;
    this.x = sc.X(q.x); this.y = sc.Y(q.y);
    this.sh = sc.add.image(0, 0, 'shadow').setDisplaySize(sc.ux * 0.8, sc.uy * 0.3).setAlpha(0.55); sc.L.low.add(this.sh);
    // a pale rim (a slightly larger flat copy behind) so the dark figures read on the prairie, and a red enemy ring
    this.rim = sc.add.sprite(this.x, this.y, sc.SH.bandits.key, 0).setTintFill(0xfff0d0).setAlpha(0.7); sc.L.units.add(this.rim);
    this.spr = sc.add.sprite(this.x, this.y, sc.SH.bandits.key, 0); sc.L.units.add(this.spr);
    this.ring = sc.add.image(0, 0, 'ringthick').setTint(0xff2a10).setDisplaySize(sc.ux * 1.1, sc.uy * 0.5).setAlpha(0.9); sc.L.low.add(this.ring);
  }
  RaiderView.prototype.die = function () { if (this.dieT < 0) this.dieT = 0; this.leaving = true; };
  RaiderView.prototype.flee = function () { if (this.fleeT < 0 && this.dieT < 0) this.fleeT = 0; this.leaving = true; };
  RaiderView.prototype.gone = function () { this.leaving = true; if (this.dieT < 0 && this.fleeT < 0) this.fleeT = 0; };
  RaiderView.prototype.update = function (dt, q) {
    var sc = this.sc, j = this.j, fr; this.t += dt; this.spawn += dt;
    var lx = this.x, ly = this.y;
    if (q) { this.x = sc.X(q.x); this.y = sc.Y(q.y); this.q = q; }
    if (this.fleeT >= 0) { this.fleeT += dt; this.y -= dt * sc.uy * 2.2; this.x += this.dirX * dt * sc.ux * 0.4; }
    var d = Math.hypot(this.x - lx, this.y - ly); if (Math.abs(this.x - lx) > 0.05) this.dirX = this.x > lx ? 1 : -1;
    var a = 1;
    if (this.dieT >= 0) { this.dieT += dt; fr = j.die[Math.min(3, Math.floor(this.dieT * 9))]; a = this.dieT > 2.2 ? Math.max(0, 1 - (this.dieT - 2.2) / 0.8) : 1; }
    else if (q && q.dig) { var p = (this.t % 0.55) / 0.55; fr = j.attack[Math.min(3, Math.floor(p * 4))]; if (p < dt / 0.55 * 1.2) { var wx = sc.X(q.wc + 0.5) + (this.x < sc.X(q.wc + 0.5) ? -1 : 1) * sc.ux * 0.3, wy = sc.Y(q.wr + 0.7); sc.pickPuff(wx, wy, 0.6); SFX.play('dig'); } this.dirX = q.wc + 0.5 > q.x ? 1 : -1; }
    else { this.phase += d / (sc.uy * 0.32); fr = j.walk[Math.floor(this.phase) % 4]; }
    if (this.fleeT >= 0) { fr = j.walk[Math.floor(this.t * 10) % 4]; a = Math.max(0, 1 - this.fleeT / 0.9); }
    var an = j.anchor[fr], flip = j.aim !== 0 && this.dirX !== j.aim, sc0 = this.figH / j.height;
    var k2 = Math.min(1, this.spawn / 0.35), hop = k2 < 1 ? Math.sin(k2 * PI) * sc.uy * 0.8 : 0;
    this.spr.setFrame(fr).setOrigin((flip ? 192 - an[0] : an[0]) / 192, an[1] / 192).setFlipX(flip).setPosition(this.x, this.y - hop).setScale(sc0).setDepth(this.dieT >= 0 ? this.y - 30 : this.y).setAlpha(a);
    this.spr.setTint(this.dieT >= 0 && this.dieT > 0.4 ? 0xb8a898 : 0xfff4ec);
    var rk = 1.09; this.rim.setFrame(fr).setOrigin(this.spr.originX, this.spr.originY - (rk - 1) * 0.02).setFlipX(flip).setPosition(this.spr.x, this.spr.y + 1).setScale(sc0 * rk).setDepth(this.spr.depth - 0.01).setAlpha(this.dieT >= 0 ? 0 : 0.6 * a);
    this.sh.setPosition(this.x + 2, this.y).setAlpha(0.55 * a); this.ring.setPosition(this.x, this.y).setAlpha(this.dieT >= 0 || this.fleeT >= 0 ? 0 : 0.65 + 0.3 * Math.sin(this.t * 8));
    if (a <= 0) this.destroy();
  };
  RaiderView.prototype.destroy = function () { if (this.dead) return; this.dead = true; this.spr.destroy(); this.rim.destroy(); this.sh.destroy(); this.ring.destroy(); };

  // ---- shell: iron ball on an arc with its shadow on the ground and a smoke trail
  function ShellView(sc, sh) {
    this.sc = sc; this.sh = sh;
    this.img = sc.add.image(0, 0, 'ball').setDisplaySize(sc.ux * 0.42, sc.ux * 0.42); sc.L.fx.add(this.img);
    this.shd = sc.add.image(0, 0, 'shadow').setAlpha(0.4); sc.L.low.add(this.shd);
    var x0 = sc.X(sh.x0), y0 = sc.Y(sh.y0);
    if (sh.mine) { var cv = null; sc.canV.forEach(function (v) { if (Math.abs(v.k.c + 0.5 - sh.x0) < 0.01 && Math.abs(v.k.r + 0.5 - sh.y0) < 0.01) cv = v; }); if (cv) { var m = cv.muzzle(); x0 = m.x; y0 = m.y; } }
    else if (sh.__mx !== undefined) { x0 = sh.__mx; y0 = sh.__my; } else y0 -= sc.uy * 0.3;
    this.x0 = x0; this.y0 = y0; this.x1 = sc.X(sh.x); this.y1 = sc.Y(sh.y);
    this.h = sc.ux * 1.4 + Math.hypot(this.x1 - x0, this.y1 - y0) * 0.32;
    if (!sh.mine) this.img.setTint(0xffd0c0);
  }
  ShellView.prototype.update = function (sh) {
    var sc = this.sc, k = clamp(sh.t / sh.d, 0, 1), x = lerp(this.x0, this.x1, k), gy = lerp(this.y0, this.y1, k), z = Math.sin(k * PI) * this.h;
    var y = gy - z, sz = sc.ux * (0.36 + 0.22 * Math.sin(k * PI));
    this.img.setPosition(x, y).setDisplaySize(sz, sz).setRotation(k * 8);
    this.shd.setPosition(x, gy + 2).setDisplaySize(sc.ux * (0.5 - 0.25 * Math.sin(k * PI)), sc.ux * 0.22).setAlpha(0.18 + 0.32 * (1 - Math.sin(k * PI)));
    if (Math.random() < 0.35 * sc.fxk) sc.P.smoke.emitParticleAt(x, y, 1);
  };
  ShellView.prototype.destroy = function () { this.img.destroy(); this.shd.destroy(); };

  W.views = { FortView: FortView, CannonView: CannonView, BoatView: BoatView, RaftView: RaftView, RaiderView: RaiderView };
})();

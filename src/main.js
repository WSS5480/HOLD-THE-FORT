// Hold the Fort — Phaser scene shell: boot, layers, cameras, the frame loop, auto quality, debug hook.
// fort.js is the rules (pure). world.js draws the board and turns engine events into motion/impact/sound; ui.js is HUD,
// input and screens; auto.js is the scripted player (attract loop behind the title, and the capture scripts).
(function () {
  'use strict';
  var F = window.Fort, SFX = window.SFX, TEX = window.TEX, W = window.FW;
  var Q = Math.min(window.devicePixelRatio || 1, 2);
  var QS = new URLSearchParams(location.search);
  // big screens: cap the drawn pixels (~2.3 MP) so a computer's GPU keeps a steady 60 fps instead of stuttering
  (function () { var w = window.innerWidth || 800, h = window.innerHeight || 800; if (w * h * Q * Q > 2.3e6) Q = Math.max(1, Math.min(Q, Math.sqrt(2.3e6 / (w * h)))); })();
  if (QS.has('q')) Q = +QS.get('q');
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  // Board for this screen. Portrait phones and small windows keep the 14x20 phone board. Wide screens (computer,
  // tablet in landscape) get more columns and fewer rows, cells ~56 px, so the whole width is play space.
  function boardFor(VW, VH) {
    var f = QS.get('board'); if (f && /^\d+x\d+$/.test(f)) { var m = f.split('x'); return { cols: +m[0], rows: +m[1] }; }
    if (VW < VH * 1.15 || VW < 900 || VH < 560) return { cols: 14, rows: 20 };
    var TOP = clamp(Math.round(VH * 0.068), 48, 60), BOT = clamp(Math.round(VH * 0.15), 100, 132), avH = VH - TOP - BOT - 6;
    var rows = clamp(Math.round(avH / 56), 13, 16), u = avH / rows, cols = clamp(Math.floor(VW * 0.935 / (u * 1.02)), 14, 34);
    return { cols: cols, rows: rows };
  }
  var proto = {
    Extends: Phaser.Scene,
    initialize: function () { Phaser.Scene.call(this, { key: 'fort' }); },
    preload: function () { this.preloadArt(); },
    create: function () {
      var sc = this;
      this.Q = Q; this.QS = QS;
      this.VW = this.scale.width / Q; this.VH = this.scale.height / Q;
      var bd = boardFor(this.VW, this.VH); F.setBoard(bd.cols, bd.rows); this.board = bd;
      this.layout();
      TEX.make(this); this.prepArt();
      var L = this.L = {};
      ['back', 'ground', 'terr', 'water', 'low', 'units', 'smoke', 'fx', 'sky', 'top', 'ui', 'over'].forEach(function (k, i) { L[k] = sc.add.layer(); L[k].setDepth(i * 10); });
      var cam = this.cam = this.cameras.main; cam.setZoom(Q); cam.centerOn(this.VW / 2, this.VH / 2); cam.setBackgroundColor('#140c06');
      this.ucam = this.cameras.add(0, 0, this.scale.width, this.scale.height); this.ucam.setZoom(Q); this.ucam.centerOn(this.VW / 2, this.VH / 2);
      Object.keys(L).forEach(function (k) { if (k === 'ui' || k === 'over') cam.ignore(L[k]); else sc.ucam.ignore(L[k]); });
      this.pool = {}; this.txtPool = []; this.fxk = 1; this.qLevel = 0; this.qT = { n: 0, sum: 0, bad: 0, cool: 0 };
      this.freeze = 0; this.slowT = 0; this.speed = 1; this.gt = 0; this.evc = {};
      this.buildWorld();
      this.buildHud();
      this.setupInput();
      document.getElementById('boot').className = 'off';
      this.seed = +(QS.get('seed') || 0) || ((Date.now() % 100000) + 1);
      this.newGame(this.seed);
      if (QS.has('play')) this.startPlay(true); else this.showTitle();
      this.fpsT = this.txt(4, this.VH - 4, '', 10, { ox: 0, oy: 1, st: 2 }).setVisible(QS.has('fps')); this.L.ui.add(this.fpsT);
      window.__fort = this.debugApi();
      var w0 = window.innerWidth;
      // outside a game, a window that would get a different board (or a big width change) reloads at the new size;
      // during a game the board stays and the canvas just re-fits
      this.scale.on('resize', function () {
        if (sc.resizing || sc.mode === 'play') return;
        var nb = boardFor(window.innerWidth, window.innerHeight);
        if (nb.cols !== sc.board.cols || nb.rows !== sc.board.rows || Math.abs(window.innerWidth - w0) > w0 * 0.25) location.reload();
      });
    },
    // ------------------------------------------------------------------ geometry: 14x20 board, HUD above, controls below
    layout: function () {
      var VW = this.VW, VH = this.VH;
      this.TOP = clamp(Math.round(VH * 0.068), 48, 60);
      this.BOT = clamp(Math.round(VH * 0.15), 100, 132);
      var avH = VH - this.TOP - this.BOT - 6;
      var ux = VW * 0.935 / F.COLS, uy = Math.min(ux * 1.1, avH / F.ROWS); // inset: painted ground shows past every ring
      if (uy < ux * 0.84) ux = uy / 0.84;
      this.ux = ux; this.uy = uy; this.bw = ux * F.COLS; this.bh = uy * F.ROWS;
      this.bx0 = (VW - this.bw) / 2; this.by0 = this.TOP + 4 + Math.max(0, (avH - this.bh) / 2);
      this.botY = this.by0 + this.bh;
    },
    X: function (c) { return this.bx0 + c * this.ux; },
    Y: function (r) { return this.by0 + r * this.uy; },
    toCell: function (x, y) { return { x: (x - this.bx0) / this.ux, y: (y - this.by0) / this.uy }; },

    // ------------------------------------------------------------------ frame loop
    update: function (time, delta) {
      // real elapsed time (Phaser's smoothed delta hides a slow phone: the game would run in slow motion and auto quality never trips)
      var raw = this.game.loop.rawDelta || delta, dt = Math.min(raw / 1000, 0.05);
      this.gt += dt;
      if (this.mode === 'play') this.quality(raw);
      var rdt = dt; // real time for UI
      if (this.freeze > 0) { this.freeze -= dt; dt *= 0.03; }
      if (this.slowT > 0) { this.slowT -= rdt; this.speed = this.slowT <= 0 ? 1 : this.slowT < 0.5 ? lerp(1, 0.25, this.slowT / 0.5) : 0.25; }
      var sdt = dt * this.speed;
      var s = this.s;
      var run = (this.mode === 'play' && !this.paused) || this.mode === 'title';
      if (run) {
        if (this.autoOn) this.autoplay(sdt);
        if (this.mode === 'play') this.inputTick(sdt);
        var ev = F.step(s, sdt, []);
        for (var i = 0; i < ev.length; i++) this.onEvent(ev[i]);
      }
      this.syncWorld(run ? sdt : 0, rdt);
      this.updHud(rdt);
      if (this.fpsT.visible) this.fpsT.setText(Math.round(this.game.loop.actualFps) + ' fps q' + this.qLevel);
    },
    // automatic quality (from Rio): judged every ~1.5 s of real frames over 24 ms -> fewer particles, then lower render scale
    quality: function (delta) {
      if (this.game.__manual || this.qLevel >= 3) return;
      var q = this.qT; q.cool -= delta;
      if (delta > 250) return;
      q.n++; q.sum += delta;
      if (q.n < 90 && q.sum < 1500) return;
      var avg = q.sum / q.n; q.n = 0; q.sum = 0;
      if (avg > 24 && q.cool <= 0) { q.bad++; if (q.bad >= (this.qLevel ? 2 : 1)) { q.bad = 0; q.cool = 2500; this.stepDown(); } } else if (avg <= 24) q.bad = 0;
    },
    stepDown: function () {
      var sc = this; this.qLevel++;
      if (this.qLevel === 1) { this.fxk = 0.5; Object.keys(this.P).forEach(function (k) { sc.P[k].maxParticles = Math.max(20, Math.round((sc.P[k].maxParticles || 100) * 0.5)); }); if (this.caus) this.caus.forEach(function (t, i) { if (i) t.setVisible(false); }); }
      else this.setRes(this.qLevel === 2 ? 1.5 : 1);
      if (this.qLevel >= 2) this.fxk = 0.35;
      window.__fortQ = this.qLevel;
    },
    setRes: function (q) {
      if (Q <= q) return; Q = q; this.Q = q; this.resizing = true;
      this.scale.resize(Math.round(this.VW * Q), Math.round(this.VH * Q));
      [this.cam, this.ucam].forEach(function (c) { c.setSize(Math.round(this.VW * Q), Math.round(this.VH * Q)); c.setZoom(Q); c.centerOn(this.VW / 2, this.VH / 2); }, this);
      this.resizing = false;
    },

    debugApi: function () {
      var sc = this;
      return {
        scene: sc, get s() { return sc.s; }, F: F,
        mode: function () { return sc.mode; },
        start: function (skipHow) { sc.startPlay(skipHow !== false); },
        auto: function (on) { sc.autoOn = on !== false; },
        cellXY: function (c, r) { return { x: sc.X(c), y: sc.Y(r) }; },
        tap: function (x, y) { sc.pDown({ x: x, y: y, id: 1, touch: true }); sc.pUp({ x: x, y: y, id: 1, touch: true }); },
        down: function (x, y, id) { sc.pDown({ x: x, y: y, id: id || 1, touch: true }); },
        move: function (x, y, id) { sc.pMove({ x: x, y: y, id: id || 1, touch: true }); },
        up: function (x, y, id) { sc.pUp({ x: x, y: y, id: id || 1, touch: true }); },
        evc: function () { return Object.assign({}, sc.evc); },
        ui: function () { return sc.uiRects(); },
        advance: function (frames, ms, skip) { var g = sc.game; ms = ms || 1000 / 30; if (!g.__manual) { g.loop.sleep(); g.__manual = true; g.__t = performance.now(); sc.tweens.getDelta = function () { return ms * sc.tweens.timeScale; }; } for (var i = 0; i < frames; i++) { g.__t += ms; if (skip && i < frames - 1) g.headlessStep(g.__t, ms); else g.step(g.__t, ms); } },
        grab: function (n, q) { var out = [], cv = sc.game.canvas; for (var i = 0; i < n; i++) { this.advance(1); out.push(cv.toDataURL('image/jpeg', q || 0.85)); } return out; },
        fps: function () { return sc.game.loop.actualFps; },
        q: function () { return sc.qLevel; }
      };
    }
  };
  Object.keys(W).forEach(function (k) { proto[k] = W[k]; });
  var Scene = new Phaser.Class(proto);
  function boot() {
    var el = document.getElementById('game'), r = el.getBoundingClientRect(), VW = Math.max(320, r.width), VH = Math.max(480, r.height);
    new Phaser.Game({
      type: Phaser.AUTO, parent: 'game', width: Math.round(VW * Q), height: Math.round(VH * Q), backgroundColor: '#140c06',
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: true, powerPreference: 'high-performance', roundPixels: false },
      input: { activePointers: 3 }, disableContextMenu: true, banner: false, fps: { target: 60 },
      scene: [Scene]
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

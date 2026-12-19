// Hold the Fort — HUD, touch controls, banners and screens (title + attract, how to play, pause, score breakdown, result).
// Touch rule everywhere: a quick tap acts where you tapped; hold or drag lifts the piece / cannon / crosshair above your
// thumb (never under it), snaps it to the grid with a green/red ghost, and acts on release (battle: fires while held).
(function () {
  'use strict';
  var F = window.Fort, SFX = window.SFX, TEX = window.TEX, W = window.FW;
  var PI = Math.PI, TAU = PI * 2, WEST = W.WEST, FONT = W.FONT, buzz = W.buzz;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  var LIFT = 78, TAPMS = 170;
  var PH = { pick: ['PICK YOUR FORT', 0xffd24a], cannons: ['PLACE CANNONS', 0xffc040], battle: ['BATTLE', 0xff5a3a], repair: ['REBUILD', 0x5ac8ff], over: ['FORT FALLEN', 0x888888] };
  var store = { get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

  W.txt = function (x, y, s, size, o) {
    o = o || {};
    var t = this.add.text(x, y, s, { fontFamily: o.font || FONT, fontSize: size + 'px', fontStyle: o.style || '900', color: o.color || '#fff', stroke: o.stroke || '#1a0d05', strokeThickness: o.st === undefined ? Math.max(2, size / 6) : o.st, align: o.align || 'center', resolution: this.Q * 1.2,
      wordWrap: o.wrap ? { width: o.wrap } : undefined, lineSpacing: o.ls || 0,
      shadow: o.shadow === false ? undefined : { offsetX: 0, offsetY: Math.max(1, size / 12), color: 'rgba(0,0,0,0.6)', blur: 0, fill: true, stroke: true } });
    t.setOrigin(o.ox === undefined ? 0.5 : o.ox, o.oy === undefined ? 0.5 : o.oy);
    return t;
  };
  // wooden panel with a gold rim
  W.panel = function (g, x, y, w, h, r, a) {
    g.fillStyle(0x000000, 0.45 * (a || 1)); g.fillRoundedRect(x + 2, y + 4, w, h, r);
    g.fillGradientStyle(0x4a2e18, 0x4a2e18, 0x26160a, 0x26160a, a || 0.96); g.fillRoundedRect(x, y, w, h, r);
    g.lineStyle(2, 0xd8a850, 0.85); g.strokeRoundedRect(x + 1, y + 1, w - 2, h - 2, r);
    g.lineStyle(1, 0xffe0a0, 0.25); g.strokeRoundedRect(x + 4, y + 4, w - 8, h - 8, Math.max(2, r - 3));
  };
  // a button: rounded slab + label; registered for hit tests while its group is visible
  W.button = function (parent, x, y, w, h, label, col, fn, o) {
    o = o || {};
    var c = this.add.container(x, y), g = this.add.graphics(), dark = Phaser.Display.Color.IntegerToColor(col).darken(35).color;
    g.fillStyle(0x000000, 0.45); g.fillRoundedRect(-w / 2 + 1, -h / 2 + 4, w, h, h / 2.6);
    g.fillGradientStyle(col, col, dark, dark, 1); g.fillRoundedRect(-w / 2, -h / 2, w, h, h / 2.6);
    g.fillStyle(0xffffff, 0.22); g.fillRoundedRect(-w / 2 + 4, -h / 2 + 3, w - 8, h * 0.36, h / 4);
    g.lineStyle(2, 0x2a1406, 0.8); g.strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2.6);
    var t = this.txt(0, 0, label, o.size || Math.min(22, h * 0.42), { font: o.font || WEST, color: o.color || '#fff7e0', st: o.st || 4 });
    c.add([g, t]); parent.add(c); c.lab = t;
    var b = { c: c, w: w, h: h, fn: fn, group: o.group || null, name: o.name };
    (this.btns || (this.btns = [])).push(b); c.btn = b;
    return c;
  };
  W.visibleBtn = function (b) { var o = b.c; while (o) { if (!o.visible || o.alpha === 0) return false; o = o.parentContainer; } return b.c.displayList ? b.c.displayList.visible !== false : true; };
  W.btnAt = function (x, y) {
    for (var i = this.btns.length - 1; i >= 0; i--) {
      var b = this.btns[i]; if (!b.c.active || !this.visibleBtn(b)) continue;
      var m = b.c.getWorldTransformMatrix(), bx = m.tx, by = m.ty;
      if (Math.abs(x - bx) <= b.w / 2 + 4 && Math.abs(y - by) <= b.h / 2 + 4) return b;
    }
    return null;
  };

  // ======================================================================= HUD
  W.buildHud = function () {
    var sc = this, L = this.L, VW = this.VW, VH = this.VH, TOP = this.TOP;
    this.btns = [];
    var hud = this.hud = this.add.container(0, 0); L.ui.add(hud);
    var g = this.add.graphics(); hud.add(g);
    g.fillGradientStyle(0x2c1a0c, 0x2c1a0c, 0x1a0e06, 0x1a0e06, 0.94); g.fillRect(0, 0, VW, TOP);
    g.lineStyle(2, 0xd8a850, 0.8); g.lineBetween(0, TOP, VW, TOP);
    this.roundT = this.txt(12, TOP * 0.34, 'ROUND 1', 15, { font: WEST, ox: 0, color: '#ffe6b0', st: 3 }); hud.add(this.roundT);
    this.subT = this.txt(12, TOP * 0.66, '', 11, { ox: 0, color: '#d8c0a0', st: 2 }); hud.add(this.subT);
    // score (tap -> breakdown)
    this.scoreBtn = this.button(hud, VW / 2, TOP * 0.5, 132, 44, '0', 0x6a4220, function () { sc.showSheet(); }, { size: 22, name: 'score' });
    this.scoreLab = this.txt(0, 15, 'SCORE ▸', 8, { color: '#ffd890', st: 2 }); this.scoreBtn.add(this.scoreLab); this.scoreBtn.lab.setY(-3);
    this.pauseBtn = this.button(hud, VW - 30, TOP * 0.48, 44, 44, 'II', 0x5a3a1c, function () { sc.pause(); }, { size: 16, font: FONT, name: 'pause' });
    // phase timer bar
    this.barG = this.add.graphics(); hud.add(this.barG);
    this.barT = this.txt(VW - 64, TOP + 10, '', 11, { ox: 1, color: '#fff', st: 3 }); hud.add(this.barT);
    this.bigCount = this.txt(VW / 2, this.Y(11), '', 120, { font: WEST, color: '#ff5a3a', st: 10 }).setAlpha(0); L.ui.add(this.bigCount);
    // bottom controls
    var by = this.botY, bh = VH - by;
    this.botH = bh;
    var bot = this.bot = this.add.container(0, by); L.ui.add(bot);
    var bg = this.add.graphics(); bot.add(bg);
    bg.fillGradientStyle(0x22140a, 0x22140a, 0x140a04, 0x140a04, 0.9); bg.fillRect(0, 0, VW, bh); bg.lineStyle(2, 0xd8a850, 0.7); bg.lineBetween(0, 0, VW, 0);
    this.hintT = this.txt(VW / 2, 14, '', bh < 115 ? 11 : 13, { color: '#f3dfb8', st: 3 }); bot.add(this.hintT);
    this.infoT = this.txt(VW / 2, bh * 0.58, '', 22, { font: WEST, color: '#ffe6b0', st: 4 }); bot.add(this.infoT);
    // cannon icons (cannons phase: left to place; battle: loaded)
    this.icons = [];
    for (var i = 0; i < 8; i++) { var ic = this.add.sprite(0, 0, this.SH.cannon.key, 0).setVisible(false); bot.add(ic); this.icons.push(ic); }
    // rebuild controls: ROTATE (big, left), the piece tray (centre, drag from it or touch the board), NEXT (right)
    var rs = Math.max(56, Math.min(76, bh - 40));
    this.rotBtn = this.button(bot, 14 + rs / 2 + 6, bh / 2 + 14, rs + 12, rs, '⟳', 0x2f6fb0, function () { sc.rotate(); }, { size: 34, font: FONT, name: 'rotate' });
    this.rotLab = this.txt(0, rs / 2 - 9, 'ROTATE', 9, { color: '#d8ecff', st: 2 }); this.rotBtn.add(this.rotLab); this.rotBtn.lab.setY(-6);
    this.trayX = VW / 2 + 4; this.trayY = bh / 2 + 14; this.trayW = Math.min(150, VW - 2 * (rs + 40) - 50); this.trayH = bh - 36;
    this.trayG = this.add.graphics(); bot.add(this.trayG);
    this.trayBlocks = []; this.nextBlocks = []; this.floatBlocks = [];
    for (i = 0; i < 5; i++) {
      var b1 = this.add.image(0, 0, this.wallKey).setOrigin(0.5, 1); bot.add(b1); this.trayBlocks.push(b1);
      var b2 = this.add.image(0, 0, this.wallKey).setOrigin(0.5, 1); bot.add(b2); this.nextBlocks.push(b2);
      var b3 = this.add.image(0, 0, this.wallKey).setOrigin(0.5, 1).setVisible(false); L.top.add(b3); this.floatBlocks.push(b3);
    }
    this.nextX = VW - 46; this.nextLab = this.txt(this.nextX, bh / 2 - 12, 'NEXT', 11, { color: '#d8c0a0', st: 2 }); bot.add(this.nextLab);
    // PASS (Dec 19 2026, Steve: "Need to be able to pass the repair pieces"): skip the piece in hand, NEXT comes up
    this.passBtn = this.button(bot, this.nextX, bh - 20, 72, 30, 'PASS', 0x8a5a2a, function () { sc.pass(); }, { size: 14, font: FONT, name: 'pass' });
    this.ghostCan = this.add.sprite(0, 0, this.SH.cannon.key, 0).setVisible(false).setAlpha(0.7); L.top.add(this.ghostCan);
    this.banners = [];
    this.trayK = 1; // tray piece visible (0 while it rides the finger)
  };
  W.layoutPiece = function (blocks, cells, cx, cy, size, alpha, tint) {
    var w = 0, h = 0; (cells || []).forEach(function (p) { w = Math.max(w, p[0] + 1); h = Math.max(h, p[1] + 1); });
    var sc = this;
    blocks.forEach(function (b, i) {
      var p = cells && cells[i]; if (!p) { b.setVisible(false); return; }
      var x = cx + (p[0] - (w - 1) / 2) * size, y = cy + (p[1] + 1 - h / 2) * size;
      b.setVisible(true).setTexture(sc.pieceTex(cells, p)).setPosition(x, y).setAlpha(alpha === undefined ? 1 : alpha).setTint(tint || 0xffffff);
      b.setDisplaySize(size + 0.4, size * sc.wallK).setDepth(y);
    });
    return { w: w, h: h };
  };
  // wall tile for one cell of a piece, joined to the piece's other cells
  W.pieceTex = function (cells, p) {
    var has = function (dc, dr) { return cells.some(function (q) { return q[0] === p[0] + dc && q[1] === p[1] + dr; }); };
    return this.wallTex((has(0, -1) ? 0 : 1) | (has(1, 0) ? 0 : 2) | (has(0, 1) ? 0 : 4) | (has(-1, 0) ? 0 : 8), 0);
  };
  W.updHud = function (dt) {
    var s = this.s, sc = this, VW = this.VW, TOP = this.TOP, play = this.mode === 'play' || this.mode === 'overwait';
    this.hud.setVisible(play); this.bot.setVisible(play);
    if (!play) { this.bigCount.setAlpha(0); return; }
    var ph = PH[s.phase] || PH.pick;
    this.roundT.setText('ROUND ' + s.round);
    var boats = s.ships.filter(function (q) { return q.sink <= 0; }).length + s.rafts.filter(function (q) { return q.sink <= 0 && q.delay <= 0; }).length;
    this.subT.setText(s.phase === 'battle' ? (s.raiders.length ? boats + ' BOATS · ' + s.raiders.length + ' RAIDERS' : ph[0] + ' · ' + boats + ' BOAT' + (boats === 1 ? '' : 'S')) : ph[0]);
    var room = VW / 2 - 66 - 16; this.subT.setScale(this.subT.width > room ? room / this.subT.width : 1);
    // score counts up
    this.shownScore = this.shownScore === undefined ? s.score : lerp(this.shownScore, s.score, Math.min(1, dt * 8));
    var ss = String(Math.round(this.shownScore + 0.4)); if (this.scoreBtn.lab.text !== ss) { this.scoreBtn.lab.setText(ss); if (Math.round(this.shownScore) !== s.score) this.scoreBtn.setScale(1.08); }
    this.scoreBtn.setScale(lerp(this.scoreBtn.scale, 1, Math.min(1, dt * 10)));
    // timer bar; last 5 s of rebuild pulse red with a tick each second
    var tot = s.phase === 'cannons' ? F.T.cannons : s.phase === 'battle' ? F.T.battle : s.phase === 'repair' ? F.T.repair : 1;
    var k = s.phase === 'pick' || s.phase === 'over' ? 1 : clamp(s.left / tot, 0, 1), g = this.barG, x0 = 10, w = VW - 80, y = TOP + 5, col = ph[1];
    var hurry = s.phase === 'repair' && s.left < 5 && s.left > 0;
    if (hurry) { var sec = Math.ceil(s.left); if (sec !== this.lastSec) { this.lastSec = sec; SFX.play('tick'); buzz(8); this.bigCount.setText(String(sec)).setAlpha(0.55).setScale(1.5); this.tweens.add({ targets: this.bigCount, scale: 1, alpha: 0.18, duration: 600, ease: 'Cubic.easeOut' }); if (sec === 5 && !this.hurried) { this.hurried = true; SFX.say('hurry'); } } col = Math.sin(this.gt * 14) > 0 ? 0xff3a20 : 0xffb040; }
    else { this.lastSec = -1; this.bigCount.setAlpha(0); }
    g.clear(); g.fillStyle(0x000000, 0.55); g.fillRoundedRect(x0 - 2, y - 2, w + 4, 11, 5); g.fillStyle(col, 1); g.fillRoundedRect(x0, y, Math.max(6, w * k), 7, 3.5); g.fillStyle(0xffffff, 0.3); g.fillRoundedRect(x0 + 2, y + 1, Math.max(2, w * k - 4), 2, 1);
    if (hurry) { g.lineStyle(2, 0xff3a20, 0.6 + 0.4 * Math.sin(this.gt * 14)); g.strokeRoundedRect(x0 - 3, y - 3, w + 6, 13, 6); }
    this.barT.setPosition(VW - 12, y + 3).setText(s.phase === 'pick' || s.phase === 'over' ? '' : Math.ceil(Math.max(0, s.left)) + 's');
    // bottom bar per phase
    var rep = s.phase === 'repair';
    this.rotBtn.setVisible(rep); this.trayG.setVisible(rep); this.nextLab.setVisible(rep); this.passBtn.setVisible(rep);
    this.icons.forEach(function (ic) { ic.setVisible(false); });
    var hint = '', info = '';
    if (s.phase === 'pick') { hint = 'Tap the fort you will defend'; info = 'PICK YOUR FORT'; }
    else if (s.phase === 'cannons') { hint = s.cannonsLeft ? 'Tap inside your walls · ' + s.cannonsLeft + ' cannon' + (s.cannonsLeft === 1 ? '' : 's') + ' left' : 'Cannons ready'; this.showIcons(s.cannonsLeft + s.cannons.length, s.cannonsLeft, true); }
    else if (s.phase === 'battle') { var ready = s.cannons.filter(function (q) { return q.live && q.cd <= 0; }).length, live = s.cannons.filter(function (q) { return q.live; }).length; hint = live ? 'Tap a boat to fire · hold and drag to aim' : 'No cannons inside your walls!'; this.showIcons(live, ready, false); }
    else if (rep) hint = 'Drag a piece onto the board · close the ring';
    this.hintT.setText(hint); this.infoT.setText(info).setVisible(!rep);
    if (rep) this.drawTray();
    else { this.trayBlocks.forEach(function (b) { b.setVisible(false); }); this.nextBlocks.forEach(function (b) { b.setVisible(false); }); }
  };
  W.showIcons = function (n, lit, place) {
    var VW = this.VW, sz = Math.min(46, (VW - 40) / Math.max(1, n)), j = window.ANIM.cannon.b, sc = this, y = this.botH * 0.56;
    for (var i = 0; i < Math.min(n, 8); i++) {
      var ic = this.icons[i], an = j.anchor[0], on = place ? i < lit : i < lit;
      ic.setVisible(true).setFrame(0).setOrigin(an[0] / 192, an[1] / 192).setScale(sz * 1.3 / j.height).setPosition(VW / 2 + (i - (n - 1) / 2) * sz * 1.1, y + sz * 0.62)
        .setAlpha(on ? 1 : 0.28).setTint(on ? 0xffffff : 0x605850);
    }
  };
  W.drawTray = function () {
    var s = this.s, g = this.trayG, x = this.trayX, y = this.trayY, w = this.trayW, h = this.trayH;
    g.clear(); g.fillStyle(0x000000, 0.35); g.fillRoundedRect(x - w / 2, y - h / 2, w, h, 12);
    var pu = 0.5 + 0.5 * Math.sin(this.gt * 4); g.lineStyle(2, 0xffd890, 0.35 + 0.35 * pu * (this.drag ? 0 : 1)); g.strokeRoundedRect(x - w / 2, y - h / 2, w, h, 12);
    var pc = s.piece || [], pw = 0, phh = 0; pc.forEach(function (p) { pw = Math.max(pw, p[0] + 1); phh = Math.max(phh, p[1] + 1); });
    var size = Math.min(30, (w - 16) / Math.max(pw, 1), (h - 12) / (Math.max(phh, 1) + this.wallK - 1));
    this.layoutPiece(this.trayBlocks, pc, x, y + size * (this.wallK - 1) / 2, size, Math.max(this.trayK, this.drag && this.drag.fromTray ? 0.28 : 0));
    var ang = this.trayRot ? this.trayRot.a : 0, ca = Math.cos(ang), sa = Math.sin(ang), cy = y + size * (this.wallK - 1) / 2;
    var pop = 1 + 0.02 * pu + (this.trayPop || 0) * 0.35;
    this.trayBlocks.forEach(function (b) { if (!b.visible) return; b.setScale(b.scaleX * pop, b.scaleY * pop); if (ang) { var dx = b.x - x, dy = b.y - cy; b.setPosition(x + dx * ca - dy * sa, cy + dx * sa + dy * ca).setRotation(ang); } else b.setRotation(0); });
    var nx = s.next || [], nw = 0, nh = 0; nx.forEach(function (p) { nw = Math.max(nw, p[0] + 1); nh = Math.max(nh, p[1] + 1); });
    var ns = Math.min(14, 50 / Math.max(nw, nh + this.wallK - 1));
    this.layoutPiece(this.nextBlocks, nx, this.nextX, this.botH / 2 + 20 + ns * (this.wallK - 1) / 2, ns, 0.85, 0xd8d0c0);
  };

  // ======================================================================= banners (stack, pop, drift up)
  W.banner = function (s, col, big) {
    if (this.mode !== 'play') return;
    var sc = this, live = this.banners.filter(function (o) { return o.active; }); this.banners = live;
    var y0 = this.Y(12) + live.length * (big ? 52 : 40);
    var b = this.txt(this.VW / 2, y0, s, big ? 40 : 26, { font: WEST, color: col || '#fff', st: 7 }); this.L.ui.add(b); live.push(b);
    if (b.width > this.VW - 20) b.setScale((this.VW - 20) / b.width);
    var bs = b.scale; b.setScale(bs * 0.3).setAlpha(0);
    this.tweens.add({ targets: b, scale: bs, alpha: 1, duration: 280, ease: 'Back.easeOut' });
    this.tweens.add({ targets: b, alpha: 0, y: b.y - 30, delay: 1250, duration: 400, onComplete: function () { b.destroy(); } });
  };

  // ======================================================================= input
  W.setupInput = function () {
    var sc = this;
    this.input.addPointer(2);
    var P = function (p) { return { x: p.x / sc.Q, y: p.y / sc.Q, id: p.id, touch: !!p.wasTouch }; };
    this.input.on('pointerdown', function (p) { if (p.rightButtonDown && p.rightButtonDown()) { sc.rotate(); return; } sc.pDown(P(p)); });
    // computer: R, space or right-click turns the wall piece
    if (this.input.keyboard) this.input.keyboard.on('keydown', function (e) { if (e.key === 'r' || e.key === 'R' || e.key === ' ') { if (e.preventDefault) e.preventDefault(); sc.rotate(); } });
    this.input.on('pointermove', function (p) { if (p.isDown) sc.pMove(P(p)); });
    this.input.on('pointerup', function (p) { sc.pUp(P(p)); });
    this.input.on('pointerupoutside', function (p) { sc.pUp(P(p)); });
    this.downs = {};
  };
  W.onBoard = function (x, y) { return x >= this.bx0 - 4 && x <= this.bx0 + this.bw + 4 && y >= this.by0 - 4 && y <= this.botY + 2; };
  W.pDown = function (p) {
    SFX.unlock(); W.tapped();
    this.downs[p.id] = { x: p.x, y: p.y, t: this.gt };
    var ids = Object.keys(this.downs);
    // overlays and buttons first
    var b = this.btnAt(p.x, p.y);
    if (b && (!this.ov || b.group === this.ov)) { this.pressed = b; b.c.setScale(0.93); SFX.play('pick'); buzz(6); return; }
    if (this.ov) { if (this.ov === 'title') this.titleTap(p); return; }
    if (this.mode !== 'play' || this.paused) return;
    var s = this.s;
    // second finger while the first is down: rotate (rebuild)
    if (ids.length >= 2) { if (s.phase === 'repair') { this.rotate(); this.twoTap = true; } return; }
    if (s.phase === 'pick') { this.pickTap(p); return; }
    var trayHit = s.phase === 'repair' && Math.abs(p.x - this.trayX) < this.trayW / 2 + 8 && Math.abs(p.y - (this.botY + this.trayY)) < this.trayH / 2 + 8;
    if (!this.onBoard(p.x, p.y) && !trayHit) return;
    var mode = s.phase === 'battle' ? 'aim' : s.phase === 'cannons' ? 'cannon' : s.phase === 'repair' ? 'piece' : null;
    if (!mode) return;
    if (mode === 'cannon' && s.cannonsLeft <= 0) return;
    this.drag = { id: p.id, mode: mode, x: p.x, y: p.y, sx: p.x, sy: p.y, t0: this.gt, lift: 0, lifted: trayHit, fromTray: trayHit, touch: p.touch, shots: 0, lastShot: -9, fx: p.x, fy: p.y };
    if (trayHit) { this.drag.lift = p.touch ? LIFT : 30; this.trayK = 0; SFX.play('pick'); buzz(8); }
    if (mode === 'aim') this.cross.setVisible(true).setPosition(p.x, p.y).setAlpha(0.9);
  };
  W.pMove = function (p) {
    var d = this.drag; if (!d || d.id !== p.id) return;
    d.x = p.x; d.y = p.y;
    if (!d.lifted && Math.hypot(p.x - d.sx, p.y - d.sy) > 9) d.lifted = true;
  };
  W.pUp = function (p) {
    var dn = this.downs[p.id]; delete this.downs[p.id];
    if (this.pressed) { var b = this.pressed; this.pressed = null; b.c.setScale(1); if (this.btnAt(p.x, p.y) === b) b.fn(); return; }
    var d = this.drag; if (!d || d.id !== p.id) return;
    this.drag = null; d.x = p.x; d.y = p.y;
    if (this.twoTap && !Object.keys(this.downs).length) { this.twoTap = false; this.endDrag(d, false); return; }
    var quick = !d.lifted && this.gt - d.t0 < TAPMS + 0.15 * 0 && !d.fromTray;
    if (d.mode === 'aim') {
      if (quick || !d.shots) this.fireAt(quick ? d.sx : d.x, quick ? d.sy : d.y - d.lift, true);
      this.cross.setVisible(false); this.leadRing.setVisible(false);
      return;
    }
    var tx = quick ? d.sx : d.x, ty = quick ? d.sy : d.y - d.lift;
    if (d.mode === 'cannon') {
      var c = this.toCell(tx, ty), cc = Math.floor(c.x), rr = Math.floor(c.y), ev = [];
      if (F.placeCannon(this.s, cc, rr, ev)) { ev.forEach(this.onEvent, this); }
      else { SFX.play('no'); buzz([20, 30, 20]); this.flashCell(cc, rr); }
      this.ghostCan.setVisible(false); this.ghostG.clear();
      return;
    }
    if (d.mode === 'piece') {
      var sn = this.snap(tx, ty), ev2 = [];
      if (sn.ok && F.placePiece(this.s, sn.c, sn.r, ev2)) { ev2.forEach(this.onEvent, this); this.endDrag(d, true); }
      else { if (d.lifted || quick) { SFX.play('no'); buzz([20, 30, 20]); } this.endDrag(d, false); }
    }
  };
  // piece goes down (placed) or flies back to the tray (invalid spot)
  W.endDrag = function (d, placed) {
    var sc = this; this.ghostG.clear();
    if (placed) { this.floatBlocks.forEach(function (b) { b.setVisible(false); }); this.trayK = 0; this.tweens.addCounter({ from: 0, to: 1, duration: 220, onUpdate: function (t) { sc.trayK = t.getValue(); } }); return; }
    var tx = this.trayX, ty = this.botY + this.trayY, n = 0;
    this.floatBlocks.forEach(function (b) { if (!b.visible) return; n++; sc.tweens.add({ targets: b, x: tx, y: ty, alpha: 0, scale: b.scale * 0.5, duration: 200, ease: 'Quad.easeIn', onComplete: function () { b.setVisible(false); } }); });
    this.time.delayedCall(n ? 180 : 0, function () { sc.trayK = 1; });
  };
  W.flashCell = function (c, r) { var q = this.img(this.L.top, 'px').setPosition(this.X(c + 0.5), this.Y(r + 0.5)).setDisplaySize(this.ux, this.uy).setTint(0xff2a10).setAlpha(0.6); this.fadeOut(q, { alpha: 0, duration: 350 }); };
  // where the current piece would land for a target point (centred on it, kept on the board)
  W.snap = function (x, y) {
    var s = this.s, pc = s.piece || [[0, 0]], w = 0, h = 0; pc.forEach(function (p) { w = Math.max(w, p[0] + 1); h = Math.max(h, p[1] + 1); });
    var c = this.toCell(x, y), c0 = clamp(Math.round(c.x - w / 2), 0, F.COLS - w), r0 = clamp(Math.round(c.y - h / 2), F.WATER, F.ROWS - h);
    var far = c.y < F.WATER - 1.2 || c.y > F.ROWS + 1 || c.x < -1 || c.x > F.COLS + 1; // well off the land: no snapping, it goes back
    return { c: c0, r: r0, w: w, h: h, ok: !far && F.canPlace(s, pc, c0, r0) };
  };
  W.pass = function () {
    var s = this.s; if (this.mode !== 'play' || s.phase !== 'repair' || !s.piece) return;
    F.passPiece(s); SFX.play('rot'); buzz(6);
  };
  W.rotate = function () {
    var s = this.s; if (this.mode !== 'play' || s.phase !== 'repair' || !s.piece) return;
    F.rotatePiece(s); SFX.play('rot'); buzz(6);
    var sc = this; this.trayAng = -PI / 2; this.tweens.killTweensOf(this.trayRot || (this.trayRot = { a: 0 })); this.trayRot.a = -PI / 2;
    this.tweens.add({ targets: this.trayRot, a: 0, duration: 160, ease: 'Back.easeOut' });
    if (this.rotBtn.lab) { this.rotBtn.lab.setAngle(0); this.tweens.add({ targets: this.rotBtn.lab, angle: 90, duration: 160, ease: 'Back.easeOut', onComplete: function () { sc.rotBtn.lab.setAngle(0); } }); }
  };
  // battle: aim at a point, or lead a boat/raft/raider near it
  W.targetNear = function (x, y) {
    var s = this.s, c = this.toCell(x, y), best = null, bd = 1.5;
    s.ships.forEach(function (q) { if (q.sink > 0 || q.queued) return; var d = Math.hypot((q.x - c.x) * 0.6, q.y - 0.6 - c.y); if (d < bd) { bd = d; best = q; } }); // the hull stands above its waterline point
    s.rafts.forEach(function (q) { if (q.sink > 0 || q.delay > 0) return; var d = Math.hypot(q.x - c.x, q.y - c.y); if (d < bd) { bd = d; best = q; } });
    s.raiders.forEach(function (q) { var d = Math.hypot(q.x - c.x, q.y - c.y); if (d < bd) { bd = d; best = q; } });
    return best;
  };
  W.aimPoint = function (x, y) {
    var t = this.targetNear(x, y), c = this.toCell(x, y);
    if (t) { var L = F.lead(this.s, t); if (L) return { x: L.x, y: L.y, t: t }; return { x: t.x, y: t.y, t: t }; }
    return { x: c.x, y: c.y, t: null };
  };
  W.fireAt = function (x, y, tap) {
    var a = this.aimPoint(x, y), ev = [];
    if (F.fire(this.s, a.x, a.y, ev)) {
      ev.forEach(this.onEvent, this);
      var m = this.img(this.L.top, 'ringthin').setPosition(this.X(a.x), this.Y(a.y)).setTint(a.t ? 0xffd24a : 0xffffff).setDisplaySize(this.ux * 1.6, this.ux * 1.0).setAlpha(0.9);
      this.fadeOut(m, { displayWidth: this.ux * 0.6, displayHeight: this.ux * 0.36, alpha: 0, duration: 300 });
      return true;
    }
    if (tap) { SFX.play('no'); this.noAmmoT = 0.6; }
    return false;
  };
  W.inputTick = function (dt) {
    var d = this.drag, s = this.s, g = this.ghostG, sc = this;
    if (this.noAmmoT > 0) this.noAmmoT -= dt;
    if (!d) { if (s.phase !== 'repair') this.floatBlocks.forEach(function (b) { b.setVisible(false); }); this.gridTo(s.phase === 'cannons' || s.phase === 'repair' ? 1 : 0, dt); return; }
    this.gridTo(1, dt);
    // hold = lift above the thumb (eased, so it never jumps)
    if (!d.lifted && this.gt - d.t0 > TAPMS / 1000) d.lifted = true;
    var want = d.lifted ? (d.touch ? LIFT : 34) : 0; d.lift = lerp(d.lift, want, Math.min(1, dt * 16));
    var tx = d.x, ty = d.y - d.lift;
    g.clear();
    if (d.mode === 'aim') {
      if (s.phase !== 'battle') { this.drag = null; this.cross.setVisible(false); this.leadRing.setVisible(false); return; }
      var a = this.aimPoint(tx, ty);
      this.cross.setVisible(true).setPosition(tx, ty).setAngle(this.gt * 40).setScale(this.cross.scale);
      if (a.t) { this.leadRing.setVisible(true).setPosition(this.X(a.x), this.Y(a.y)).setAlpha(0.7 + 0.3 * Math.sin(this.gt * 12)); g.lineStyle(2, 0xffd24a, 0.7); var tx0 = this.X(a.t.x), ty0 = this.Y(a.t.y); for (var i = 0; i < 6; i++) { var k0 = i / 6, k1 = (i + 0.5) / 6; g.lineBetween(lerp(tx0, this.X(a.x), k0), lerp(ty0, this.Y(a.y), k0), lerp(tx0, this.X(a.x), k1), lerp(ty0, this.Y(a.y), k1)); } }
      else this.leadRing.setVisible(false);
      // held: every loaded cannon fires at the crosshair in turn
      if (d.lifted && this.gt - d.lastShot > 0.28) { if (this.fireAt(tx, ty, false)) { d.lastShot = this.gt; d.shots++; } }
      return;
    }
    if (d.mode === 'cannon') {
      var c = this.toCell(tx, ty), cc = Math.floor(c.x), rr = Math.floor(c.y), ok = F.canCannon(s, cc, rr) && s.cannonsLeft > 0, j = window.ANIM.cannon.b, an = j.anchor[0];
      if (cc >= 0 && cc < F.COLS && rr >= 0 && rr < F.ROWS) { g.fillStyle(ok ? 0x5aff7a : 0xff3a20, 0.35); g.fillRect(this.X(cc), this.Y(rr), this.ux, this.uy); g.lineStyle(2, ok ? 0x9aff9a : 0xff6a4a, 0.9); g.strokeRect(this.X(cc), this.Y(rr), this.ux, this.uy); }
      this.ghostCan.setVisible(d.lifted).setOrigin(an[0] / 192, an[1] / 192).setScale(this.uy * 1.6 / j.height).setPosition(this.X(cc + 0.5), this.Y(rr + 1) - this.uy * 0.12).setTint(ok ? 0xffffff : 0xff8070).setAlpha(0.75);
      return;
    }
    if (d.mode === 'piece') {
      var sn = this.snap(tx, ty), pc = s.piece || [];
      if (!d.lifted) { this.floatBlocks.forEach(function (b) { b.setVisible(false); }); return; }
      // ghost on the ground (green/red), and the piece hovering over it, magnetised to the snapped cells
      g.fillStyle(sn.ok ? 0x5aff7a : 0xff3a20, 0.32); g.lineStyle(2, sn.ok ? 0xa0ffa0 : 0xff6a4a, 0.95);
      pc.forEach(function (p) { var x = sc.X(sn.c + p[0]), y = sc.Y(sn.r + p[1]); g.fillRect(x, y, sc.ux, sc.uy); g.strokeRect(x + 1, y + 1, sc.ux - 2, sc.uy - 2); });
      var hx = this.X(sn.c + sn.w / 2), hy = this.Y(sn.r + sn.h / 2);
      d.fx = lerp(d.fx === undefined ? tx : d.fx, hx, Math.min(1, dt * 22)); d.fy = lerp(d.fy === undefined ? ty : d.fy, hy, Math.min(1, dt * 22));
      var hover = this.uy * 0.55 + Math.sin(this.gt * 6) * 2; // floats above its ghost so the green/red cells stay visible
      this.floatBlocks.forEach(function (b, i) {
        var p = pc[i]; if (!p) { b.setVisible(false); return; }
        var x = d.fx + (p[0] + 0.5 - sn.w / 2) * sc.ux, y = d.fy + (p[1] + 1 - sn.h / 2) * sc.uy - hover;
        b.setVisible(true).setTexture(sc.pieceTex(pc, p)).setPosition(x, y).setAlpha(0.95).setTint(sn.ok ? 0xffffff : 0xff9080).setDepth(y);
        b.setDisplaySize(sc.ux + 0.6, sc.uy * sc.wallK);
      });
    }
  };
  W.gridTo = function (k, dt) { this.gridG.setAlpha(lerp(this.gridG.alpha, k * 0.35, Math.min(1, dt * 5))); };
  W.pickTap = function (p) {
    var s = this.s, sc = this, best = -1, bd = 1e9;
    s.forts.forEach(function (f, i) { var d = Math.hypot(p.x - sc.X(f.c + 1), (p.y - sc.Y(f.r + 1)) * 0.9); if (d < bd) { bd = d; best = i; } });
    if (best < 0 || bd > this.ux * 3.2) return;
    var ev = []; if (F.pickHome(s, best, ev)) { ev.forEach(this.onEvent, this); buzz(20); }
  };

  // ======================================================================= screens
  W.overlay = function (name) {
    var c = this.add.container(0, 0); this.L.over.add(c); c.name = name; return c;
  };
  W.dim = function (c, a) { var r = this.add.rectangle(0, 0, this.VW, this.VH, 0x0a0502, a === undefined ? 0.62 : a).setOrigin(0); c.add(r); return r; };
  W.closeOv = function () { if (this.ovC) { this.btns = this.btns.filter(function (b) { return b.group === null; }); this.ovC.destroy(); this.ovC = null; } this.ov = null; };
  W.showTitle = function () {
    var sc = this, VW = this.VW, VH = this.VH;
    this.closeOv(); this.mode = 'title'; this.ov = 'title'; this.autoOn = true; this.cam.setZoom(this.Q);
    var c = this.ovC = this.overlay('title');
    var g = this.add.graphics(); c.add(g);
    g.fillGradientStyle(0x140a04, 0x140a04, 0x140a04, 0x140a04, 0.15, 0.15, 0.85, 0.85); g.fillRect(0, VH * 0.42, VW, VH * 0.58);
    g.fillGradientStyle(0x140a04, 0x140a04, 0x140a04, 0x140a04, 0.75, 0.75, 0, 0); g.fillRect(0, 0, VW, VH * 0.3);
    var t1 = this.txt(VW / 2, VH * 0.12, 'HOLD', Math.min(64, VW * 0.17), { font: WEST, color: '#ffd24a', st: 9 });
    var t2 = this.txt(VW / 2, VH * 0.12 + Math.min(58, VW * 0.15), 'THE FORT', Math.min(52, VW * 0.135), { font: WEST, color: '#fff0c8', st: 8 });
    var t3 = this.txt(VW / 2, VH * 0.12 + Math.min(100, VW * 0.26), 'DEFEND THE RIO GRANDE', 13, { color: '#f0d8a8', st: 3 });
    c.add([t1, t2, t3]);
    [t1, t2].forEach(function (t, i) { t.setScale(0.4).setAlpha(0); sc.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 500, delay: 150 + i * 160, ease: 'Back.easeOut' }); });
    this.tweens.add({ targets: t1, y: t1.y - 4, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: 700 });
    var best = +store.get('fort-best', 0);
    var pb = this.button(c, VW / 2, VH * 0.72, Math.min(260, VW - 70), 70, 'PLAY', 0xd88a1c, function () { sc.startPlay(false); }, { size: 34, group: 'title', name: 'play' });
    this.tweens.add({ targets: pb, scale: 1.04, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.button(c, VW / 2, VH * 0.72 + 70, 200, 46, 'HOW TO PLAY', 0x6a4220, function () { sc.showHow(function () { sc.showTitle(); }); }, { size: 16, group: 'title', name: 'how' });
    if (best > 0) c.add(this.txt(VW / 2, VH * 0.72 + 118, 'BEST  ' + best, 16, { font: WEST, color: '#ffe08a', st: 4 }));
    c.add(this.txt(VW / 2, VH - 16, 'Tap PLAY · sound on', 10, { color: '#bfa888', st: 2 }));
  };
  W.titleTap = function () {};
  W.restartAttract = function () { this.newGame(((Date.now() / 7) % 100000 | 0) + 1); this.autoT = 0; };
  W.startPlay = function (skipHow) {
    var sc = this;
    if (!skipHow && !store.get('fort-how', '')) { store.set('fort-how', '1'); this.showHow(function () { sc.startPlay(true); }); return; }
    this.closeOv(); this.autoOn = !!this.QS.has('auto'); this.paused = false;
    this.seed = +(this.QS.get('seed') || 0) || ((Date.now() % 100000) + 1);
    this.newGame(this.seed); this.mode = 'play'; this.shownScore = 0; this.banners = [];
    /* no centre banner here: the HUD already says PICK YOUR FORT and the hint says how */
  };
  W.pause = function () {
    if (this.mode !== 'play' || this.ov) return;
    var sc = this, VW = this.VW, VH = this.VH; this.paused = true; this.drag = null; this.cross.setVisible(false);
    var c = this.ovC = this.overlay('pause'); this.ov = 'pause'; this.dim(c);
    var g = this.add.graphics(); c.add(g); this.panel(g, VW / 2 - 140, VH / 2 - 150, 280, 300, 16);
    c.add(this.txt(VW / 2, VH / 2 - 112, 'PAUSED', 30, { font: WEST, color: '#ffe6b0', st: 6 }));
    this.button(c, VW / 2, VH / 2 - 40, 220, 56, 'RESUME', 0x3a8a3a, function () { sc.closeOv(); sc.paused = false; }, { group: 'pause', name: 'resume' });
    var snd = this.button(c, VW / 2, VH / 2 + 28, 220, 50, SFX.muted ? 'SOUND: OFF' : 'SOUND: ON', 0x6a4220, function () { SFX.mute(!SFX.muted); snd.lab.setText(SFX.muted ? 'SOUND: OFF' : 'SOUND: ON'); }, { size: 17, group: 'pause' });
    this.button(c, VW / 2, VH / 2 + 92, 220, 50, 'QUIT TO TITLE', 0x8a3020, function () { sc.closeOv(); sc.paused = false; sc.newGame(1); sc.showTitle(); }, { size: 17, group: 'pause', name: 'quit' });
  };
  // score breakdown: totals, then one wrapped card per round, Back returns
  W.showSheet = function (back) {
    if (this.ov && this.ov !== 'result') return;
    var sc = this, VW = this.VW, VH = this.VH, s = this.s, st = s.stats, prev = this.ov, prevC = this.ovC;
    if (prevC) prevC.setVisible(false);
    var wasPaused = this.paused; this.paused = true; this.drag = null; this.cross.setVisible(false);
    var c = this.add.container(0, 0); this.L.over.add(c); this.ov = 'sheet';
    this.dim(c, 0.72);
    var pw = Math.min(360, VW - 20), px = (VW - pw) / 2, py = Math.max(30, VH * 0.06), ph = VH - py * 2;
    var g = this.add.graphics(); c.add(g); this.panel(g, px, py, pw, ph, 16);
    c.add(this.txt(VW / 2, py + 30, 'SCORE  ' + s.score, 26, { font: WEST, color: '#ffd24a', st: 5 }));
    var rows = [['Boats sunk', st.boats, st.boatPts], ['Rafts & raiders', st.rafts + st.raiders, st.raidPts], ['Squares held', st.area, st.areaPts], ['Forts held', st.forts, st.fortPts]];
    var y = py + 66;
    rows.forEach(function (r) {
      g.fillStyle(0x000000, 0.28); g.fillRoundedRect(px + 14, y, pw - 28, 38, 8);
      c.add(sc.txt(px + 26, y + 19, r[0], 15, { ox: 0, color: '#f3dfb8', st: 3 }));
      c.add(sc.txt(px + pw * 0.62, y + 19, '×' + r[1], 14, { ox: 1, color: '#d8c0a0', st: 3 }));
      c.add(sc.txt(px + pw - 26, y + 19, String(r[2]), 17, { ox: 1, color: '#ffe08a', st: 3 }));
      y += 44;
    });
    c.add(this.txt(VW / 2, y + 14, 'BY ROUND', 14, { font: WEST, color: '#ffe6b0', st: 3 })); y += 32;
    var list = s.rounds.slice(); if (!s.over && s.phase !== 'pick') list.push({ round: s.round, boats: s.rs.boats, rafts: s.rs.rafts, raiders: s.rs.raiders, area: 0, forts: 0, pts: s.rs.pts, now: true });
    var maxY = py + ph - 76, shown = 0;
    for (var i = list.length - 1; i >= 0 && y + 46 < maxY; i--) {
      var r = list[i]; shown++;
      g.fillStyle(r.now ? 0x2a4a2a : 0x000000, 0.3); g.fillRoundedRect(px + 14, y, pw - 28, 44, 8);
      c.add(this.txt(px + 26, y + 13, 'Round ' + r.round + (r.now ? ' (now)' : ''), 14, { ox: 0, color: '#fff0c8', st: 3 }));
      c.add(this.txt(px + pw - 26, y + 13, '+' + r.pts, 15, { ox: 1, color: '#ffe08a', st: 3 }));
      var bits = [r.boats + ' boat' + (r.boats === 1 ? '' : 's')]; if (r.rafts || r.raiders) bits.push((r.rafts + r.raiders) + ' raid'); if (!r.now) bits.push(r.area + ' sq', r.forts + ' fort' + (r.forts === 1 ? '' : 's'));
      c.add(this.txt(px + 26, y + 31, bits.join(' · '), 11, { ox: 0, color: '#c8b090', st: 2 }));
      y += 50;
    }
    if (!list.length) c.add(this.txt(VW / 2, y + 10, 'Nothing scored yet', 12, { color: '#c8b090', st: 2 }));
    var me = this;
    this.button(c, VW / 2, py + ph - 38, 180, 50, '◂ BACK', 0x6a4220, function () {
      me.btns = me.btns.filter(function (b) { return b.group !== 'sheet'; }); c.destroy();
      if (prevC) { prevC.setVisible(true); me.ov = prev; } else { me.ov = null; me.paused = wasPaused; }
    }, { size: 18, group: 'sheet', name: 'back' });
    c.setAlpha(0); this.tweens.add({ targets: c, alpha: 1, duration: 160 });
  };
  W.gameOver = function () {
    var sc = this; this.mode = 'overwait'; this.drag = null; this.cross.setVisible(false); this.ghostG.clear();
    this.slowT = 1.6; this.say('over', 0); SFX.play('collapse'); SFX.play('fanfare', false); buzz([80, 60, 160]);
    this.time.delayedCall(700, function () { sc.mode = 'play'; sc.banner('THE FORT HAS FALLEN', '#ff6a4a', true); sc.mode = 'overwait'; });
    this.time.delayedCall(2600, function () { sc.showResult(); });
  };
  W.showResult = function () {
    var sc = this, VW = this.VW, VH = this.VH, s = this.s;
    var best = +store.get('fort-best', 0), isBest = s.score > best; if (isBest) store.set('fort-best', s.score);
    this.closeOv(); this.mode = 'result';
    var c = this.ovC = this.overlay('result'); this.ov = 'result'; this.dim(c, 0.55);
    var pw = Math.min(330, VW - 30), ph = 420, px = (VW - pw) / 2, py = (VH - ph) / 2;
    var g = this.add.graphics(); c.add(g); this.panel(g, px, py, pw, ph, 18);
    c.add(this.txt(VW / 2, py + 38, 'GAME OVER', 30, { font: WEST, color: '#ff8a5a', st: 6 }));
    var sc1 = this.txt(VW / 2, py + 98, '0', 54, { font: WEST, color: '#ffd24a', st: 8 }); c.add(sc1);
    this.tweens.addCounter({ from: 0, to: s.score, duration: 900, ease: 'Cubic.easeOut', onUpdate: function (t) { sc1.setText(String(Math.round(t.getValue()))); } });
    if (isBest) { var nb = this.txt(VW / 2, py + 140, '★ NEW BEST ★', 16, { font: WEST, color: '#9fe0ff', st: 4 }); c.add(nb); this.tweens.add({ targets: nb, scale: 1.12, yoyo: true, repeat: -1, duration: 500 }); SFX.play('fanfare', true); }
    else c.add(this.txt(VW / 2, py + 140, 'BEST  ' + best, 15, { font: WEST, color: '#ffe6b0', st: 3 }));
    var survived = Math.max(0, s.round - 1);
    c.add(this.txt(VW / 2, py + 178, 'Rounds survived: ' + survived + '   ·   Boats sunk: ' + s.stats.boats, 13, { color: '#f3dfb8', st: 3 }));
    this.button(c, VW / 2, py + 236, 240, 60, 'PLAY AGAIN', 0xd88a1c, function () { sc.startPlay(true); }, { size: 24, group: 'result', name: 'again' });
    this.button(c, VW / 2, py + 304, 240, 48, 'SCORE DETAILS', 0x6a4220, function () { sc.showSheet(); }, { size: 16, group: 'result', name: 'details' });
    this.button(c, VW / 2, py + 362, 240, 44, 'TITLE', 0x4a3420, function () { sc.newGame(1); sc.showTitle(); }, { size: 15, group: 'result', name: 'title' });
    c.setScale(0.9).setAlpha(0); this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 260, ease: 'Back.easeOut' });
  };

  // ======================================================================= how to play: three phases, tiny live demos, ~20 s
  W.showHow = function (done) {
    var sc = this, VW = this.VW, VH = this.VH;
    store.set('fort-how', '1');
    this.closeOv(); this.ov = 'how'; var prevMode = this.mode; if (this.mode !== 'title') this.mode = 'how';
    var c = this.ovC = this.overlay('how'); this.dim(c, 0.8);
    var pw = Math.min(360, VW - 20), px = (VW - pw) / 2, py = Math.max(24, VH * 0.08), ph = Math.min(560, VH - py * 2 - 60);
    var g = this.add.graphics(); c.add(g); this.panel(g, px, py, pw, ph, 18);
    var title = this.txt(VW / 2, py + 34, '', 26, { font: WEST, color: '#ffd24a', st: 5 }); c.add(title);
    var body = this.txt(VW / 2, py + ph - 70, '', 15, { color: '#f3dfb8', st: 3, wrap: pw - 40, ls: 4 }); c.add(body);
    var stage = this.add.container(VW / 2, py + 64 + (ph - 160) / 2); c.add(stage);
    var dots = [0, 1, 2].map(function (i) { var d = sc.add.circle(VW / 2 + (i - 1) * 22, py + ph - 22, 6, 0xffffff, 0.3); c.add(d); return d; });
    var timers = [], cell = Math.min(40, (pw - 50) / 8), panelLen = 6600, idx = -1, closed = false;
    function finish() { if (closed) return; closed = true; timers.forEach(function (t) { t.remove(); }); sc.closeOv(); sc.mode = prevMode === 'how' ? 'title' : prevMode; done && done(); }
    this.button(c, px + pw - 50, py + ph + 34, 92, 44, 'SKIP ▸', 0x6a4220, finish, { size: 16, group: 'how', name: 'skip' });
    var demo = [
      ['BUILD WALLS', 'Drag each piece onto the board. Close the ring around your fort — closed ground is yours.', function (st) { sc.demoBuild(st, cell, timers); }],
      ['PLACE CANNONS', 'Tap inside your walls to place cannons. More forts held = more cannons.', function (st) { sc.demoCannons(st, cell, timers); }],
      ['FIRE!', 'Tap a boat to fire — the nearest loaded cannon leads it. Hold and drag to aim. Keep a fort walled in or it falls!', function (st) { sc.demoFire(st, cell, timers); }]
    ];
    function next() {
      if (closed) return; idx++; if (idx >= demo.length) { finish(); return; }
      stage.removeAll(true); dots.forEach(function (d, i) { d.setFillStyle(0xffffff, i === idx ? 1 : 0.3); });
      title.setText(demo[idx][0]).setScale(0.6); sc.tweens.add({ targets: title, scale: 1, duration: 260, ease: 'Back.easeOut' });
      body.setText(demo[idx][1]);
      demo[idx][2](stage);
      timers.push(sc.time.delayedCall(panelLen, next));
    }
    next();
  };
  function blk(sc, st, x, y, cell, key) { var b = sc.add.image(x, y, key || sc.wallKey).setOrigin(0.5, 1).setDisplaySize(cell + 0.5, cell * sc.wallK); st.add(b); return b; }
  function finger(sc, st, cell) { var f = sc.add.container(0, 0), c1 = sc.add.circle(0, 0, cell * 0.55, 0xffffff, 0.35), c2 = sc.add.circle(0, 0, cell * 0.28, 0xffffff, 0.9); f.add([c1, c2]); st.add(f); return f; }
  function minigrid(sc, st, cols, rows, cell) { var g = sc.add.graphics(); st.add(g); g.fillStyle(0x8a6238, 1); g.fillRoundedRect(-cols * cell / 2 - 6, -rows * cell / 2 - 6, cols * cell + 12, rows * cell + 12, 8); g.lineStyle(1, 0xfff2d0, 0.18); for (var c = 0; c <= cols; c++) g.lineBetween(-cols * cell / 2 + c * cell, -rows * cell / 2, -cols * cell / 2 + c * cell, rows * cell / 2); for (var r = 0; r <= rows; r++) g.lineBetween(-cols * cell / 2, -rows * cell / 2 + r * cell, cols * cell / 2, -rows * cell / 2 + r * cell); return g; }
  W.demoBuild = function (st, cell, timers) {
    var sc = this, cols = 7, rows = 6, ox = -cols * cell / 2, oy = -rows * cell / 2;
    minigrid(this, st, cols, rows, cell);
    var P = function (c, r) { return [ox + (c + 0.5) * cell, oy + (r + 1) * cell]; };
    var fort = this.add.image(P(3, 2)[0], P(3, 2)[1] + cell * 0.1, 'a_fort1'); fort.setScale(cell * 1.9 / fort.frame.width).setOrigin(0.5, sc.textures.get('a_fort1').getSourceImage().height > 0 && window.ART.fort1 && window.ART.fort1.painted ? 0.92 : 0.6); st.add(fort);
    var ring = [], gap = [[4, 4], [5, 4]];
    for (var c = 1; c <= 5; c++) for (var r = 0; r <= 4; r++) if ((c === 1 || c === 5 || r === 0 || r === 4) && !gap.some(function (g) { return g[0] === c && g[1] === r; })) ring.push([c, r]);
    ring.sort(function (a, b) { return a[1] - b[1]; }).forEach(function (p) { var q = P(p[0], p[1]); blk(sc, st, q[0], q[1], cell, sc.pieceTex(ring, p)); });
    var hl = this.add.rectangle(ox + 1.5 * cell, oy + 0.5 * cell, cell * 4, cell * 4, 0xffe08a, 0).setOrigin(0); st.add(hl);
    var f = finger(this, st, cell), piece = gap.map(function (p) { var q = P(p[0], p[1]); var b = blk(sc, st, q[0], q[1] + cell * 2.4, cell, sc.pieceTex(gap, p)); b.setAlpha(0); return b; });
    f.setPosition(P(4.5, 6)[0], P(4.5, 6)[1] + cell).setAlpha(0);
    timers.push(this.time.delayedCall(500, function () {
      sc.tweens.add({ targets: f, alpha: 1, duration: 200 });
      piece.forEach(function (b, i) { sc.tweens.add({ targets: b, alpha: 1, duration: 200 }); sc.tweens.add({ targets: b, y: b.y - cell * 2.4 - 12, duration: 1100, delay: 300, ease: 'Sine.easeInOut' }); });
      sc.tweens.add({ targets: f, y: f.y - cell * 2.4, duration: 1100, delay: 300, ease: 'Sine.easeInOut' });
    }));
    timers.push(this.time.delayedCall(2100, function () {
      piece.forEach(function (b) { sc.tweens.add({ targets: b, y: b.y + 12, duration: 120, ease: 'Quad.easeIn' }); });
      sc.tweens.add({ targets: f, alpha: 0, duration: 200 }); SFX.play('place', 2); buzz(12);
    }));
    timers.push(this.time.delayedCall(2400, function () { sc.tweens.add({ targets: hl, fillAlpha: 0.5, duration: 200, onComplete: function () { sc.tweens.add({ targets: hl, fillAlpha: 0.22, duration: 500 }); } }); SFX.play('secured'); var t = sc.txt(0, oy - 4, 'FORT SECURED!', 20, { font: WEST, color: '#ffd24a', st: 5 }); st.add(t); t.setScale(0.3); sc.tweens.add({ targets: t, scale: 1, duration: 300, ease: 'Back.easeOut' }); }));
  };
  W.demoCannons = function (st, cell, timers) {
    var sc = this, cols = 7, rows = 6, ox = -cols * cell / 2, oy = -rows * cell / 2, j = window.ANIM.cannon.b, an = j.anchor[0];
    minigrid(this, st, cols, rows, cell);
    var P = function (c, r) { return [ox + (c + 0.5) * cell, oy + (r + 1) * cell]; }, ring = [];
    var tint = this.add.rectangle(ox + 1 * cell, oy + 1 * cell, cell * 5, cell * 4, 0xffd27a, 0.16).setOrigin(0); st.add(tint);
    for (var c = 0; c <= 6; c++) for (var r = 0; r <= 5; r++) if (c === 0 || c === 6 || r === 0 || r === 5) ring.push([c, r]);
    ring.sort(function (a, b) { return a[1] - b[1]; }).forEach(function (p) { var q = P(p[0], p[1]); blk(sc, st, q[0], q[1], cell, sc.pieceTex(ring, p)); });
    var f = finger(this, st, cell); f.setAlpha(0);
    [[2, 2], [4, 2], [3, 4]].forEach(function (p, i) {
      timers.push(sc.time.delayedCall(600 + i * 1500, function () {
        var q = P(p[0], p[1]); f.setPosition(q[0], q[1] - cell * 0.5).setAlpha(1).setScale(1.3); sc.tweens.add({ targets: f, scale: 0.9, duration: 150, yoyo: true });
        var k = sc.add.sprite(q[0], q[1] - cell * 3, sc.SH.cannon.key, 0).setOrigin(an[0] / 192, an[1] / 192).setScale(cell * 1.5 / j.height).setAlpha(0); st.add(k);
        sc.tweens.add({ targets: k, y: q[1] - cell * 0.1, alpha: 1, duration: 260, delay: 120, ease: 'Quad.easeIn', onComplete: function () { SFX.play('drop'); sc.tweens.add({ targets: k, scaleY: k.scaleY * 0.88, duration: 70, yoyo: true }); } });
        sc.tweens.add({ targets: f, alpha: 0, delay: 500, duration: 200 });
      }));
    });
  };
  W.demoFire = function (st, cell, timers) {
    var sc = this, w = cell * 8, h = cell * 6, j = window.ANIM.cannon.b, an = j.anchor[0];
    var g = this.add.graphics(); st.add(g);
    g.fillStyle(0x2a6a70, 1); g.fillRoundedRect(-w / 2, -h / 2, w, h * 0.42, { tl: 8, tr: 8, bl: 0, br: 0 });
    g.fillStyle(0x8a6238, 1); g.fillRoundedRect(-w / 2, -h / 2 + h * 0.42, w, h * 0.58, { tl: 0, tr: 0, bl: 8, br: 8 });
    var k = this.add.sprite(0, h / 2 - cell * 0.6, this.SH.cannon.key, 0).setOrigin(an[0] / 192, an[1] / 192).setScale(cell * 1.6 / j.height); st.add(k);
    var m = this.SH.boat1, boat;
    if (m) { // side profile, sitting in the water: cropped at its waterline, bow right
      var jj = m.j || {}, wl = m.bb[0][3] - (jj.wl || 0), lenPx = (jj.bow || m.fw) - (jj.stern || 0);
      boat = this.add.sprite(-w / 2 - cell * 2, -h / 2 + h * 0.36, m.key, 0).setOrigin(((jj.bow || m.fw) + (jj.stern || 0)) / 2 / m.fw, wl / m.fh).setScale(cell * 3.2 / lenPx).setCrop(0, 0, m.fw, wl);
    }
    else { boat = this.add.image(-w / 2 - cell, -h / 2 + h * 0.2, 'a_boat1'); boat.setScale(cell * 2.6 / boat.frame.width); }
    st.add(boat);
    var mask = this.add.graphics().setVisible(false); mask.fillRect(st.x - w / 2, st.y - h / 2, w, h); // keep the boat inside the demo frame
    boat.setMask(mask.createGeometryMask());
    this.tweens.add({ targets: boat, x: w / 2 + cell, duration: 6000, ease: 'Linear' });
    var cr = this.add.image(0, 0, 'cross').setDisplaySize(cell * 1.4, cell * 1.4).setAlpha(0); st.add(cr);
    var ball = this.add.image(0, 0, 'ball').setDisplaySize(cell * 0.4, cell * 0.4).setVisible(false); st.add(ball);
    timers.push(this.time.delayedCall(1500, function () {
      var bx = boat.x + cell * 1.6, by = boat.y - cell * 0.4; cr.setPosition(bx, by).setAlpha(1).setScale(cr.scale * 1.3); sc.tweens.add({ targets: cr, scale: cr.scale / 1.3, duration: 200 });
      k.setFrame(6); SFX.play('cannon'); sc.time.delayedCall(120, function () { k.setFrame(0); });
      var mf = sc.add.image(k.x, k.y - cell * 1.4, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setDisplaySize(cell * 1.6, cell * 1.6); st.add(mf); sc.tweens.add({ targets: mf, alpha: 0, duration: 200 });
      ball.setVisible(true).setPosition(k.x, k.y - cell * 1.4);
      sc.tweens.addCounter({ from: 0, to: 1, duration: 800, onUpdate: function (t) { var v = t.getValue(); ball.setPosition(lerp(k.x, bx, v), lerp(k.y - cell * 1.4, by, v) - Math.sin(v * PI) * cell * 2.5); }, onComplete: function () {
        ball.setVisible(false); SFX.play('boom', 1.4);
        var fb = sc.add.image(bx - cell * 0.4, by, 'fireball').setDisplaySize(cell * 0.6, cell * 0.6); st.add(fb); sc.tweens.add({ targets: fb, displayWidth: cell * 2.6, displayHeight: cell * 2.4, alpha: 0, duration: 600 });
        var fl = sc.add.image(bx - cell * 0.4, by, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(cell * 3, cell * 3); st.add(fl); sc.tweens.add({ targets: fl, alpha: 0, duration: 300 });
        sc.tweens.killTweensOf(boat); sc.tweens.add({ targets: boat, alpha: 0, y: boat.y + cell * 0.9, angle: boat.angle + 6, duration: 1600, ease: 'Sine.easeIn' }); // settles and slides under
        var t = sc.txt(bx - cell * 0.4, by - cell, '+100', 20, { font: WEST, color: '#ffd24a', st: 4 }); st.add(t); sc.tweens.add({ targets: t, y: t.y - 24, alpha: 0, delay: 500, duration: 700 });
        cr.setAlpha(0);
      } });
    }));
  };
  // rects for the capture scripts
  W.uiRects = function () {
    var out = {}, sc = this;
    this.btns.forEach(function (b) { if (!b.name || !b.c.active || !sc.visibleBtn(b)) return; var m = b.c.getWorldTransformMatrix(); out[b.name] = { x: m.tx, y: m.ty }; });
    out.tray = { x: this.trayX, y: this.botY + this.trayY };
    return out;
  };
})();

// Hold the Fort — scripted player. Plays the attract loop behind the title and drives the capture scripts (?auto).
// Moves go through the same engine calls as touch (placeCannon / fire with lead / placePiece), with human-ish pauses.
(function () {
  'use strict';
  var F = window.Fort, W = window.FW;
  // the original ring around the home fort: what the bot tries to keep closed
  function ringCells(s) {
    var f = s.forts[s.home], out = [];
    for (var c = f.c - 2; c <= f.c + 3; c++) for (var r = f.r - 2; r <= f.r + 3; r++) if (c === f.c - 2 || c === f.c + 3 || r === f.r - 2 || r === f.r + 3) out.push(F.idx(c, r));
    return out;
  }
  // inside the walls, nearest the river first, spread out
  W.planCannon = function () {
    var s = this.s, best = null, bv = -1e9;
    for (var r = F.WATER; r < F.ROWS; r++) for (var c = 0; c < F.COLS; c++) {
      if (!F.canCannon(s, c, r)) continue;
      var near = 0; s.cannons.forEach(function (k) { if (Math.abs(k.c - c) + Math.abs(k.r - r) < 2) near++; });
      var v = -r * 2 - near * 6 + Math.random();
      if (v > bv) { bv = v; best = [c, r]; }
    }
    return best;
  };
  // best spot for the current piece: covers missing ring cells, never fills your own ground. false = ring is whole
  W.planRepair = function () { return planRepair(this.s); };
  function planRepair(s) {
    if (!s.piece) return null;
    var ring = ringCells(s), missing = ring.filter(function (i) { return !s.walls[i]; });
    var home = s.forts[s.home], homeIn = F.enclosedForts(s)[s.home];
    if (!missing.length && homeIn) return false;
    var bestP = null, bs = -1e9, pc = s.piece, set = {}; missing.forEach(function (i) { set[i] = 1; });
    for (var rot = 0; rot < 4; rot++) {
      for (var r2 = F.WATER; r2 < F.ROWS; r2++) for (var c2 = 0; c2 < F.COLS; c2++) {
        if (!F.canPlace(s, pc, c2, r2)) continue;
        var cover = 0, bad = 0, near = 0, idxs = [];
        pc.forEach(function (p) { var i = F.idx(c2 + p[0], r2 + p[1]); idxs.push(i); if (set[i]) cover++; else if (s.terr[i]) bad++; var d = Math.max(Math.abs(c2 + p[0] - home.c - 0.5), Math.abs(r2 + p[1] - home.r - 0.5)); if (d < 4.5) near++; });
        if (!cover && !near) continue;
        idxs.forEach(function (i) { s.walls[i] = 1; });
        var closes = F.enclosedForts(s)[s.home];
        idxs.forEach(function (i) { s.walls[i] = 0; });
        var v = (closes ? 400 : 0) + cover * 10 - bad * 5 + near * 0.5 - pc.length * 0.3;
        if ((cover || closes) && v > bs) { bs = v; bestP = { rot: rot, c: c2, r: r2, closes: closes }; }
      }
      pc = F.rotate(pc);
    }
    if (bestP) return bestP;
    // nothing useful: drop it far from home, apart from other walls, (outside your ground) so the next piece comes up
    var ringSet = {}; ring.forEach(function (i) { ringSet[i] = 1; }); var spot = null, sv = -1e9, pc2 = s.piece;
    for (var rr = 0; rr < 4; rr++) {
      for (var r3 = F.WATER; r3 < F.ROWS; r3++) for (var c3 = 0; c3 < F.COLS; c3++) {
        if (!F.canPlace(s, pc2, c3, r3)) continue;
        var ok = true, adj = 0, d = 0;
        pc2.forEach(function (p) {
          var cc = c3 + p[0], r = r3 + p[1], i = F.idx(cc, r); if (s.terr[i]) ok = false;
          [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (o) { var nc = cc + o[0], nr = r + o[1]; if (nc >= 0 && nc < F.COLS && nr >= 0 && nr < F.ROWS && s.walls[F.idx(nc, nr)]) adj++; });
          d += Math.max(Math.abs(cc - home.c - 0.5), Math.abs(r - home.r - 0.5));
        });
        if (!ok) continue;
        var v2 = d * 1.0 / pc2.length - adj * 0.4 - (r3 < F.WATER + 2 ? 6 : 0); // far away and thin, not a solid blob
        if (v2 > sv) { sv = v2; spot = { rot: rr, c: c3, r: r3, dump: true }; }
      }
      pc2 = F.rotate(pc2);
    }
    return spot;
  }
  W.planRepairFn = planRepair;
  W.autoplay = function (dt) {
    var s = this.s, sc = this, ev = [];
    this.autoT = (this.autoT || 0) - dt;
    if (this.autoT > 0) return;
    if (s.phase === 'pick') {
      this.autoT = 0.8;
      var pick = this.autoPick !== undefined ? this.autoPick : 2;
      if (F.pickHome(s, pick, ev)) ev.forEach(this.onEvent, this);
      return;
    }
    if (s.phase === 'cannons') {
      this.autoT = 0.55;
      if (s.cannonsLeft <= 0) return;
      var best = this.planCannon();
      if (best && F.placeCannon(s, best[0], best[1], ev)) ev.forEach(this.onEvent, this);
      return;
    }
    if (s.phase === 'battle') {
      this.autoT = 0.35 + Math.random() * 0.3;
      // raiders first (they eat walls), then rafts, then boats in view
      var tg = s.raiders[0] || s.rafts.filter(function (q) { return q.delay <= 0 && q.sink <= 0; })[0];
      if (!tg) { var vis = s.ships.filter(function (q) { return q.sink <= 0 && q.x > 0.8 && q.x < F.COLS - 0.8; }); tg = vis[Math.floor(Math.random() * vis.length)]; }
      if (!tg) return;
      var L = F.lead(s, tg); if (!L) return;
      var miss = this.mode === 'title' ? 0.35 : 0.15;
      if (F.fire(s, L.x + (Math.random() - 0.5) * miss * 2, L.y + (Math.random() - 0.5) * miss, ev)) ev.forEach(this.onEvent, this);
      return;
    }
    if (s.phase === 'repair') {
      this.autoT = 0.9 + Math.random() * 0.5;
      if (!s.piece) return;
      var bestP = this.planRepair(), ringSet = {}; ringCells(s).forEach(function (i) { ringSet[i] = 1; });
      if (bestP === false) { this.autoT = 2; return; }
      if (bestP) {
        for (var k = 0; k < bestP.rot; k++) F.rotatePiece(s);
        if (F.placePiece(s, bestP.c, bestP.r, ev)) ev.forEach(this.onEvent, this);
      }
    }
  };
})();

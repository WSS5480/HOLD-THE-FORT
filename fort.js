// Hold the Fort (working title) — rules engine. Pure: no DOM, no clock.
// Build walls from puzzle pieces to close in your fort, place cannons inside, fight off the riverboats, repair, repeat.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Fort = factory();
})(this, function () {
  'use strict';
  var COLS = 14, ROWS = 20, WATER = 4; // rows 0..3 are river
  var FORTS = [{ c: 2, r: 8 }, { c: 10, r: 7 }, { c: 6, r: 15 }];
  var T = { cannons: 12, battle: 18, repair: 24 };
  // pieces as lists of [dc, dr]
  var PIECES = [
    [[0, 0]], [[0, 0], [1, 0]], [[0, 0], [1, 0], [2, 0]], [[0, 0], [1, 0], [0, 1]],
    [[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [1, 0], [2, 0], [0, 1]], [[0, 0], [1, 0], [2, 0], [2, 1]],
    [[0, 0], [1, 0], [2, 0], [1, 1]], [[0, 0], [1, 0], [1, 1], [2, 1]], [[1, 0], [2, 0], [0, 1], [1, 1]],
    [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]], [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]]
  ];
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function idx(c, r) { return r * COLS + c; }
  function inLand(c, r) { return c >= 0 && c < COLS && r >= WATER && r < ROWS; }

  function newGame(seed) {
    var s = { R: rng(seed || 1), phase: 'pick', round: 1, t: 0, left: 0, walls: new Uint8Array(COLS * ROWS), terr: new Uint8Array(COLS * ROWS),
      fortAt: new Int8Array(COLS * ROWS).fill(-1), forts: FORTS.map(function (f) { return { c: f.c, r: f.r, alive: false }; }),
      cannons: [], cannonsLeft: 0, ships: [], shots: [], nid: 1, piece: null, next: null, score: 0, sunk: 0, over: false, home: -1 };
    s.forts.forEach(function (f, i) { for (var dc = 0; dc < 2; dc++) for (var dr = 0; dr < 2; dr++) s.fortAt[idx(f.c + dc, f.r + dr)] = i; });
    return s;
  }

  // outside = everything reachable from the river or the map edge without crossing a wall (diagonals leak)
  function territory(s) {
    var seen = new Uint8Array(COLS * ROWS), st = [], c, r;
    function push(c, r) { var i = idx(c, r); if (!seen[i] && !s.walls[i]) { seen[i] = 1; st.push(i); } }
    for (c = 0; c < COLS; c++) { for (r = 0; r < WATER; r++) push(c, r); push(c, ROWS - 1); }
    for (r = WATER; r < ROWS; r++) { push(0, r); push(COLS - 1, r); }
    while (st.length) {
      var i = st.pop(), ci = i % COLS, ri = (i - ci) / COLS;
      for (var dc = -1; dc <= 1; dc++) for (var dr = -1; dr <= 1; dr++) {
        if (!dc && !dr) continue;
        var nc = ci + dc, nr = ri + dr;
        if (nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS) push(nc, nr);
      }
    }
    var n = 0;
    for (i = 0; i < COLS * ROWS; i++) { s.terr[i] = (!seen[i] && !s.walls[i]) ? 1 : 0; n += s.terr[i]; }
    s.forts.forEach(function (f) { f.alive = !!(s.terr[idx(f.c, f.r)] && s.terr[idx(f.c + 1, f.r)] && s.terr[idx(f.c, f.r + 1)] && s.terr[idx(f.c + 1, f.r + 1)]); });
    s.cannons.forEach(function (k) { k.live = !!s.terr[idx(k.c, k.r)]; });
    s.area = n;
    return n;
  }
  function fortsAlive(s) { return s.forts.filter(function (f) { return f.alive; }).length; }

  function pickHome(s, i) {
    if (s.phase !== 'pick' || !s.forts[i]) return false;
    var f = s.forts[i]; s.home = i;
    for (var c = f.c - 2; c <= f.c + 3; c++) for (var r = f.r - 2; r <= f.r + 3; r++) {
      if (c === f.c - 2 || c === f.c + 3 || r === f.r - 2 || r === f.r + 3) s.walls[idx(c, r)] = 1;
    }
    territory(s);
    startCannons(s);
    return true;
  }
  function startCannons(s) { s.phase = 'cannons'; s.left = T.cannons; s.cannonsLeft = s.round === 1 ? 3 : 1 + fortsAlive(s); }
  function canCannon(s, c, r) {
    if (!inLand(c, r)) return false;
    var i = idx(c, r);
    if (!s.terr[i] || s.fortAt[i] >= 0) return false;
    for (var k = 0; k < s.cannons.length; k++) if (s.cannons[k].c === c && s.cannons[k].r === r) return false;
    return true;
  }
  function placeCannon(s, c, r) {
    if (s.phase !== 'cannons' || s.cannonsLeft <= 0 || !canCannon(s, c, r)) return false;
    s.cannons.push({ id: s.nid++, c: c, r: r, cd: 0, live: true, ang: -Math.PI / 2 });
    s.cannonsLeft--;
    if (s.cannonsLeft === 0) s.left = Math.min(s.left, 1.2);
    return true;
  }
  function freeSpots(s) { var n = 0; for (var r = WATER; r < ROWS; r++) for (var c = 0; c < COLS; c++) if (canCannon(s, c, r)) n++; return n; }

  function startBattle(s) {
    s.phase = 'battle'; s.left = T.battle;
    var want = Math.min(7, 2 + s.round), hp = 2 + Math.floor((s.round - 1) / 3);
    while (s.ships.length < want) {
      var left = s.R() < 0.5;
      s.ships.push({ id: s.nid++, x: left ? -1.5 - s.R() * 3 : COLS + 1.5 + s.R() * 3, y: 0.7 + s.R() * 2.3, vx: (left ? 1 : -1) * (0.55 + s.R() * 0.5 + s.round * 0.03), hp: hp, max: hp, cd: 2 + s.R() * 3, sink: 0 });
    }
  }
  function shipGap(s) { return Math.max(2.0, 4.6 - s.round * 0.3); }

  // player taps a target (cell coordinates, fractional)
  function fire(s, tx, ty, ev) {
    if (s.phase !== 'battle') return false;
    var best = null, bd = 1e9;
    s.cannons.forEach(function (k) { if (!k.live || k.cd > 0) return; var d = Math.hypot(k.c + 0.5 - tx, k.r + 0.5 - ty); if (d < bd) { bd = d; best = k; } });
    if (!best) return false;
    best.cd = 2.2; best.ang = Math.atan2(ty - best.r - 0.5, tx - best.c - 0.5);
    var sh = { id: s.nid++, mine: true, x0: best.c + 0.5, y0: best.r + 0.5, x: tx, y: ty, t: 0, d: 0.45 + bd * 0.075 };
    s.shots.push(sh);
    if (ev) ev.push({ e: 'fire', from: best.id, shot: sh });
    return true;
  }

  function step(s, dt, ev) {
    ev = ev || [];
    if (s.over || s.phase === 'pick') return ev;
    s.t += dt; s.left -= dt;
    var i;
    if (s.phase === 'battle' || s.shots.length) {
      s.cannons.forEach(function (k) { k.cd = Math.max(0, k.cd - dt); });
      for (i = s.ships.length - 1; i >= 0; i--) {
        var sp = s.ships[i];
        if (sp.sink > 0) { sp.sink -= dt; if (sp.sink <= 0) s.ships.splice(i, 1); continue; }
        sp.x += sp.vx * dt;
        if (sp.x > COLS - 1.2 && sp.vx > 0) sp.vx = -sp.vx;
        if (sp.x < 1.2 && sp.vx < 0) sp.vx = -sp.vx;
        if (s.phase !== 'battle') continue;
        sp.cd -= dt;
        if (sp.cd <= 0 && sp.x > 0.5 && sp.x < COLS - 0.5) {
          sp.cd = shipGap(s) * (0.7 + s.R() * 0.6);
          // aim at a wall that guards territory when there is one
          var tgt = [], any = [];
          for (var r = WATER; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
            if (!s.walls[idx(c, r)]) continue;
            any.push([c, r]);
            if ((c > 0 && s.terr[idx(c - 1, r)]) || (c < COLS - 1 && s.terr[idx(c + 1, r)]) || (r > WATER && s.terr[idx(c, r - 1)]) || (r < ROWS - 1 && s.terr[idx(c, r + 1)])) tgt.push([c, r]);
          }
          var list = tgt.length && s.R() < 0.8 ? tgt : any;
          if (list.length) {
            var p = list[Math.floor(s.R() * list.length)];
            var es = { id: s.nid++, mine: false, x0: sp.x, y0: sp.y, x: p[0] + 0.5, y: p[1] + 0.5, t: 0, d: 0.9 + Math.hypot(p[0] - sp.x, p[1] - sp.y) * 0.07 };
            s.shots.push(es); ev.push({ e: 'shipfire', ship: sp.id, shot: es });
          }
        }
      }
      for (i = s.shots.length - 1; i >= 0; i--) {
        var sh = s.shots[i]; sh.t += dt;
        if (sh.t < sh.d) continue;
        s.shots.splice(i, 1);
        if (sh.mine) {
          var hit = false;
          s.ships.forEach(function (q) {
            if (q.sink > 0 || Math.abs(q.x - sh.x) > 1.25 || Math.abs(q.y - sh.y) > 0.75) return;
            hit = true; q.hp--;
            if (q.hp <= 0) { q.sink = 1.2; s.sunk++; s.score += 100; ev.push({ e: 'sunk', x: q.x, y: q.y }); }
          });
          ev.push({ e: hit ? 'hit' : (sh.y < WATER ? 'splash' : 'dirt'), x: sh.x, y: sh.y });
        } else {
          var c2 = Math.floor(sh.x), r2 = Math.floor(sh.y), wi = idx(c2, r2);
          if (s.walls[wi]) { s.walls[wi] = 0; ev.push({ e: 'wall', x: sh.x, y: sh.y }); }
          else ev.push({ e: 'dirt', x: sh.x, y: sh.y });
        }
      }
    }
    if (s.left <= 0) {
      if (s.phase === 'cannons') { startBattle(s); ev.push({ e: 'phase', p: 'battle' }); }
      else if (s.phase === 'battle') {
        if (!s.shots.length) { territory(s); s.phase = 'repair'; s.left = T.repair; s.piece = newPiece(s); s.next = newPiece(s); ev.push({ e: 'phase', p: 'repair' }); }
      } else if (s.phase === 'repair') {
        territory(s);
        if (fortsAlive(s) === 0) { s.over = true; s.phase = 'over'; ev.push({ e: 'over' }); }
        else { s.score += s.area * 5 + fortsAlive(s) * 50; s.round++; startCannons(s); if (!freeSpots(s)) s.cannonsLeft = 0; ev.push({ e: 'phase', p: 'cannons' }); }
      }
    }
    return ev;
  }

  function newPiece(s) {
    var max = s.round < 3 ? 9 : PIECES.length, k = Math.floor(s.R() * max), cells = PIECES[k].map(function (p) { return [p[0], p[1]]; });
    var turns = Math.floor(s.R() * 4);
    for (var i = 0; i < turns; i++) cells = rotate(cells);
    return cells;
  }
  function rotate(cells) {
    var out = cells.map(function (p) { return [-p[1], p[0]]; }), mc = 1e9, mr = 1e9;
    out.forEach(function (p) { mc = Math.min(mc, p[0]); mr = Math.min(mr, p[1]); });
    return out.map(function (p) { return [p[0] - mc, p[1] - mr]; });
  }
  function canPlace(s, cells, c, r) {
    for (var i = 0; i < cells.length; i++) {
      var cc = c + cells[i][0], rr = r + cells[i][1];
      if (!inLand(cc, rr)) return false;
      var k = idx(cc, rr);
      if (s.walls[k] || s.fortAt[k] >= 0) return false;
      for (var j = 0; j < s.cannons.length; j++) if (s.cannons[j].c === cc && s.cannons[j].r === rr) return false;
    }
    return true;
  }
  function placePiece(s, c, r) {
    if (s.phase !== 'repair' || !s.piece || !canPlace(s, s.piece, c, r)) return false;
    s.piece.forEach(function (p) { s.walls[idx(c + p[0], r + p[1])] = 1; });
    territory(s);
    s.piece = s.next; s.next = newPiece(s);
    return true;
  }
  function rotatePiece(s) { if (s.piece) s.piece = rotate(s.piece); }

  return { COLS: COLS, ROWS: ROWS, WATER: WATER, T: T, PIECES: PIECES, newGame: newGame, territory: territory, fortsAlive: fortsAlive, pickHome: pickHome,
    canCannon: canCannon, placeCannon: placeCannon, fire: fire, step: step, canPlace: canPlace, placePiece: placePiece, rotatePiece: rotatePiece, rotate: rotate, idx: idx, startBattle: startBattle };
});

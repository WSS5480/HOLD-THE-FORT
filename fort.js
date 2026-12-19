// Hold the Fort (working title) — rules engine. Pure: no DOM, no clock.
// Build walls from puzzle pieces to close in your fort, place cannons inside, fight off the riverboats, repair, repeat.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Fort = factory();
})(this, function () {
  'use strict';
  var COLS = 14, ROWS = 22, WATER = 6; // rows 0..5 are river on the phone board. COLS/ROWS/WATER are set per page by setBoard
  // Dec 19 2026 (Steve: "River too small"): the phone board is 14x22 with a 6-row river (was 14x20 with 4). Wide boards keep a 4-row river.
  var FORTS14 = [{ c: 3, r: 10 }, { c: 9, r: 9 }, { c: 6, r: 17 }]; // rings stay one column clear of the map edges
  var FORTS = FORTS14, WF = 1; // WF = board width / 14: wider boards send more boats, rafts and fire
  // Board size for this page. 14x20 is the phone board. Wide boards (desktop) get 3-5 fort sites spread across the land,
  // alternating near the river and further back, each ring 6 cells wide and never touching another.
  function setBoard(cols, rows) {
    cols = Math.max(14, Math.min(40, cols | 0 || 14)); rows = Math.max(13, Math.min(24, rows | 0 || 22));
    COLS = cols; ROWS = rows; WF = cols / 14;
    var phone = cols === 14 && rows === 22; WATER = phone ? 6 : 4; RAFT.lane = WATER - 0.12;
    var ln = phone ? [1.6, 3.3, 5.0] : [1.3, 2.4, 3.5]; for (var j = 0; j < 3; j++) LANES[j] = ln[j];
    if (phone) { FORTS = FORTS14; return; }
    if (cols === 14 && rows === 20) { FORTS = FORTS14.map(function (f) { return { c: f.c, r: f.r - 2 }; }); return; } // the old phone board (tests, older layouts)
    var k = Math.max(3, Math.min(5, Math.floor((cols - 6) / 6))), lo = WATER + 3, hi = ROWS - 5, out = [];
    for (var i = 0; i < k; i++) out.push({ c: Math.round(3 + (cols - 8) * i / (k - 1)), r: (i % 2) ? hi : lo });
    if (k === 3) out[1].r = Math.round((lo + hi) / 2);
    FORTS = out;
  }
  var T = { cannons: 12, battle: 18, repair: 24 };
  // landing rafts (from round 3): drift down the river to a telegraphed spot on the bank and land raiders who knock out wall blocks
  var RAFT = { from: 3, vy: 0.42, spd: 0.85, lane: WATER - 0.12, crew: 2, walk: 0.9, dig: 3.0, reach: 0.8, pts: 50, raiderPts: 25 };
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

  function newGame(seed, opt) {
    if (opt && opt.cols) setBoard(opt.cols, opt.rows);
    var s = { cols: COLS, rows: ROWS, R: rng(seed || 1), phase: 'pick', round: 1, t: 0, left: 0, walls: new Uint8Array(COLS * ROWS), terr: new Uint8Array(COLS * ROWS),
      fortAt: new Int8Array(COLS * ROWS).fill(-1), forts: FORTS.map(function (f) { return { c: f.c, r: f.r, alive: false }; }),
      cannons: [], cannonsLeft: 0, ships: [], shots: [], nid: 1, piece: null, next: null, score: 0, sunk: 0, over: false, home: -1,
      rafts: [], raiders: [], breached: FORTS.map(function () { return false; }),
      // score breakdown for the HUD: totals and one row per round (rules do not read these)
      stats: { boats: 0, boatPts: 0, rafts: 0, raiders: 0, raidPts: 0, area: 0, areaPts: 0, forts: 0, fortPts: 0 },
      rounds: [], rs: { boats: 0, raiders: 0, rafts: 0, pts: 0 } };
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
    s.area = n; s.breached = s.forts.map(function () { return false; });
    return n;
  }
  // which forts would be closed in right now (no state change): used to report a breach the moment a wall falls
  function enclosedForts(s) {
    var keep = s.terr, keepA = s.area, keepF = s.forts.map(function (f) { return f.alive; }), keepK = s.cannons.map(function (k) { return k.live; }), keepB = s.breached;
    s.terr = new Uint8Array(COLS * ROWS); territory(s);
    var out = s.forts.map(function (f) { return f.alive; });
    s.terr = keep; s.area = keepA; s.breached = keepB; s.forts.forEach(function (f, i) { f.alive = keepF[i]; }); s.cannons.forEach(function (k, i) { k.live = keepK[i]; });
    return out;
  }
  function knockWall(s, c, r, ev, by) {
    var wi = idx(c, r); if (!s.walls[wi]) return false;
    s.walls[wi] = 0;
    var now = enclosedForts(s), br = [];
    s.forts.forEach(function (f, i) { if (f.alive && !now[i] && !s.breached[i]) { s.breached[i] = true; br.push(i); } });
    ev.push({ e: 'wall', x: c + 0.5, y: r + 0.5, c: c, r: r, by: by, breach: br });
    return true;
  }
  function fortsAlive(s) { return s.forts.filter(function (f) { return f.alive; }).length; }

  function pickHome(s, i, ev) {
    if (s.phase !== 'pick' || !s.forts[i]) return false;
    var f = s.forts[i], built = []; s.home = i;
    for (var c = f.c - 2; c <= f.c + 3; c++) for (var r = f.r - 2; r <= f.r + 3; r++) {
      if (c === f.c - 2 || c === f.c + 3 || r === f.r - 2 || r === f.r + 3) { s.walls[idx(c, r)] = 1; built.push([c, r]); }
    }
    territory(s);
    startCannons(s);
    if (ev) { ev.push({ e: 'pick', i: i, walls: built }); ev.push({ e: 'phase', p: 'cannons' }); }
    return true;
  }
  function startCannons(s) { s.phase = 'cannons'; s.left = T.cannons; s.cannonsLeft = s.round === 1 ? 3 : 1 + fortsAlive(s); s.rs = { boats: 0, raiders: 0, rafts: 0, pts: 0 }; }
  function canCannon(s, c, r) {
    if (!inLand(c, r)) return false;
    var i = idx(c, r);
    if (!s.terr[i] || s.fortAt[i] >= 0) return false;
    for (var k = 0; k < s.cannons.length; k++) if (s.cannons[k].c === c && s.cannons[k].r === r) return false;
    return true;
  }
  function placeCannon(s, c, r, ev) {
    if (s.phase !== 'cannons' || s.cannonsLeft <= 0 || !canCannon(s, c, r)) return false;
    var k = { id: s.nid++, c: c, r: r, cd: 0, live: true, ang: -Math.PI / 2 };
    s.cannons.push(k);
    s.cannonsLeft--;
    if (ev) ev.push({ e: 'cannon', id: k.id, c: c, r: r, left: s.cannonsLeft });
    if (s.cannonsLeft === 0) s.left = Math.min(s.left, 1.2);
    return true;
  }
  function freeSpots(s) { var n = 0; for (var r = WATER; r < ROWS; r++) for (var c = 0; c < COLS; c++) if (canCannon(s, c, r)) n++; return n; }

  function startBattle(s) {
    s.phase = 'battle'; s.left = T.battle;
    var xtra = Math.round((WF - 1) * 3), want = Math.min(7 + xtra, 2 + s.round + Math.round((WF - 1) * 2)), hp = 2 + Math.floor((s.round - 1) / 3);
    var kk = 0;
    while (s.ships.length < want) {
      // new boats wait off-screen in a queue; at most MAXLANE are on the river at once (one per lane), see lanes()
      var left = s.R() < 0.5; kk++;
      s.ships.push({ id: s.nid++, x: left ? -9 : COLS + 9, y: LANES[0], vx: 0, lane: -1, queued: true, enterLeft: left,
        cruise: 0.5 + ((kk * 0.37) % 1) * 0.35 + s.R() * 0.06 + s.round * 0.025, /* distinct speeds: no boats in lock-step */
        hp: hp, max: hp, cd: 2 + s.R() * 3, sink: 0, type: hp >= 3 ? 'boat2' : 'boat1' });
    }
    lanes(s, true);
    s.rafts = []; s.raiders = [];
    if (s.round >= RAFT.from) {
      // landing spots are chosen now and shown for the whole approach (fair warning); they aim near your walls
      var n = Math.min(3 + Math.round((WF - 1) * 2), 1 + Math.floor((s.round - RAFT.from) / 2) + Math.round((WF - 1) * 1.5)), home = s.forts[s.home] || s.forts[0], used = {};
      for (var k = 0; k < n; k++) {
        var lc = 0, tries = 0;
        do { lc = Math.max(1, Math.min(COLS - 2, Math.round(home.c + 0.5 + (s.R() - 0.5) * 9 * Math.min(2, WF)))); } while (used[lc] && tries++ < 8);
        used[lc] = used[lc - 1] = used[lc + 1] = 1;
        // rafts pole along the bank lane from the nearer edge to the landing spot
        var fromLeft = lc < COLS / 2, spd = RAFT.spd + s.R() * 0.1;
        s.rafts.push({ id: s.nid++, c: lc, x: fromLeft ? -1.3 : COLS + 1.3, y: RAFT.lane, tx: lc + 0.5, vx: 0, vy: 0, spd: spd, dir: fromLeft ? 1 : -1, delay: 1.5 + k * 3 + s.R() * 2, hp: 1, sink: 0 });
      }
    }
  }
  function startBattleEv(s, ev) {
    startBattle(s); ev.push({ e: 'phase', p: 'battle' });
    s.rafts.forEach(function (rf) { ev.push({ e: 'raft', id: rf.id, c: rf.c, x: rf.tx, y: WATER, from: rf.x, at: rf.delay + Math.abs(rf.tx - rf.x) / rf.spd }); });
  }
  // where to aim to hit a moving target: nearest loaded cannon (as fire() picks it) and the point the target will be at
  // when the shell lands (ships bounce off the banks, rafts drift down). Pure, no state change.
  function lead(s, t) {
    var px = t.x, py = t.y, k = null;
    for (var it = 0; it < 3; it++) {
      var best = null, bd = 1e9;
      s.cannons.forEach(function (q) { if (!q.live || q.cd > 0) return; var d = Math.hypot(q.c + 0.5 - px, q.r + 0.5 - py); if (d < bd) { bd = d; best = q; } });
      if (!best) return null;
      k = best; var ft = 0.45 + bd * 0.075;
      px = t.x + (t.vx || 0) * ft; py = t.y + (t.vy || 0) * ft;
      if (t.vy && py > WATER - 0.35) py = WATER - 0.35;
    }
    return { x: px, y: py, cannon: k.id };
  }
  // Side-view boats: they steam left/right along a fixed lane, never up or down. Speed eases up and down (ACC). Near the
  // end of the river a boat brakes to a stop with its hull fully on screen, turns about (FLIP seconds, sp.flip counts down;
  // the renderer squashes the hull through edge-on), then accelerates the other way. vx/vy are kept current for lead().
  var LANES = [1.6, 3.3, 5.0], MAXLANE = 3, ACC = 0.42, FLIP = 0.6, HALF = { boat1: 1.9, boat2: 2.5 };
  function sail(sp, dt, all) {
    if (sp.dir === undefined) { sp.dir = (sp.vx || 0) >= 0 ? 1 : -1; sp.spd = Math.abs(sp.vx || 0); if (!sp.cruise) sp.cruise = sp.spd || 0.6; sp.flip = 0; }
    if (sp.queued) { sp.vx = 0; sp.vy = 0; return; }
    if (sp.flip > 0) { sp.flip -= dt; sp.spd = 0; if (sp.flip <= 0) { sp.flip = 0; sp.dir = -sp.dir; } }
    else {
      var half = HALF[sp.type] || 1.9, end = sp.dir > 0 ? COLS - half - 0.15 : half + 0.15, dist = (end - sp.x) * sp.dir;
      var want = sp.cruise, brake = sp.spd * sp.spd / (2 * ACC);
      var onScreen = sp.dir > 0 ? sp.x > half - 0.5 : sp.x < COLS - half + 0.5; // still entering: don't turn yet
      if (onScreen && dist <= brake + 0.02) want = 0;
      // keep station behind a boat ahead in the same lane
      if (all) all.forEach(function (o) { if (o === sp || o.sink > 0 || o.queued || Math.abs(o.y - sp.y) > 0.3) return; var ahead = (o.x - sp.x) * sp.dir; if (ahead > 0 && ahead < 5.5) want = Math.min(want, ahead < 4.5 ? 0 : o.spd || 0); });
      var d = want - sp.spd; sp.spd += Math.max(-ACC * dt, Math.min(ACC * dt, d));
      if (sp.spd <= 1e-6 && want === 0 && onScreen && dist < 0.6) { sp.spd = 0; sp.flip = FLIP; }
    }
    sp.vx = sp.dir * sp.spd; sp.vy = 0; sp.ang = sp.dir > 0 ? 0 : Math.PI;
    sp.x += sp.vx * dt;
  }
  // lane manager: queued boats enter when a lane is free, from their side, already at cruising speed
  function lanes(s, start) {
    var used = {}, active = 0;
    s.ships.forEach(function (q) { if (!q.queued && q.sink <= 0 && q.lane >= 0) { used[q.lane] = 1; active++; } });
    s.ships.forEach(function (q, i) {
      if (!q.queued || active >= MAXLANE) return;
      var L = -1; for (var k = 0; k < LANES.length; k++) if (!used[k]) { L = k; break; }
      if (L < 0) return;
      used[L] = 1; active++;
      var half = HALF[q.type] || 1.9, stagger = start ? active * 2.2 : 0;
      q.queued = false; q.lane = L; q.y = LANES[L]; q.dir = q.enterLeft ? 1 : -1; q.x = q.enterLeft ? -half - 0.6 - stagger : COLS + half + 0.6 + stagger;
      q.spd = q.cruise; q.flip = 0;
    });
  }
  function shipGap(s) { return Math.max(2.0, 4.6 - s.round * 0.3) / Math.sqrt(WF); }

  // player taps a target (cell coordinates, fractional)
  function fire(s, tx, ty, ev) {
    if (s.phase !== 'battle' || s.left <= 0) return false; // no new shots once the battle clock has run out
    var best = null, bd = 1e9;
    s.cannons.forEach(function (k) { if (!k.live || k.cd > 0) return; var d = Math.hypot(k.c + 0.5 - tx, k.r + 0.5 - ty); if (d < bd) { bd = d; best = k; } });
    if (!best) return false;
    best.cd = 2.2; best.ang = Math.atan2(ty - best.r - 0.5, tx - best.c - 0.5);
    tx = Math.max(-0.5, Math.min(COLS + 0.5, tx)); ty = Math.max(-0.5, Math.min(ROWS + 0.5, ty));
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
    // between battles the surviving boats keep patrolling (they only shoot in battle)
    if (s.phase !== 'battle' && !s.shots.length) {
      for (var w = s.ships.length - 1; w >= 0; w--) { var q0 = s.ships[w]; if (q0.sink > 0) { q0.sink -= dt; if (q0.sink <= 0) s.ships.splice(w, 1); } else sail(q0, dt, s.ships); }
    }
    lanes(s, false);
    if (s.phase === 'battle' || s.shots.length) {
      s.cannons.forEach(function (k) { k.cd = Math.max(0, k.cd - dt); });
      for (i = s.ships.length - 1; i >= 0; i--) {
        var sp = s.ships[i];
        if (sp.sink > 0) { sp.sink -= dt; if (sp.sink <= 0) s.ships.splice(i, 1); continue; }
        sail(sp, dt, s.ships);
        if (sp.queued) continue;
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
      stepRaids(s, dt, ev);
      // river clear (no boat, raft or raider left, none still to come): the battle winds down in 1.5 s instead of idling
      if (s.phase === 'battle' && s.left > 1.5 && !s.ships.some(function (q) { return q.sink <= 0; }) && !s.rafts.some(function (q) { return q.sink <= 0; }) && !s.raiders.length) { s.left = 1.5; ev.push({ e: 'clear' }); }
      for (i = s.shots.length - 1; i >= 0; i--) {
        var sh = s.shots[i]; sh.t += dt;
        if (sh.t < sh.d) continue;
        s.shots.splice(i, 1);
        if (sh.mine) {
          var hit = false;
          s.ships.forEach(function (q) {
            if (q.sink > 0 || q.queued || Math.abs(q.x - sh.x) > (HALF[q.type] || 1.25) * 0.8 || sh.y < q.y - 1.25 || sh.y > q.y + 0.55) return; // hull stands above its waterline point
            hit = true; q.hp--;
            ev.push({ e: 'shiphit', id: q.id, hp: q.hp, x: q.x, y: q.y });
            if (q.hp <= 0) { q.sink = 1.2; s.sunk++; s.score += 100; s.stats.boats++; s.stats.boatPts += 100; s.rs.boats++; s.rs.pts += 100; ev.push({ e: 'sunk', id: q.id, x: q.x, y: q.y, type: q.type, pts: 100, last: !s.ships.some(function (o) { return o.sink <= 0; }) && !s.rafts.some(function (o) { return o.sink <= 0 && o.delay <= 0; }) && !s.raiders.length }); }
          });
          s.rafts.forEach(function (q) {
            if (q.sink > 0 || q.delay > 0 || Math.abs(q.x - sh.x) > 0.8 || Math.abs(q.y - sh.y) > 0.6) return;
            hit = true; q.hp = 0; q.sink = 1.0; s.score += RAFT.pts; s.stats.rafts++; s.stats.raidPts += RAFT.pts; s.rs.rafts++; s.rs.pts += RAFT.pts;
            ev.push({ e: 'raftsunk', id: q.id, x: q.x, y: q.y, pts: RAFT.pts });
          });
          for (var j = s.raiders.length - 1; j >= 0; j--) {
            var rd = s.raiders[j];
            if (Math.hypot(rd.x - sh.x, rd.y - sh.y) > 0.75) continue;
            hit = true; s.raiders.splice(j, 1); s.score += RAFT.raiderPts; s.stats.raiders++; s.stats.raidPts += RAFT.raiderPts; s.rs.raiders++; s.rs.pts += RAFT.raiderPts;
            ev.push({ e: 'raiderdown', id: rd.id, x: rd.x, y: rd.y, pts: RAFT.raiderPts });
          }
          ev.push({ e: hit ? 'hit' : (sh.y < WATER ? 'splash' : 'dirt'), x: sh.x, y: sh.y, id: sh.id });
        } else {
          var c2 = Math.floor(sh.x), r2 = Math.floor(sh.y);
          if (!(inLand(c2, r2) && knockWall(s, c2, r2, ev, 'ship'))) ev.push({ e: 'dirt', x: sh.x, y: sh.y, id: sh.id, enemy: true });
        }
      }
    }
    if (s.left <= 0) {
      if (s.phase === 'cannons') { startBattleEv(s, ev); }
      else if (s.phase === 'battle') {
        if (!s.shots.length) {
          // raiders and rafts still out run off when the shooting stops (they never dig while you cannot shoot)
          var gone = s.rafts.filter(function (q) { return q.sink <= 0; }).map(function (q) { return q.id; }).concat(s.raiders.map(function (q) { return q.id; }));
          if (gone.length) ev.push({ e: 'flee', ids: gone });
          s.rafts = []; s.raiders = [];
          territory(s); s.phase = 'repair'; s.left = T.repair; s.piece = newPiece(s); s.next = newPiece(s); ev.push({ e: 'phase', p: 'repair' });
        }
      } else if (s.phase === 'repair') {
        territory(s);
        var fa = fortsAlive(s), row = { round: s.round, boats: s.rs.boats, rafts: s.rs.rafts, raiders: s.rs.raiders, area: 0, forts: 0, pts: s.rs.pts };
        if (fa === 0) { s.rounds.push(row); s.over = true; s.phase = 'over'; ev.push({ e: 'over' }); }
        else {
          var ap = s.area * 5, fp = fa * 50;
          s.score += ap + fp; s.stats.area += s.area; s.stats.areaPts += ap; s.stats.forts += fa; s.stats.fortPts += fp;
          row.area = s.area; row.forts = fa; row.pts += ap + fp; s.rounds.push(row);
          ev.push({ e: 'round', round: s.round, area: s.area, forts: fa, pts: ap + fp });
          s.round++; startCannons(s); if (!freeSpots(s)) s.cannonsLeft = 0; ev.push({ e: 'phase', p: 'cannons' });
        }
      }
    }
    return ev;
  }

  function nearestWall(s, x, y) {
    var best = null, bd = 1e9;
    for (var r = WATER; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
      if (!s.walls[idx(c, r)]) continue;
      var d = Math.hypot(c + 0.5 - x, r + 0.5 - y); if (d < bd) { bd = d; best = [c, r]; }
    }
    return best ? { c: best[0], r: best[1], d: bd } : null;
  }
  function stepRaids(s, dt, ev) {
    if (s.phase !== 'battle') return;
    var i;
    for (i = s.rafts.length - 1; i >= 0; i--) {
      var rf = s.rafts[i];
      if (rf.sink > 0) { rf.sink -= dt; if (rf.sink <= 0) s.rafts.splice(i, 1); continue; }
      if (rf.delay > 0) { rf.delay -= dt; if (rf.delay <= 0) ev.push({ e: 'raftgo', id: rf.id }); continue; }
      var rem = (rf.tx - rf.x) * rf.dir, sp2 = Math.min(rf.spd, Math.max(0.2, rem * 1.2)); // slows as it noses in
      rf.vx = rf.dir * sp2; rf.vy = 0; rf.x += rf.vx * Math.min(dt, rem / sp2);
      if (rem <= 0.02) {
        s.rafts.splice(i, 1);
        var crew = [];
        for (var k = 0; k < RAFT.crew; k++) { var rd = { id: s.nid++, x: rf.x + (k - (RAFT.crew - 1) / 2) * 0.7, y: WATER + 0.3, cd: RAFT.dig, raft: rf.id }; s.raiders.push(rd); crew.push(rd.id); }
        ev.push({ e: 'land', id: rf.id, x: rf.x, y: WATER, crew: crew });
      }
    }
    s.raiders.forEach(function (rd) {
      var w = nearestWall(s, rd.x, rd.y);
      if (!w) { rd.dig = false; return; }
      if (w.d > RAFT.reach) {
        var dx = w.c + 0.5 - rd.x, dy = w.r + 0.5 - rd.y, l = Math.hypot(dx, dy), m = Math.min(l - RAFT.reach + 0.05, RAFT.walk * dt);
        rd.x += dx / l * m; rd.y += dy / l * m; rd.vx = dx / l * RAFT.walk; rd.vy = dy / l * RAFT.walk; rd.dig = false;
        rd.cd = Math.max(rd.cd, 1.2);
      } else {
        rd.vx = 0; rd.vy = 0; rd.dig = true; rd.wc = w.c; rd.wr = w.r; rd.cd -= dt;
        if (rd.cd <= 0) { rd.cd = RAFT.dig; knockWall(s, w.c, w.r, ev, 'raider'); ev[ev.length - 1].raider = rd.id; }
      }
    });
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
  function placePiece(s, c, r, ev) {
    if (s.phase !== 'repair' || !s.piece || !canPlace(s, s.piece, c, r)) return false;
    var before = s.terr.slice(), fb = s.forts.map(function (f) { return f.alive; }), cells = [];
    s.piece.forEach(function (p) { s.walls[idx(c + p[0], r + p[1])] = 1; cells.push([c + p[0], r + p[1]]); });
    territory(s);
    s.piece = s.next; s.next = newPiece(s);
    if (ev) {
      ev.push({ e: 'piece', cells: cells });
      var gained = [];
      for (var i = 0; i < COLS * ROWS; i++) if (s.terr[i] && !before[i]) gained.push([i % COLS, (i - i % COLS) / COLS]);
      var forts = []; s.forts.forEach(function (f, k) { if (f.alive && !fb[k]) forts.push(k); });
      if (gained.length) ev.push({ e: 'closed', cells: gained, forts: forts, area: s.area });
    }
    return true;
  }
  function rotatePiece(s) { if (s.piece) s.piece = rotate(s.piece); }
  // PASS (Dec 19 2026, Steve: "Need to be able to pass the repair pieces"): drop the piece in hand, the NEXT one comes up
  function passPiece(s) { if (s.phase !== 'repair' || !s.piece) return false; s.piece = s.next; s.next = newPiece(s); s.passes = (s.passes || 0) + 1; return true; }
  // any spot where the current piece fits (used by the demo / scripted player)
  function fitsAnywhere(s, cells) { for (var r = WATER; r < ROWS; r++) for (var c = 0; c < COLS; c++) if (canPlace(s, cells, c, r)) return true; return false; }

  return { get COLS() { return COLS; }, get ROWS() { return ROWS; }, get FORTS() { return FORTS; }, setBoard: setBoard, get WATER() { return WATER; }, passPiece: passPiece, T: T, PIECES: PIECES, newGame: newGame, territory: territory, fortsAlive: fortsAlive, pickHome: pickHome,
    canCannon: canCannon, placeCannon: placeCannon, fire: fire, step: step, canPlace: canPlace, placePiece: placePiece, rotatePiece: rotatePiece, rotate: rotate, idx: idx, startBattle: startBattle,
    RAFT: RAFT, LANES: LANES, MAXLANE: MAXLANE, sail: sail, lanes: lanes, lead: lead, enclosedForts: enclosedForts, nearestWall: nearestWall, fitsAnywhere: fitsAnywhere, freeSpots: freeSpots };
});

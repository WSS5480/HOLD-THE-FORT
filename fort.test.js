// node fort.test.js
const F = require('./fort.js');
F.setBoard(14, 20); // these first checks use the old 14x20 board (4-row river); the 14x22 phone board is checked at the end
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

let s = F.newGame(3);
ok(s.phase === 'pick', 'starts on fort pick');
ok(F.pickHome(s, 0) && s.phase === 'cannons', 'pick -> cannons');
ok(s.area === 16 && s.forts[0].alive && !s.forts[1].alive, 'ring encloses 4x4 with the home fort: ' + s.area);
ok(s.cannonsLeft === 3, 'three cannons in round 1');
ok(!F.placeCannon(s, 3, 8), 'no cannon on the fort');
ok(!F.placeCannon(s, 8, 12), 'no cannon outside the walls');
ok(F.placeCannon(s, 2, 7) && F.placeCannon(s, 5, 7) && F.placeCannon(s, 2, 10), 'cannons placed inside');
ok(!F.placeCannon(s, 5, 10), 'only three');
// phase rolls to battle, ships arrive
let ev = [];
for (let i = 0; i < 40 && s.phase === 'cannons'; i++) F.step(s, 0.1, ev);
ok(s.phase === 'battle' && s.ships.length === 3, 'battle with 3 ships');
// a diagonal gap leaks
const s2 = F.newGame(1); F.pickHome(s2, 0);
s2.walls[F.idx(1, 6)] = 0; F.territory(s2);
ok(s2.area === 0 && !s2.forts[0].alive, 'corner hole opens the fort');
s2.walls[F.idx(1, 6)] = 1; s2.walls[F.idx(4, 6)] = 0; F.territory(s2);
ok(s2.area === 0, 'side hole opens the fort');
// repairing with a piece closes it again
s2.phase = 'repair'; s2.piece = [[0, 0]]; s2.next = [[0, 0]];
ok(!F.placePiece(s2, 3, 2), 'cannot build on the river');
ok(!F.placePiece(s2, 3, 8), 'cannot build on the fort');
ok(F.placePiece(s2, 4, 6) && s2.area === 16 && s2.forts[0].alive, 'piece closes the wall');
ok(!F.canPlace(s2, [[0, 0]], 4, 6), 'cannot build on a wall');
// rotation keeps the cell count and stays at the origin
const L = [[0, 0], [1, 0], [2, 0], [0, 1]], Lr = F.rotate(L);
ok(Lr.length === 4 && Math.min(...Lr.map(p => p[0])) === 0 && Math.min(...Lr.map(p => p[1])) === 0, 'rotate normalises');
ok(JSON.stringify(F.rotate(F.rotate(F.rotate(F.rotate(L)))).sort()) === JSON.stringify(L.slice().sort()), 'four turns = same piece');
// shooting: a shot on a ship hurts it, cannon cools down
const sp = s.ships[0]; sp.x = 6; sp.y = 1.5; sp.vx = 0;
ok(F.fire(s, 6, 1.5, ev), 'cannon fires');
const hp0 = sp.hp;
for (let i = 0; i < 30; i++) F.step(s, 0.1, ev);
ok(sp.hp === hp0 - 1, 'ship took a hit');
s.cannons.forEach(k => k.cd = 0); F.fire(s, 6, 1.5); F.fire(s, 6, 1.5); F.fire(s, 6, 1.5);
ok(!F.fire(s, 6, 1.5), 'all cannons reloading: no fourth shot');
// ships knock walls down over a battle; repair phase follows; no fort = over
const walls0 = s.walls.reduce((a, b) => a + b, 0);
for (let i = 0; i < 400 && s.phase === 'battle'; i++) F.step(s, 0.1, ev);
ok(s.phase === 'repair' && s.piece && s.next, 'battle -> repair with pieces');
ok(s.walls.reduce((a, b) => a + b, 0) < walls0, 'ships broke some wall');
for (let i = 0; i < 300 && !s.over && s.phase === 'repair'; i++) F.step(s, 0.1, ev);
ok(s.over || (s.phase === 'cannons' && s.round === 2), 'repair ends in game over or round 2: ' + s.phase);
// full unattended game always ends
const g = F.newGame(9); F.pickHome(g, 2);
let n = 0; while (!g.over && n++ < 20000) F.step(g, 0.1);
ok(g.over, 'an unattended game ends');

// ---- events for the presentation (Phaser build) ----
{
  const g = F.newGame(5), ev = [];
  F.pickHome(g, 1, ev);
  ok(ev[0].e === 'pick' && ev[0].walls.length === 20 && ev[1].e === 'phase', 'pick emits the ring and the phase');
  ev.length = 0; ok(F.placeCannon(g, 10, 6, ev) && ev[0].e === 'cannon' && ev[0].left === 2, 'cannon event with count left');
  // knock a wall: breach reported once for the home fort
  g.phase = 'battle'; g.left = 5; ev.length = 0;
  g.shots.push({ id: 99, mine: false, x0: 5, y0: 1, x: 8.5, y: 5.5, t: 0, d: 0.1 }); F.step(g, 0.2, ev);
  const w = ev.find(e => e.e === 'wall');
  ok(w && w.c === 8 && w.r === 5 && w.breach.length === 1 && w.breach[0] === 1, 'wall event reports the breach: ' + JSON.stringify(w));
  ev.length = 0; g.shots.push({ id: 98, mine: false, x0: 5, y0: 1, x: 9.5, y: 5.5, t: 0, d: 0.1 }); F.step(g, 0.2, ev);
  const w2 = ev.find(e => e.e === 'wall'); ok(w2 && w2.breach.length === 0, 'breach only reported once');
  ok(g.forts[1].alive && g.cannons[0].live, 'enclosure check does not change state mid-battle');
  // repair closes it: piece + closed events
  g.phase = 'repair'; g.shots = []; F.territory(g); g.piece = [[0, 0], [1, 0]]; g.next = [[0, 0]]; ev.length = 0;
  ok(F.placePiece(g, 8, 5, ev), 'piece placed over the gap');
  const pc = ev.find(e => e.e === 'piece'), cl = ev.find(e => e.e === 'closed');
  ok(pc && pc.cells.length === 2, 'piece event lists cells');
  ok(cl && cl.cells.length === 16 && cl.forts[0] === 1, 'closed event lists the gained squares and the fort: ' + (cl && cl.cells.length));
}
// ---- fire is refused once the clock is out ----
{ const g = F.newGame(2); F.pickHome(g, 0); F.placeCannon(g, 2, 7); g.phase = 'battle'; g.left = 0; ok(!F.fire(g, 5, 1), 'no shot after the battle clock runs out'); }
// ---- lead: aims ahead of a moving ship ----
{
  const g = F.newGame(2); F.pickHome(g, 0); F.placeCannon(g, 2, 7); g.phase = 'battle'; g.left = 10;
  const sp = { x: 5, y: 1.5, vx: 1 }; const L1 = F.lead(g, sp);
  ok(L1 && L1.x > 5.5 && L1.x < 7.5 && Math.abs(L1.y - 1.5) < 1e-9, 'lead aims ahead: ' + JSON.stringify(L1));
  g.ships = [{ id: 50, x: 5, y: 1.5, vx: 1, hp: 1, max: 1, cd: 99, sink: 0, type: 'boat1' }];
  F.fire(g, L1.x, L1.y); const ev = []; for (let i = 0; i < 30; i++) F.step(g, 0.05, ev);
  ok(ev.some(e => e.e === 'sunk' && e.id === 50 && e.last === true), 'led shot sinks the moving ship (last one)');
  ok(g.stats.boats === 1 && g.stats.boatPts === 100 && g.rs.boats === 1, 'boat counted in the breakdown');
}
// ---- landing rafts: none before round 3, telegraphed, land raiders, raiders dig, can be shot, flee at battle end ----
{
  const g = F.newGame(4); F.pickHome(g, 2); const ev = [];
  g.left = 0; F.step(g, 0.1, ev); ok(g.phase === 'battle' && g.rafts.length === 0, 'no rafts in round 1');
  const h = F.newGame(4); F.pickHome(h, 2); h.round = 3; h.left = 0; ev.length = 0; F.step(h, 0.1, ev);
  const tel = ev.filter(e => e.e === 'raft');
  ok(h.rafts.length === 1 && tel.length === 1 && tel[0].at > 2, 'round 3: one raft, telegraphed with landing column and time: ' + JSON.stringify(tel[0]));
  ok(tel[0].c >= 1 && tel[0].c <= 12, 'landing column on the map');
  h.ships = []; h.left = 99; let landed = null, raids = 0;
  for (let i = 0; i < 400; i++) { const e2 = []; F.step(h, 0.1, e2); e2.forEach(e => { if (e.e === 'land') landed = e; if (e.e === 'wall' && e.by === 'raider') raids++; }); }
  ok(landed && landed.crew.length === 2, 'raft lands two raiders');
  ok(raids >= 3, 'raiders knock out wall blocks: ' + raids);
  // shoot a raider
  h.cannons = [{ id: 77, c: 6, r: 16, cd: 0, live: true }]; h.forts[2].alive = true;
  const rd = h.raiders[0]; const sc0 = h.score; F.fire(h, rd.x, rd.y); const e3 = []; for (let i = 0; i < 20; i++) F.step(h, 0.1, e3);
  ok(e3.some(e => e.e === 'raiderdown' && e.id === rd.id) && h.score >= sc0 + 25, 'a shell kills a raider');
  // battle end: the rest flee
  h.raiders.push({ id: 900, x: 3, y: 9, cd: 3 }); h.left = 0; const e4 = []; F.step(h, 0.1, e4);
  ok(h.phase === 'repair' && h.raiders.length === 0 && e4.some(e => e.e === 'flee'), 'survivors flee when the battle ends');
  // round 5: two rafts, round 7+: three
  const k = F.newGame(4); F.pickHome(k, 0); k.round = 7; k.left = 0; F.step(k, 0.1); ok(k.rafts.length === 3, 'three rafts by round 7');
  // a raft can be sunk on the water
  const m = F.newGame(4); F.pickHome(m, 0); F.placeCannon(m, 2, 7); m.round = 3; m.left = 0; F.step(m, 0.1); m.ships = []; m.left = 50;
  const rf = m.rafts[0]; rf.delay = 0; rf.y = 2; rf.vy = 0; rf.x = 5; rf.tx = 99; rf.spd = 0.001; m.cannons.forEach(q => q.cd = 0); F.fire(m, rf.x, rf.y); const e5 = []; for (let i = 0; i < 30; i++) F.step(m, 0.1, e5);
  ok(e5.some(e => e.e === 'raftsunk'), 'a raft can be sunk before it lands');
}
// ---- per-round breakdown rows add up to the score ----
{
  const g = F.newGame(11); F.pickHome(g, 0); let n = 0;
  while (!g.over && n++ < 20000) { F.step(g, 0.1); if (g.phase === 'battle') g.ships.forEach(q => { if (q.sink <= 0 && q.x > 3 && q.x < 11 && q.hp > 0) { const ev = []; g.cannons.forEach(k => k.live = true); F.fire(g, q.x + q.vx * 0.8, q.y); } }); }
  const sum = g.rounds.reduce((a, r) => a + r.pts, 0);
  ok(g.over && g.rounds.length >= 1 && sum === g.score, 'round rows add up to the score: ' + sum + ' vs ' + g.score);
  const st = g.stats; ok(st.boatPts + st.raidPts + st.areaPts + st.fortPts === g.score, 'stat totals add up to the score');
}
// ---- a clear river ends the battle early ----
{ const g = F.newGame(6); F.pickHome(g, 0); g.left = 0; F.step(g, 0.1); g.ships.forEach(q => { q.hp = 0; q.sink = 0.05; }); const ev = []; F.step(g, 0.1, ev); F.step(g, 0.1, ev);
  ok(g.left <= 1.5 && ev.some(e => e.e === 'clear'), 'battle winds down when the river is clear: ' + g.left.toFixed(2)); }
{ const g = F.newGame(6); F.pickHome(g, 0); g.round = 3; g.left = 0; F.step(g, 0.1); g.ships = []; const ev = []; F.step(g, 0.1, ev);
  ok(g.left > 10 && !ev.some(e => e.e === 'clear'), 'not while a raft is still to come'); }
// ---- every home ring stays inside the map with a free column outside it ----
F.newGame(1).forts.forEach((f, i) => { const g = F.newGame(1); F.pickHome(g, i); let minC = 99, maxC = -1; for (let k = 0; k < F.COLS * F.ROWS; k++) if (g.walls[k]) { minC = Math.min(minC, k % F.COLS); maxC = Math.max(maxC, k % F.COLS); } ok(minC >= 1 && maxC <= F.COLS - 2 && g.area === 16, 'ring ' + i + ' clear of the edges: ' + minC + '..' + maxC); });
// ---- side-view boats: level lanes, eased speed, full stop before turning about, stay on screen ----
{
  const sp = { x: 5, y: 2.35, vx: 0.8, type: 'boat1' }; let ys = new Set(), minX = 99, maxX = -99, turns = 0, maxDv = 0, prevV = null, stopBeforeFlip = true;
  for (let i = 0; i < 60 * 60; i++) { const v0 = sp.vx; F.sail(sp, 1 / 60); ys.add(sp.y); minX = Math.min(minX, sp.x); maxX = Math.max(maxX, sp.x);
    if (prevV !== null) maxDv = Math.max(maxDv, Math.abs(sp.vx - prevV)); if (sp.flip > 0 && Math.abs(v0) > 0.02) stopBeforeFlip = false; if (prevV !== null && Math.sign(sp.vx) !== Math.sign(prevV) && sp.vx !== 0 && prevV !== 0) turns++; if (sp.flip > 0 && sp.flip > 0.59) turns++; prevV = sp.vx; }
  ok(ys.size === 1, 'boat never moves up or down: ' + [...ys].join(','));
  ok(maxDv <= 0.42 / 60 + 1e-9, 'speed changes are eased (max ' + (maxDv * 60).toFixed(2) + ' cells/s per s)');
  ok(stopBeforeFlip && turns >= 2, 'comes to a full stop before each turn-about (' + turns + ' turns)');
  ok(minX >= 1.9 && maxX <= F.COLS - 1.9, 'hull stays on screen: ' + minX.toFixed(2) + '..' + maxX.toFixed(2));
}
{ const g = F.newGame(4); F.pickHome(g, 0); g.round = 6; g.left = 0; F.step(g, 0.1);
  const on = () => g.ships.filter(q => !q.queued && q.sink <= 0);
  ok(g.ships.length === 7 && on().length === F.MAXLANE, 'seven boats but only ' + F.MAXLANE + ' on the river at once: ' + on().length);
  ok(new Set(on().map(q => q.y)).size === on().length, 'one boat per lane');
  on()[0].sink = 0.05; for (let i = 0; i < 5; i++) F.step(g, 0.1);
  ok(on().length === F.MAXLANE && g.ships.filter(q => q.queued).length === 3, 'a queued boat comes in when one sinks');
  const fresh = on().find(q => q.x < 0 || q.x > F.COLS); ok(!!fresh, 'it enters from off-screen');
}
{ const g = F.newGame(4); F.pickHome(g, 0); g.round = 3; g.left = 0; const ev = []; F.step(g, 0.1, ev); const rf = g.rafts[0], t = ev.find(e => e.e === 'raft');
  ok(rf.y === F.RAFT.lane && (rf.x < 0 || rf.x > F.COLS) && Math.abs(t.x - (rf.c + 0.5)) < 1e-9, 'raft comes along the bank lane from off-screen to its marked spot'); }
{ const g = F.newGame(3); F.pickHome(g, 0); g.left = 0; F.step(g, 0.1); g.ships[0].sink = 1.0; g.left = 0; g.shots = []; F.step(g, 0.1);
  for (let i = 0; i < 20; i++) F.step(g, 0.1); ok(g.phase === 'repair' && g.ships.every(q => q.sink <= 0), 'a wreck sunk at the end of a battle is cleared during rebuild'); }

// ---- wide (desktop) boards: Steve, Dec 7 2026: "computer version ... this should expand"
for (const [W, H] of [[30, 14], [24, 16], [34, 13]]) {
  const g = F.newGame(5, { cols: W, rows: H });
  ok(F.COLS === W && F.ROWS === H && g.cols === W && g.rows === H && g.walls.length === W * H, `board ${W}x${H} is set`);
  ok(g.forts.length >= 3 && g.forts.length <= 5, `${W}x${H}: 3-5 fort sites (${g.forts.length})`);
  ok(Math.max(...g.forts.map(f => f.c)) - Math.min(...g.forts.map(f => f.c)) >= W * 0.6, `${W}x${H}: sites spread across the land`);
  // every site's starting ring fits inside the land and touches no other site
  let fine = true;
  g.forts.forEach((f, i) => { const t = F.newGame(5, { cols: W, rows: H }); F.pickHome(t, i);
    if (t.area !== 16 || !t.forts[i].alive) fine = false;
    t.forts.forEach((o, j) => { if (j !== i && (o.alive || t.walls[F.idx(o.c, o.r)])) fine = false; });
    for (let c = 0; c < W; c++) for (let r = 0; r < F.WATER; r++) if (t.walls[F.idx(c, r)]) fine = false; });
  ok(fine, `${W}x${H}: every site's ring closes 4x4 on land without touching another site`);
  // territory: the board edge and river leak; a ring at the far right edge region still works
  const t = F.newGame(5, { cols: W, rows: H }); F.pickHome(t, t.forts.length - 1);
  ok(t.area === 16 && t.breached.length === t.forts.length, `${W}x${H}: far-right site encloses, breached sized to the sites`);
  // placement bounds use the wide board
  t.phase = 'repair'; t.piece = [[0, 0]]; t.next = [[0, 0]];
  ok(F.canPlace(t, [[0, 0]], W - 1, H - 1) && !F.canPlace(t, [[0, 0]], W, H - 1) && !F.canPlace(t, [[0, 0]], W - 1, F.WATER - 1), `${W}x${H}: pieces fit to the last column/row, not past it or on the river`);
  // boats cross the full width and turn at the real ends; more boats per battle than on the phone board
  const b = F.newGame(6, { cols: W, rows: H }); F.pickHome(b, 0); b.round = 6; b.left = 0; F.step(b, 0.1);
  ok(b.ships.length > 7, `${W}x${H}: more boats on a wide board (${b.ships.length})`);
  let maxX = -99, minX = 99, turned = 0; const seen = {};
  for (let i = 0; i < 1200; i++) { F.step(b, 0.05); b.left = 5; b.ships.forEach(q => { if (q.queued || q.sink > 0) return; if (q.x > 0 && q.x < W) { maxX = Math.max(maxX, q.x); minX = Math.min(minX, q.x); } if (seen[q.id] !== undefined && seen[q.id] !== q.dir) turned++; seen[q.id] = q.dir; }); }
  ok(maxX > W - 4 && minX < 4 && turned > 0, `${W}x${H}: boats reach both ends (${minX.toFixed(1)}..${maxX.toFixed(1)}) and turn about (${turned})`);
  // rafts land across the wide bank
  const r = F.newGame(7, { cols: W, rows: H }); F.pickHome(r, r.forts.length - 1); r.round = 9; r.left = 0; F.step(r, 0.1);
  ok(r.rafts.length >= 3 && r.rafts.every(q => q.c >= 1 && q.c <= W - 2), `${W}x${H}: rafts land on the wide bank (${r.rafts.map(q => q.c).join(',')})`);
}
// back to the phone board: exactly the old game
{ F.setBoard(14, 22); const g = F.newGame(3); ok(F.COLS === 14 && F.ROWS === 22 && F.WATER === 6 && g.forts.length === 3 && g.forts[0].c === 3 && g.forts[0].r === 10, 'phone board is unchanged after a wide game'); }


// ---- phone board 14x22, 6-row river (Dec 19 2026, Steve: "River too small. Need to be able to pass the repair pieces.")
{ F.setBoard(14, 22); ok(F.WATER === 6 && F.LANES[2] === 5 && F.RAFT.lane > 5.8, 'phone board: 6-row river, boat lanes spread over it');
  F.newGame(1).forts.forEach((f, i) => { const g = F.newGame(1); F.pickHome(g, i); let minR = 99; for (let k = 0; k < F.COLS * F.ROWS; k++) if (g.walls[k]) minR = Math.min(minR, Math.floor(k / F.COLS)); ok(g.area === 16 && minR >= F.WATER + 1, 'phone ring ' + i + ' sits on the land, clear of the river (top row ' + minR + ')'); });
  const g = F.newGame(4); F.pickHome(g, 0); g.round = 4; const ev = [];
  for (let i = 0; i < 400 && g.phase !== 'repair'; i++) { if (g.phase === 'cannons') { for (let r = F.WATER; r < F.ROWS && g.cannonsLeft > 0; r++) for (let c = 0; c < F.COLS && g.cannonsLeft > 0; c++) F.placeCannon(g, c, r); } F.step(g, 0.1, ev); }
  ok(g.phase === 'repair' && ev.some(e => e.e === 'raft'), 'phone board: a full round with boats and rafts reaches rebuild');
  ok(!F.canPlace(g, [[0, 0]], 3, F.WATER - 1) && F.canPlace(g, [[0, 0]], 0, F.ROWS - 1), 'no building on the river, the bottom row is land');
  const p0 = g.piece, n0 = g.next; ok(F.passPiece(g) && g.piece === n0 && g.next && g.next !== n0 && g.passes === 1, 'PASS: the next piece comes up, a new NEXT is drawn');
  g.phase = 'battle'; ok(!F.passPiece(g), 'PASS only while rebuilding'); }
F.setBoard(14, 22);
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

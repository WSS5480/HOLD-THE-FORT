// node fort.test.js
const F = require('./fort.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

let s = F.newGame(3);
ok(s.phase === 'pick', 'starts on fort pick');
ok(F.pickHome(s, 0) && s.phase === 'cannons', 'pick -> cannons');
ok(s.area === 16 && s.forts[0].alive && !s.forts[1].alive, 'ring encloses 4x4 with the home fort: ' + s.area);
ok(s.cannonsLeft === 3, 'three cannons in round 1');
ok(!F.placeCannon(s, 2, 8), 'no cannon on the fort');
ok(!F.placeCannon(s, 8, 12), 'no cannon outside the walls');
ok(F.placeCannon(s, 1, 7) && F.placeCannon(s, 4, 7) && F.placeCannon(s, 1, 10), 'cannons placed inside');
ok(!F.placeCannon(s, 4, 10), 'only three');
// phase rolls to battle, ships arrive
let ev = [];
for (let i = 0; i < 40 && s.phase === 'cannons'; i++) F.step(s, 0.1, ev);
ok(s.phase === 'battle' && s.ships.length === 3, 'battle with 3 ships');
// a diagonal gap leaks
const s2 = F.newGame(1); F.pickHome(s2, 0);
s2.walls[F.idx(0, 6)] = 0; F.territory(s2);
ok(s2.area === 0 && !s2.forts[0].alive, 'corner hole opens the fort');
s2.walls[F.idx(0, 6)] = 1; s2.walls[F.idx(3, 6)] = 0; F.territory(s2);
ok(s2.area === 0, 'side hole opens the fort');
// repairing with a piece closes it again
s2.phase = 'repair'; s2.piece = [[0, 0]]; s2.next = [[0, 0]];
ok(!F.placePiece(s2, 3, 2), 'cannot build on the river');
ok(!F.placePiece(s2, 2, 8), 'cannot build on the fort');
ok(F.placePiece(s2, 3, 6) && s2.area === 16 && s2.forts[0].alive, 'piece closes the wall');
ok(!F.canPlace(s2, [[0, 0]], 3, 6), 'cannot build on a wall');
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
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

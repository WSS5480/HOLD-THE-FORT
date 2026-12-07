// node build.js -> dist/ (index.html + Phaser + scripts + art + sounds). No npm, no network: Phaser is vendored in src/vendor.
// Art is a data swap: each key below uses art/new/<file> when it exists (the painted Scenario set) and the fallback otherwise.
// Sheets (boat1/boat2/raft, 4x3 grids) carry <name>.json next to them (hull centre, length, stack, guns, stern, frame swaps); see VESSEL in src/world.js.
const fs = require('fs'), path = require('path');
const out = 'dist';
fs.rmSync(out, { recursive: true, force: true });
const cp = (a, b) => { fs.mkdirSync(path.dirname(path.join(out, b)), { recursive: true }); fs.copyFileSync(a, path.join(out, b)); };
const ART = {
  ground: ['art/new/ground.jpg', 'art/fallback/ground.jpg'],
  wall: ['art/new/wall.webp', 'art/wall.jpg'],
  rubble: ['art/new/rubble.webp', null],
  fort1: ['art/new/fort1.webp', 'art/tower.webp'],
  fort2: ['art/new/fort2.webp', 'art/tower.webp'],
  fort3: ['art/new/fort3.webp', 'art/tower.webp'],
  fort_ruin: ['art/new/fort_ruin.webp', null],
  crater: ['art/new/crater.webp', null],
  // true top-down vessel sheets (bow up; rows: under way / firing / destruction), rotated to the heading in the game
  boat1: ['art/top/boat1.webp', 'art/boat.webp'],
  boat2: ['art/top/boat2.webp', 'art/boat.webp'],
  raft: ['art/top/raft.webp', null]
};
const art = {}, painted = [], sheets = {};
for (const k of Object.keys(ART)) {
  const [nw, fb] = ART[k], src = fs.existsSync(nw) ? nw : fb;
  if (!src) continue;
  const dst = src.replace(/^art\//, 'art/');
  cp(src, dst); art[k] = { src: dst, painted: src === nw };
  if (src === nw) painted.push(k);
  const j = nw.replace(/\.[^.]+$/, '.json');
  if (src === nw && fs.existsSync(j)) { try { sheets[k] = JSON.parse(fs.readFileSync(j, 'utf8')); } catch (e) { console.log('note: bad json', j, e.message); } }
}
// Rio Showdown sheets: cannon crew (from behind) and the raiders (bandits, facing the viewer)
for (const f of ['cannon_b.webp', 'cannon.json', 'bandits_f.webp', 'bandits.json']) cp('art/anim/' + f, 'art/anim/' + f);
const anim = { cannon: JSON.parse(fs.readFileSync('art/anim/cannon.json', 'utf8')), bandits: JSON.parse(fs.readFileSync('art/anim/bandits.json', 'utf8')) };
for (const f of fs.readdirSync('snd')) if (f.endsWith('.mp3')) cp('snd/' + f, 'snd/' + f);
cp('src/vendor/phaser.min.js', 'phaser.min.js');
const JS = ['fort.js', 'src/sfx.js', 'src/tex.js', 'src/world.js', 'src/ui.js', 'src/auto.js', 'src/main.js'];
JS.forEach(f => cp(f, path.basename(f)));
const V = Date.now().toString(36);
let h = fs.readFileSync('src/index.html', 'utf8')
  .replace('/*ART*/{}', () => JSON.stringify(art)).replace('/*SHEETS*/{}', () => JSON.stringify(sheets)).replace('/*ANIM*/{}', () => JSON.stringify(anim))
  .replace(/__V__/g, V);
fs.writeFileSync(path.join(out, 'index.html'), h);
// PWA: icons + manifest + service worker that precaches every built file
for (const f of fs.readdirSync('pwa')) cp('pwa/' + f, f);
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);
const list = ['./'].concat(walk(out).map(f => f.slice(out.length + 1)).filter(f => f !== 'index.html' && f !== 'sw.js'));
const sw = fs.readFileSync(path.join(out, 'sw.js'), 'utf8').replace("['./', 'manifest.webmanifest', 'icon-192.png']", () => JSON.stringify(list));
fs.writeFileSync(path.join(out, 'sw.js'), sw);
const kb = walk(out).reduce((a, f) => a + fs.statSync(f).size, 0) / 1024;
console.log('dist/ built:', list.length, 'files,', Math.round(kb), 'KB; painted art:', painted.join(', ') || 'none yet (fallbacks)');

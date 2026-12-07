// node capriver.js shots [w h] -> shots/river-<w>-NN-*.png  battle stills focused on the boats (DPR 2)
// node capriver.js video [w h] -> shots/river-<w>.webm      ~40 s: boats entering, sailing, turning, firing, sinking;
//                                                            then round 4 with ironclads and a raft. Frame-stepped 30 fps.
// The scripted player builds and places cannons; this script holds its fire at the start of each battle so the boats
// can be seen sailing and turning, then lets it shoot. Round 1 jumps straight to round 4 after its rebuild.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const mode = process.argv[2] || 'shots', num = process.argv.slice(3).filter(a => /^\d+$/.test(a));
const VW = +num[0] || 390, VH = +num[1] || 844, VIDEO = mode === 'video', LEVEL = mode === 'level';
const OUT = path.join(__dirname, 'shots'), ROOT = path.join(__dirname, 'dist'); fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg', '.json': 'application/json' };
(async () => {
  const b = await chromium.launch({ args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: VIDEO ? 1 : 2, hasTouch: true });
  await ctx.route('http://fort.local/**', r => { let u = new URL(r.request().url()).pathname; if (u.endsWith('/')) u += 'index.html'; const f = path.join(ROOT, decodeURIComponent(u)); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: 'nf' }); r.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' } }); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://fort.local/?seed=' + (process.env.SEED || 21));
  await p.waitForFunction(() => window.__fort && window.__fort.mode() === 'title', null, { timeout: 30000 });
  await p.evaluate(() => {
    try { localStorage.setItem('fort-how', '1'); } catch (e) {}
    const f = window.__fort, sc = f.scene; f.start(true); sc.autoOn = true; sc.autoPick = 0;
    const ap = sc.autoplay; sc.autoplay = function (dt) { if (this.s.phase === 'battle' && this.s.t - (window.__bt || 0) < (window.__hold || 0)) return; return ap.call(this, dt); };
    const oe = sc.onEvent; window.__ev = {};
    sc.onEvent = function (e) { window.__ev[e.e] = (window.__ev[e.e] || 0) + 1; if (e.e === 'phase' && e.p === 'battle') window.__bt = this.s.t; if (e.e === 'phase' && e.p === 'repair' && this.s.round === 1) this.s.round = 3; return oe.call(this, e); };
  });
  const FR = '/tmp/river-frames'; let fr = 0, sn = 0;
  if (VIDEO) { fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR); }
  const grab = async (n) => { while (n > 0) { const k = Math.min(n, 15); n -= k; const imgs = await p.evaluate(k => window.__fort.grab(k, 0.86), k); imgs.forEach(d => fs.writeFileSync(FR + '/' + String(fr++).padStart(5, '0') + '.jpg', Buffer.from(d.split(',')[1], 'base64'))); } };
  const skip = (n) => p.evaluate(n => window.__fort.advance(n, 0, true), n);
  const shot = async (name) => { if (VIDEO) return; await p.screenshot({ path: path.join(OUT, 'river-' + VW + '-' + String(++sn).padStart(2, '0') + '-' + name + '.png') }); console.log('shot', name); };
  const st = () => p.evaluate(() => { const s = window.__fort.s; return { ph: s.phase, round: s.round, bt: s.t - (window.__bt || 0), ev: Object.assign({}, window.__ev), turning: s.ships.some(q => q.flip > 0.2 && q.flip < 0.4 && q.sink <= 0), mode: window.__fort.mode() }; });
  // level mode: 20 s of battle, every frame log each afloat hull's screen y (sprite y, which camera shake does not touch)
  // and assert it never strays more than 2 px from its own mean outside sinking
  if (LEVEL) {
    for (let i = 0; i < 900 && (await st()).ph !== 'battle'; i++) await skip(5);
    await p.evaluate(() => { window.__hold = 99; });
    const log = {};
    for (let f = 0; f < 600; f++) {
      await skip(1);
      const ys = await p.evaluate(() => { const o = []; window.__fort.scene.boatV.forEach((v, id) => { if (v.sinkT < 0 && !v.dead && v.x > -40 && v.x < 430) o.push([id, v.spr.y, v.spr.rotation]); }); return o; });
      ys.forEach(([id, y, r]) => { (log[id] = log[id] || []).push([y, r]); });
    }
    let worst = 0, worstR = 0;
    Object.keys(log).forEach(id => { const ys = log[id].map(a => a[0]), m = ys.reduce((a, b) => a + b, 0) / ys.length; ys.forEach(y => { worst = Math.max(worst, Math.abs(y - m)); }); log[id].forEach(a => { worstR = Math.max(worstR, Math.abs(a[1])); }); });
    console.log('hulls logged', Object.keys(log).length, 'frames', Object.values(log).reduce((a, b) => a + b.length, 0), 'max y deviation', worst.toFixed(2), 'px; max pitch', (worstR * 180 / Math.PI).toFixed(2), 'deg');
    console.log(worst <= 2 && worstR <= 0.6 * Math.PI / 180 ? 'LEVEL: PASS' : 'LEVEL: FAIL');
    await b.close(); return;
  }
  const got = {}; let prev = {}, guard = 0;
  while (guard++ < 3000) {
    const s = await st();
    if (s.mode !== 'play' || s.round >= 5 || (VIDEO && fr >= 1260)) break;
    await p.evaluate((r) => { window.__hold = r === 1 ? 15 : 12; }, s.round);
    if (VIDEO && s.ph === 'repair' && (s.round === 3 || s.round === 4) && (got['rv' + s.round] = (got['rv' + s.round] || 0) + 6) < 300 && await p.evaluate(() => window.__fort.s.ships.some(q => q.sink <= 0 && q.x > 0 && q.x < 14))) { await grab(6); prev = s.ev; continue; } // survivors patrolling during the first rebuild
    if (s.ph !== 'battle') { await skip(10); prev = s.ev; continue; }
    if (VIDEO) { await grab(6); continue; }
    await skip(3);
    const pv = prev, d = k => (s.ev[k] || 0) - (pv[k] || 0); prev = s.ev;
    if (s.round === 1 && s.bt > 4 && !got.sail) { got.sail = 1; await shot('boats-sailing'); }
    if (s.turning && (got.turn || 0) < 2 && s.bt - (got.tt || -9) > 3) { got.turn = (got.turn || 0) + 1; got.tt = s.bt; await shot('boat-turning-about'); }
    if (d('shipfire') > 0 && !got['fire' + s.round] && s.bt > 2) { got['fire' + s.round] = 1; await shot(s.round === 1 ? 'boat-firing' : 'ironclad-firing'); }
    if (d('shiphit') > 0 && !got.hit) { got.hit = 1; await skip(1); await shot('boat-hit'); }
    if (d('sunk') > 0 && (got.sink || 0) < 2) { got.sink = (got.sink || 0) + 1; await skip(25); await shot('boat-sinking'); await skip(45); await shot('wreck-slick'); }
    if (s.round === 4 && s.bt > 3.5 && !got.iron) { got.iron = 1; await shot('ironclads-and-raft'); }
    if (d('raftsunk') > 0 && !got.raft) { got.raft = 1; await skip(10); await shot('raft-sunk'); }
  }
  const fin = await st();
  console.log('done: round', fin.round, 'events', JSON.stringify(fin.ev));
  if (VIDEO) {
    const out = path.join(OUT, 'river-' + VW + '.webm');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', FR + '/%05d.jpg', '-c:v', 'libvpx-vp9', '-crf', '33', '-b:v', '0', '-deadline', 'good', '-cpu-used', '5', '-row-mt', '1', '-pix_fmt', 'yuv420p', out]);
    console.log('video', out, fr, 'frames', (fr / 30).toFixed(1) + ' s');
  }
  console.log('errors:', errs.length ? errs.slice(0, 10) : 'none');
  await b.close();
})();

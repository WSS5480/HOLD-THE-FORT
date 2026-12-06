// node cap.js shots [w h]  -> shots/fort-<w>-NN-<name>.png (DPR 2): a scripted player goes title -> how to play -> pick ->
//                              cannons -> battle -> rebuild ... through round 4+, score sheet, game over. All input is touch
//                              gestures through the real handlers (tap / hold / drag), not engine calls.
// node cap.js video [w h]  -> shots/fort-highlight-<w>.webm (~60 s, 30 fps, frame-stepped so it is smooth on a slow box)
// Serves dist/ through Playwright routing. Run `node build.js` first.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const mode = process.argv[2] || 'shots', num = process.argv.slice(3).filter(a => /^\d+$/.test(a));
const VW = +num[0] || 390, VH = +num[1] || 844, VIDEO = mode === 'video';
const OUT = path.join(__dirname, 'shots'); fs.mkdirSync(OUT, { recursive: true });
const ROOT = path.join(__dirname, 'dist');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
(async () => {
  const b = await chromium.launch({ args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: VIDEO ? 1 : 2, hasTouch: true });
  await ctx.route('http://fort.local/**', r => { let u = new URL(r.request().url()).pathname; if (u.endsWith('/')) u += 'index.html'; const f = path.join(ROOT, decodeURIComponent(u)); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: 'nf' }); r.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' } }); });
  const p = await ctx.newPage();
  const errs = []; p.on('crash', () => console.log('PAGE CRASHED')); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://fort.local/?seed=' + (process.env.SEED || 12));
  await p.waitForFunction(() => window.__fort && window.__fort.mode() === 'title', null, { timeout: 30000 });
  const FR = '/tmp/fort-frames'; let fr = 0, sn = 0, rec = true;
  if (VIDEO) { fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR); }
  // advance n frames at 30 fps; in video mode grab each one (or skip ahead without grabbing when rec is off)
  const adv = async (n) => {
    if (!VIDEO || !rec) return p.evaluate(n => window.__fort.advance(n, 0, true), n);
    while (n > 0) { const k = Math.min(n, 15); n -= k; const imgs = await p.evaluate(k => window.__fort.grab(k, 0.86), k); imgs.forEach(d => fs.writeFileSync(FR + '/' + String(fr++).padStart(5, '0') + '.jpg', Buffer.from(d.split(',')[1], 'base64'))); }
  };
  const shot = async (name) => { if (VIDEO) return; await p.screenshot({ path: path.join(OUT, 'fort-' + VW + '-' + String(++sn).padStart(2, '0') + '-' + name + '.png') }); console.log('shot', name); };
  const ev = (k) => p.evaluate(k => window.__fort.evc()[k] || 0, k);
  const st = () => p.evaluate(() => { const s = window.__fort.s; return { ph: s.phase, round: s.round, left: s.left, score: s.score, over: s.over, mode: window.__fort.mode() }; });
  const ui = () => p.evaluate(() => window.__fort.ui());
  const tap = (x, y) => p.evaluate(([x, y]) => window.__fort.tap(x, y), [x, y]);
  const down = (x, y) => p.evaluate(([x, y]) => window.__fort.down(x, y), [x, y]);
  const move = (x, y) => p.evaluate(([x, y]) => window.__fort.move(x, y), [x, y]);
  const up = (x, y) => p.evaluate(([x, y]) => window.__fort.up(x, y), [x, y]);
  const cell = (c, r) => p.evaluate(([c, r]) => window.__fort.cellXY(c, r), [c, r]);
  const press = async (name) => { const u = await ui(); if (!u[name]) { console.log('no button', name, Object.keys(u)); return false; } await tap(u[name].x, u[name].y); return true; };

  // ---- title + how to play
  await adv(VIDEO ? 100 : 160); await shot('title');
  if (!VIDEO) {
    await press('how'); await adv(45); await shot('howto-build'); await adv(57); await shot('howto-build-closed');
    await adv(96 + 100); await shot('howto-cannons'); await adv(198 - 100 + 48); await shot('howto-fire'); await adv(26); await shot('howto-fire-hit');
    await press('skip'); await adv(10);
  }
  if (VIDEO) await p.evaluate(() => { try { localStorage.setItem('fort-how', '1'); } catch (e) {} }); // the video skips the how-to
  await press('play'); await adv(20);
  // ---- pick (glowing forts) -> tap fort 0
  await adv(30); await shot('pick');
  const f0 = await cell(3, 9); await tap(f0.x, f0.y); await adv(40); await shot('ring-rises');
  let shots = { ghost: 0, aim: 0, shells: 0, sink: 0, wall: 0, drag: 0, ring: 0, raft: 0, land: 0, raiders: 0, sheet: 0, rounds: {} };
  let lastSunk = await ev('sunk'), lastWall = await ev('wall'), lastClosed = await ev('closed'), lastLand = await ev('land'), lastRaft = await ev('raft');
  let guard = 0, giveUp = false;
  // video: a ~60 s cut. Round 1 battle, the first ring closing, round 3 with the raft, the fall; the rest is skipped
  let phKey = '', phFrames = 0;
  while (guard++ < 4000) {
    const s = await st();
    if (guard % 300 === 0) console.log('progress', JSON.stringify(s), await p.evaluate(() => [window.__fort.scene.paused, window.__fort.scene.ov]));
    if (VIDEO) {
      const k = s.round + s.ph; if (k !== phKey) { phKey = k; phFrames = fr; } const inPh = fr - phFrames;
      rec = (s.ph === 'cannons' && s.round === 1 && inPh < 90) || (s.ph === 'battle' && (s.round === 1 || s.round === 3 || (s.round === 2 && inPh < 300))) || (s.ph === 'repair' && s.round === 1 && inPh < 200);
    }
    if (s.over || s.mode === 'result' || s.mode === 'overwait') break;
    if (s.round >= (VIDEO ? 4 : 5) && s.ph === 'repair') giveUp = true; // stop rebuilding and shooting: let the fort fall to show the ending
    if (s.ph === 'pick') { const f = await cell(3, 9); await tap(f.x, f.y); await adv(10); continue; }
    if (giveUp) { if (VIDEO) rec = false; await adv(VIDEO ? 30 : 90); continue; } // fast-forward to the fall
    if (s.ph === 'cannons') {
      const left = await p.evaluate(() => window.__fort.s.cannonsLeft);
      if (left > 0) {
        const c = await p.evaluate(() => window.__fort.scene.planCannon());
        if (c) {
          const q = await cell(c[0] + 0.5, c[1] + 0.5);
          if (!shots.ghost) { // hold-and-drag placement: ghost cannon above the thumb
            const q2 = await cell(c[0] + 0.5, c[1] + 0.5 + 78 / ((await cell(0, 1)).y - (await cell(0, 0)).y));
            await down(q2.x - 30, q2.y + 30); await adv(6); await move(q2.x, q2.y); await adv(10); await shot('cannon-ghost'); shots.ghost = 1; await up(q2.x, q2.y);
          } else await tap(q.x, q.y);
          await adv(12);
          if (!shots.cannons) { shots.cannons = 1; await adv(8); await shot('cannons-placed'); }
        }
      } else await adv(15);
      continue;
    }
    if (s.ph === 'battle') {
      // pick a target: raiders first, then rafts, then a boat in view; tap it (the game leads it)
      // (the first raft is left alone so it lands and the raiders get filmed; after that they are shot like the rest)
      const letLand = !shots.land && s.round <= 4;
      const t = await p.evaluate((letLand) => { const s = window.__fort.s, sc = window.__fort.scene; const r = (s.raiders.length && (window.__landT = (window.__landT || 0) + 1) > 25 ? s.raiders[0] : null) || (letLand ? null : s.rafts.find(q => q.delay <= 0 && q.sink <= 0 && q.y > 0.4)) || s.ships.filter(q => q.sink <= 0 && q.x > 1.6 && q.x < 12.4 && !(letLand && s.rafts.some(r => r.sink <= 0 && Math.abs(r.x - q.x) < 3))).sort((a, b) => a.hp - b.hp)[0]; return r ? { x: sc.X(r.x), y: sc.Y(r.y), ready: s.cannons.some(k => k.live && k.cd <= 0) } : null; }, letLand);
      if (t && t.ready && !giveUp) {
        if (!shots.aim && s.left < 14) { // hold and drag the crosshair: lifted above the thumb, lead ring on the boat
          await down(t.x + 20, t.y + 90); for (let i = 0; i < 8; i++) { await move(t.x + 10 - i * 2, t.y + 78); await adv(2); }
          await shot('battle-aim'); shots.aim = 1; await adv(6); await up(t.x, t.y + 78);
        } else await tap(t.x, t.y);
      }
      await adv(VIDEO ? 9 : 6);
      const inAir = await p.evaluate(() => window.__fort.s.shots.length);
      if (inAir >= 3 && !shots.shells) { shots.shells = 1; await shot('battle-shells'); }
      const sk = await ev('sunk'); if (sk > lastSunk) { lastSunk = sk; if (shots.sink < 2) { shots.sink++; await adv(5); await shot('boat-sinking'); } }
      const wl = await ev('wall'); if (wl > lastWall) { lastWall = wl; if (shots.wall < 1 && s.round >= 1) { shots.wall++; await adv(2); await shot('wall-hit'); } }
      const rf = await ev('raft'); if (rf > lastRaft) { lastRaft = rf; if (!shots.raft) { shots.raft = 1; await adv(30); await shot('raft-telegraph'); } }
      const ld = await ev('land'); if (ld > lastLand) { lastLand = ld; if (!shots.land) { shots.land = 1; await adv(8); await shot('raft-landing'); await adv(40); await shot('raiders-digging'); } }
      continue;
    }
    if (s.ph === 'repair') {
      if (s.ph === 'pick') { const f = await cell(3, 9); await tap(f.x, f.y); await adv(10); continue; }
    if (giveUp) { if (VIDEO) rec = false; await adv(30); continue; }
      if (s.round === 4 && !shots.sheet) { shots.sheet = 1; await press('score'); await adv(12); await shot('score-breakdown'); await press('back'); await adv(6); }
      if (!shots.rstart) { shots.rstart = 1; await adv(14); await shot('rebuild-start'); }
      const plan = await p.evaluate(() => window.__fort.scene.planRepair());
      if (!plan) { await adv(20); continue; }
      for (let i = 0; i < plan.rot; i++) { await press('rotate'); await adv(3); }
      // drag from the tray to the spot: the piece rides 78 px above the thumb and snaps to the grid
      const sz = await p.evaluate(() => { const s = window.__fort.s; let w = 0, h = 0; s.piece.forEach(q => { w = Math.max(w, q[0] + 1); h = Math.max(h, q[1] + 1); }); return { w, h }; });
      const tgt = await cell(plan.c + sz.w / 2, plan.r + sz.h / 2), u = await ui();
      await down(u.tray.x, u.tray.y); await adv(2);
      const steps = 10; for (let i = 1; i <= steps; i++) { await move(u.tray.x + (tgt.x - u.tray.x) * i / steps, u.tray.y + (tgt.y + 78 - u.tray.y) * i / steps); await adv(VIDEO ? 2 : 1); }
      await adv(4);
      if (shots.drag < 1) { shots.drag++; await shot('rebuild-drag'); }
      await up(tgt.x, tgt.y + 78); await adv(VIDEO ? 10 : 6);
      const cl = await ev('closed'); if (cl > lastClosed) { lastClosed = cl; if (!shots.ring) { shots.ring = 1; await adv(10); await shot('ring-closing'); } }
      continue;
    }
    await adv(10);
  }
  // ---- game over -> result
  rec = true;
  for (let i = 0; i < 200; i++) { const s = await st(); if (s.mode === 'result') break; await adv(5); if (i === 6) await shot('fort-falls'); }
  await adv(30); await shot('game-over');
  if (!VIDEO) { await press('details'); await adv(10); await shot('result-details'); await press('back'); await adv(6); }
  await adv(VIDEO ? 60 : 1);
  const fin = await st();
  console.log('end: round', fin.round, 'score', fin.score, 'mode', fin.mode, 'events', JSON.stringify(await p.evaluate(() => window.__fort.evc())));
  if (VIDEO) {
    const out = path.join(OUT, 'fort-highlight-' + VW + '.webm');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', FR + '/%05d.jpg', '-c:v', 'libvpx-vp9', '-crf', '34', '-b:v', '0', '-deadline', 'good', '-cpu-used', '5', '-row-mt', '1', '-pix_fmt', 'yuv420p', out]);
    console.log('video', out, fr, 'frames', (fr / 30).toFixed(1) + ' s');
  }
  console.log('errors:', errs.length ? errs.slice(0, 10) : 'none');
  await b.close();
})();

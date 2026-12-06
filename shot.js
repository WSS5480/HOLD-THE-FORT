const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file:///home/claude/fort/dist/index.html'); await p.waitForTimeout(900); await p.screenshot({ path: 'f1-home.png' });
  await p.click('#bPlay'); await p.waitForTimeout(700); await p.screenshot({ path: 'f2-pick.png' });
  const bx = await p.locator('#cv').boundingBox(); const cell = (c, r) => [bx.x + bx.width * (c + 0.5) / 14, bx.y + bx.height * (r + 0.5) / 20];
  await p.mouse.click(...cell(6.5, 15.5)); await p.waitForTimeout(500);
  for (const q of [[5, 14], [8, 14], [5, 17]]) { await p.mouse.click(...cell(...q)); await p.waitForTimeout(200); }
  await p.screenshot({ path: 'f3-cannons.png' });
  await p.waitForTimeout(1800);
  for (let i = 0; i < 16; i++) { const s = await p.evaluate(() => { const S = window.__fort.state(); const sp = S.ships.find(q => q.sink <= 0 && q.x > 1 && q.x < 13); return S.phase === 'battle' && sp ? [sp.x + sp.vx * 1.0, sp.y] : null; }); if (s) await p.mouse.click(bx.x + bx.width * s[0] / 14, bx.y + bx.height * s[1] / 20); await p.waitForTimeout(900); if (i === 6) await p.screenshot({ path: 'f4-battle.png' }); }
  for (let i = 0; i < 30; i++) { const ph = await p.evaluate(() => window.__fort.state().phase); if (ph === 'repair') break; await p.waitForTimeout(500); }
  await p.waitForTimeout(600); await p.mouse.move(...cell(9, 11)); await p.mouse.down(); await p.mouse.move(...cell(10, 12), { steps: 4 }); await p.mouse.up();
  await p.screenshot({ path: 'f5-repair.png' }); await p.click('#ctl button.go'); await p.waitForTimeout(300); await p.screenshot({ path: 'f6-placed.png' });
  console.log('state', await p.evaluate(() => { const S = window.__fort.state(); return [S.phase, S.round, S.score, S.sunk, S.walls.reduce((a, b) => a + b, 0)].join(' '); }));
  console.log('errors:', errs.length ? errs : 'none'); await b.close();
})();

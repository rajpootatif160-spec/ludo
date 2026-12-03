import { chromium } from 'playwright'; import fs from 'fs';
const URL = process.env.URL || 'http://localhost:4190/', D = '/workspace/ludo-shots/v2/'; fs.mkdirSync(D, { recursive: true });
const b = await chromium.launch();
async function game(p, opts) {
  await p.goto(URL); await p.waitForSelector('#mAI');
  if (opts.menu) await p.waitForTimeout(1200), await p.screenshot({ path: D + opts.menu });
  await p.click('#mAI'); await p.click('#go'); await p.waitForSelector('#cv'); await p.evaluate(() => __ludo.setSpeed(0.25));
  let turns = 0;
  for (let i = 0; i < 1500; i++) {
    const st = await p.evaluate(() => { const g = __ludo.game(), s = g.shown; return { mine: g.mine.has(s.turn), ph: s.phase, pend: g.pending, n: s.tokens[0].filter((x) => x > 0 && x < 57).length }; });
    if (st.mine && !st.pend && st.ph === 'roll') { if (turns >= 14 && st.n >= 2 && !opts.diceDone) { await p.evaluate(() => __ludo.setSpeed(1)); await p.click('.pcard.turn .diceholder', { force: true }); await p.waitForTimeout(330); await p.screenshot({ path: D + opts.dice }); opts.diceDone = true; await p.waitForTimeout(1500); await p.evaluate(() => __ludo.setSpeed(0.25)); } else { await p.click('.pcard.turn .diceholder', { force: true }); turns++; } }
    else if (st.mine && !st.pend && st.ph === 'move') { const pos = await p.evaluate(() => __ludo.legalPositions()); if (turns >= 14 && st.n >= 2 && pos.length >= 2 && opts.diceDone) { await p.waitForTimeout(500); await p.screenshot({ path: D + opts.game }); return; } if (pos.length) await p.mouse.click(pos[0].x, pos[0].y); }
    await p.waitForTimeout(100);
  }
}
const dctx = await b.newContext({ viewport: { width: 1440, height: 860 } }); await game(await dctx.newPage(), { menu: '01-menu-desktop.png', dice: '03-dice-mid-roll.png', game: '02-game-desktop.png' });
const wctx = await b.newContext({ viewport: { width: 1200, height: 800 } }); const wp = await wctx.newPage(); await wp.goto(URL); await wp.waitForSelector('#mAI');
await wp.evaluate(() => __ludo.startAuto(4, true)); await wp.waitForSelector('#win', { timeout: 90000 }); await wp.waitForTimeout(900); await wp.screenshot({ path: D + '05-win.png' });
await b.close(); console.log(fs.readdirSync(D).join('\n'));

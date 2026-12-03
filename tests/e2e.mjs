// Headless end-to-end test. URL=<site> node tests/e2e.mjs   (screenshots -> SHOTS)
import { chromium } from 'playwright';
import fs from 'fs';
const URL = process.env.URL || 'http://localhost:4173/';
const SHOTS = process.env.SHOTS || '/workspace/ludo-shots/';
const ONLY = process.env.ONLY || ''; // 'live' = just load menu + screenshot
fs.mkdirSync(SHOTS, { recursive: true });
const log = (...a) => console.log('[e2e]', ...a);
const errs = []; let fails = 0;
const ok = (n, c, x = '') => { if (!c) fails++; log(c ? 'PASS' : 'FAIL', n, x); };
const b = await chromium.launch();
const watch = (p, tag) => { p.on('pageerror', (e) => errs.push(tag + ': ' + e)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errs.push(tag + ' console: ' + m.text()); }); };

if (ONLY === 'live') {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 800 } }); const p = await ctx.newPage(); watch(p, 'live');
  const r = await p.goto(URL, { waitUntil: 'networkidle' }); await p.waitForSelector('#mAI');
  await p.screenshot({ path: SHOTS + 'live-menu.png' });
  ok('live HTTP status 200', r.status() === 200, String(r.status())); ok('live menu visible', await p.isVisible('.hero'));
  ok('no console errors on live site', errs.length === 0, JSON.stringify(errs));
  await b.close(); process.exit(fails ? 1 : 0);
}

/* 0. bonus-turn / dice-never-stuck test with REAL clicks and forced dice */
if (!ONLY || ONLY === 'bonus') {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 820 } }); const p = await ctx.newPage(); watch(p, 'bonus');
  const ready = (ms = 30000) => p.waitForFunction(() => { const g = __ludo.game(); const s = g.shown; return !g.pending && g.mine.has(s.turn) && s.phase === 'roll' && document.querySelector('.pcard.turn .diceholder')?.classList.contains('ready'); }, null, { timeout: ms });
  const info = () => p.evaluate(() => { const s = __ludo.state(); return { turn: s.turn, phase: s.phase, sixes: s.sixes, dice: s.dice, red: s.tokens[0], status: document.querySelector('.pcard.turn .ph')?.textContent }; });
  await p.goto(URL); await p.waitForSelector('#mAI'); await p.click('#mAI'); await p.click('#go'); await p.waitForSelector('#cv');
  await p.evaluate(() => { __ludo.setSpeed(0.2); __ludo.force([6, 6, 6]); });
  await ready(); await p.click('.pcard.turn .diceholder', { force: true });                          // roll #1 = 6 (all in base -> auto move)
  await ready(); const a1 = await info();
  ok('after a 6 + move, dice is clickable again and says "Roll again!"', a1.turn === 0 && a1.red.includes(1) && /Roll again/.test(a1.status), JSON.stringify(a1));
  await p.click('.pcard.turn .diceholder', { force: true });                                          // roll #2 = 6 -> choose a token
  await p.waitForFunction(() => { const g = __ludo.game(); return !g.pending && g.shown.phase === 'move'; }, null, { timeout: 15000 });
  const pos = await p.evaluate(() => __ludo.legalPositions()); await p.mouse.click(pos[0].x, pos[0].y);
  await ready(); const a2 = await info();
  ok('after a second 6 + move, dice ready again (sixes=2, "Roll again!")', a2.turn === 0 && a2.sixes === 2 && /Roll again/.test(a2.status), JSON.stringify(a2));
  await p.click('.pcard.turn .diceholder', { force: true });                                          // roll #3 = 6 -> forfeits
  await p.waitForFunction(() => __ludo.state().turn !== 0, null, { timeout: 15000 });
  ok('three sixes in a row forfeit the turn (turn passed to bots)', true);
  await ready(60000); const a3 = await info();
  ok('dice becomes clickable again on the next human turn after triple six', a3.turn === 0 && a3.phase === 'roll', JSON.stringify(a3));
  // no valid move: fresh game, forced 3 with everything in base
  await p.reload(); await p.waitForSelector('#mAI'); await p.click('#mAI'); await p.click('#go'); await p.waitForSelector('#cv');
  await p.evaluate(() => { __ludo.setSpeed(0.2); __ludo.force([3]); });
  await ready(); await p.click('.pcard.turn .diceholder', { force: true });
  await p.waitForFunction(() => __ludo.state().turn !== 0, null, { timeout: 15000 }); await ready(60000);
  ok('no-valid-move roll passes the turn and dice recovers', (await info()).turn === 0);
  await ctx.close();
}
/* 1. menu + AI game full run */
if (!ONLY) {
  const ctx = await b.newContext({ viewport: { width: 1000, height: 820 } }); const p = await ctx.newPage(); watch(p, 'ai');
  await p.goto(URL, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#mAI');
  await p.screenshot({ path: SHOTS + '01-menu.png' });
  await p.click('#mAI'); await p.screenshot({ path: SHOTS + '02-setup-ai.png' });
  await p.click('#go'); await p.waitForSelector('#cv'); await p.evaluate(() => __ludo.setSpeed(0.2));
  // play as human with real clicks
  let turns = 0;
  for (let i = 0; i < 900 && turns < 40; i++) {
    const st = await p.evaluate(() => { const g = __ludo.game(); const s = g.shown; return { mine: g.mine.has(s.turn), ph: s.phase, pend: g.pending, over: s.over }; });
    if (st.mine && !st.pend && st.ph === 'roll') { await p.click('.pcard.turn .diceholder', { force: true }); turns++; if (turns === 18) { await p.waitForTimeout(1200); await p.screenshot({ path: SHOTS + '03-gameplay-desktop.png' }); } }
    else if (st.mine && !st.pend && st.ph === 'move') { const pos = await p.evaluate(() => __ludo.legalPositions()); if (pos.length) await p.mouse.click(pos[0].x, pos[0].y); }
    await p.waitForTimeout(120);
  }
  const mv = await p.evaluate(() => __ludo.state().moves);
  ok('human played real clicks (dice+token taps) and game progressed', turns >= 20 && mv > 40, `human rolls=${turns}, total rolls=${mv}`);
  // mobile screenshot
  const mctx = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); const mp = await mctx.newPage(); watch(mp, 'mobile');
  await mp.goto(URL); await mp.evaluate(() => __ludo.startAuto(4, false)); await mp.waitForTimeout(9000); await mp.screenshot({ path: SHOTS + '04-gameplay-mobile.png' }); await mctx.close();
  await ctx.close();
}
/* 2. AI vs AI full game to completion */
if (!ONLY) {
  const ctx = await b.newContext({ viewport: { width: 900, height: 800 } }); const p = await ctx.newPage(); watch(p, 'auto');
  await p.goto(URL); await p.waitForSelector('#mAI');
  await p.evaluate(() => __ludo.startAuto(4, true));
  await p.waitForSelector('#win', { timeout: 90000 });
  const r = await p.evaluate(() => ({ rank: __ludo.state().rank, over: __ludo.state().over, rolls: __ludo.state().moves, txt: document.querySelector('#win h2').textContent }));
  ok('AI-vs-AI full game finished with winner', r.over && r.rank.length === 4, JSON.stringify(r));
  await p.waitForTimeout(800); await p.screenshot({ path: SHOTS + '06-win-screen.png' });
  await ctx.close();
}
/* 3. online: two contexts via #room= link */
if (!ONLY || ONLY === 'online') {
  const c1 = await b.newContext({ viewport: { width: 900, height: 820 } }), c2 = await b.newContext({ viewport: { width: 900, height: 820 } });
  const h = await c1.newPage(), g = await c2.newPage(); watch(h, 'host'); watch(g, 'guest');
  await h.goto(URL); await h.waitForSelector('#mOnline'); await h.evaluate(() => { const s = JSON.parse(localStorage.getItem('ludo-stats-v1') || '{}'); s.name = 'Atif'; localStorage.setItem('ludo-stats-v1', JSON.stringify(s)); });
  await h.click('#mOnline'); await h.waitForFunction(() => document.querySelector('#lnk')?.value.includes('#room='), null, { timeout: 30000 });
  const lnk = await h.inputValue('#lnk'); log('room link', lnk);
  await g.goto(lnk); await h.waitForFunction(() => __ludo.lobbySeats().some((s, i) => i && s.type === 'human'), null, { timeout: 30000 });
  await h.waitForTimeout(500); await h.screenshot({ path: SHOTS + '05-online-lobby.png' }); await g.screenshot({ path: SHOTS + '05b-online-lobby-guest.png' });
  const seatsTxt = await h.textContent('#seats'); ok('host lobby shows joined guest', /joined/.test(seatsTxt), seatsTxt.replace(/\s+/g, ' '));
  await h.click('#start'); await h.waitForSelector('#cv'); await g.waitForSelector('#cv', { timeout: 20000 }); await h.evaluate(() => __ludo.setSpeed(0.15)); await g.evaluate(() => __ludo.setSpeed(0.15));
  ok('both clients in game', true);
  // host rolls via real click until a move is made; compare states
  await h.evaluate(() => __ludo.setSpeed(0.2)); await g.evaluate(() => __ludo.setSpeed(0.2));
  const snap = (p) => p.evaluate(() => { const s = __ludo.state(); return JSON.stringify({ t: s.tokens, turn: s.turn, mv: s.moves, d: s.dice }); });
  const drive = async (p) => { const st = await p.evaluate(() => { const gg = __ludo.game(); const s = gg.shown; return { mine: gg.mine.has(s.turn), ph: s.phase, pend: gg.pending }; });
    if (st.mine && !st.pend && st.ph === 'roll') await p.click('.pcard.turn .diceholder', { force: true });
    else if (st.mine && !st.pend && st.ph === 'move') { const pos = await p.evaluate(() => __ludo.legalPositions()); if (pos.length) await p.mouse.click(pos[0].x, pos[0].y); } };
  const until = async (seat) => { for (let i = 0; i < 600; i++) { await drive(h); await drive(g); await h.waitForTimeout(120); if (await h.evaluate((k) => __ludo.state().tokens[k].some((p) => p > 0), seat)) return true; } return false; };
  const moved = await until(0);
  ok('host made a move via real clicks (red token left base)', moved);
  await h.waitForTimeout(2500);
  const [a, c] = [await snap(h), await snap(g)];
  ok('guest state matches host state after host move', a === c, 'host=' + a + ' guest=' + c);
  const gm = await until(2);
  await h.waitForTimeout(2500);
  const [a2, c2s] = [await snap(h), await snap(g)];
  ok("guest's move (yellow token left base) reached host and synced back", gm && a2 === c2s, 'host=' + a2 + ' guest=' + c2s);
  await g.screenshot({ path: SHOTS + '05c-online-guest-game.png' });
  // disconnect: close guest -> host seat becomes bot
  await g.close(); await h.waitForFunction(() => __ludo.game().seats[2].type === 'bot', null, { timeout: 20000 }).catch(() => { }); await h.waitForTimeout(500);
  const seat2 = await h.evaluate(() => __ludo.game().seats[2].type); ok('guest disconnect handled: seat taken over by bot', seat2 === 'bot', seat2);
  await c1.close();
}
ok('no console/page errors across all runs', errs.length === 0, JSON.stringify(errs));
await b.close(); log(fails ? 'FAILED ' + fails : 'ALL PASSED'); process.exit(fails ? 1 : 0);

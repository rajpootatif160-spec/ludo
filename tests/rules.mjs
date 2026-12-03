import * as L from '../src/engine.js';
let pass = 0, fail = 0;
const ok = (n, c) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n); };
const g = () => L.newGame([0, 1, 2, 3]);
ok('track has 52 unique cells', new Set(L.TRACK.map((x) => x.join())).size === 52 && L.TRACK.length === 52);
ok('track is contiguous (corners step diagonally)', L.TRACK.every((c, i) => { const n = L.TRACK[(i + 1) % 52]; return Math.max(Math.abs(c[0] - n[0]), Math.abs(c[1] - n[1])) === 1; }));
{ const s = g(); L.roll(s, 3); ok('no 6 and all in base -> turn passes', s.turn === 1 && s.phase === 'roll'); }
{ const s = g(); L.roll(s, 6); ok('6 lets token leave base', L.legalMoves(s).length === 4); L.move(s, 0); ok('token on start (progress 1), extra turn after 6', s.tokens[0][0] === 1 && s.turn === 0 && s.phase === 'roll'); }
{ const s = g(); s.tokens[0][0] = 5; s.tokens[1][0] = 5 + 13 - 0; // red p5 = abs4; green needs abs 4+... place green on abs 7 -> p = 7-13+52+1=47
  s.tokens[1][0] = 47; // green abs (13+46)%52=7
  s.tokens[0][0] = 5; s.phase = 'move'; s.dice = 3; L.move(s, 0); // red abs 4+3=7
  ok('capture sends opponent home', s.tokens[1][0] === 0 && s.tokens[0][0] === 8);
  ok('capture grants extra turn', s.turn === 0 && s.phase === 'roll'); }
{ const s = g(); s.tokens[1][0] = 47 - 1; /* green abs 6 */ s.tokens[0][0] = 5; s.phase = 'move'; s.dice = 4; // red -> p9 abs 8 = star (safe)
  s.tokens[1][0] = 9 + 52 - 13 - 0 + 0; s.tokens[1][0] = ((8 - 13 + 52) % 52) + 1; // green on abs 8
  L.move(s, 0); ok('no capture on star/safe square', s.tokens[1][0] !== 0 && s.turn === 1); }
{ const s = g(); s.tokens[0][0] = 1; s.tokens[1][0] = 40; /* green abs 52%52? (13+39)=0 -> red start, safe */ s.tokens[1][0] = 40; s.phase = 'move'; s.dice = 6; s.tokens[0][1] = 0; 
  const t = L.clone(s); t.tokens[0][1] = 0; t.dice = 6; L.move(t, 1); ok('start square is safe from capture', t.tokens[1][0] === 40); }
{ const s = g(); s.tokens[0] = [55, 0, 0, 0]; s.phase = 'move'; s.dice = 3; ok('exact roll required: 55+3 illegal', !L.legalMoves(s).includes(0));
  s.dice = 2; ok('exact roll: 55+2 legal', L.legalMoves(s).includes(0)); L.move(s, 0); ok('reaching home gives extra turn', s.tokens[0][0] === 57 && s.turn === 0 && s.phase === 'roll'); }
{ const s = g(); s.tokens[0] = [30, 0, 0, 0]; L.roll(s, 6); L.move(s, 0); L.roll(s, 6); L.move(s, 0); const e = L.roll(s, 6);
  ok('three sixes in a row forfeit turn', e.some((x) => x.type === 'triple') && s.turn === 1 && s.tokens[0][0] === 42); }
{ const s = L.newGame([0, 1]); s.tokens[0] = [57, 57, 57, 56]; s.phase = 'move'; s.dice = 1; const e = L.move(s, 3);
  ok('finishing all tokens wins, game over for 2 players', s.over && s.rank[0] === 0 && s.rank[1] === 1 && e.some((x) => x.type === 'over')); }
{ const s = g(); s.tokens[0] = [57, 57, 57, 56]; s.phase = 'move'; s.dice = 1; L.move(s, 3);
  ok('4p: first finisher ranked, game continues, turn skips them', !s.over && s.rank[0] === 0 && s.turn === 1); L.nextTurn(s); L.nextTurn(s); L.nextTurn(s); ok('finished player skipped', s.turn !== 0); }
{ let games = 0, bad = 0, wins = [0, 0, 0, 0];
  for (let i = 0; i < 300; i++) { const n = 2 + (i % 3); const act = [[0, 2], [0, 1, 3], [0, 1, 2, 3]][i % 3]; const s = L.newGame(act); let guard = 0;
    while (!s.over && guard++ < 20000) { L.roll(s, 1 + Math.floor(Math.random() * 6)); if (s.phase === 'move') L.move(s, L.aiChoose(s, 1)); }
    games++; if (!s.over || s.rank.length !== act.length) bad++; else wins[s.rank[0]]++; }
  ok(`300 AI-vs-AI engine games all finish with full rankings (winners r/g/y/b ${wins})`, bad === 0); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

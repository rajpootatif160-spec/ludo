// Pure Ludo rules engine (no DOM). Colors: 0 red, 1 green, 2 yellow, 3 blue (clockwise).
export const COLORS = ['red', 'green', 'yellow', 'blue'];
export const NAMES = ['Red', 'Green', 'Yellow', 'Blue'];
export const START = [0, 13, 26, 39];
export const SAFE_ABS = new Set([0, 13, 26, 39, 8, 21, 34, 47]);
export const FINISH = 57;

// 52-square main track as [row, col] on a 15x15 grid, clockwise, index 0 = red start.
export const TRACK = (() => {
  const t = []; const add = (r, c) => t.push([r, c]);
  for (let c = 1; c <= 5; c++) add(6, c);
  for (let r = 5; r >= 0; r--) add(r, 6);
  add(0, 7); add(0, 8);
  for (let r = 1; r <= 5; r++) add(r, 8);
  for (let c = 9; c <= 14; c++) add(6, c);
  add(7, 14); add(8, 14);
  for (let c = 13; c >= 9; c--) add(8, c);
  for (let r = 9; r <= 14; r++) add(r, 8);
  add(14, 7); add(14, 6);
  for (let r = 13; r >= 9; r--) add(r, 6);
  for (let c = 5; c >= 0; c--) add(8, c);
  add(7, 0); add(6, 0);
  return t;
})();
export const HOME_COL = [
  [1, 2, 3, 4, 5].map((c) => [7, c]),
  [1, 2, 3, 4, 5].map((r) => [r, 7]),
  [13, 12, 11, 10, 9].map((c) => [7, c]),
  [13, 12, 11, 10, 9].map((r) => [r, 7]),
];
export const BASE_SPOTS = [ // [row, col] in board units (x=col, y=row), not cell indexes
  [[2, 2], [2, 4], [4, 2], [4, 4]],
  [[2, 11], [2, 13], [4, 11], [4, 13]],
  [[11, 11], [11, 13], [13, 11], [13, 13]],
  [[11, 2], [11, 4], [13, 2], [13, 4]],
];

export const absIndex = (c, p) => (p >= 1 && p <= 51 ? (c * 13 + p - 1) % 52 : -1);
/** position [row,col] in board units (cell centre) for color c at progress p */
export function cellOf(c, p, tok = 0) {
  if (p === 0) return BASE_SPOTS[c][tok];
  const q = p <= 51 ? TRACK[(c * 13 + p - 1) % 52] : p <= 56 ? HOME_COL[c][p - 52] : [7, 7];
  return [q[0] + 0.5, q[1] + 0.5];
}
export const isSafeProgress = (c, p) => p >= 1 && p <= 51 && SAFE_ABS.has(absIndex(c, p));

/** Uniform 1–6 using crypto rejection sampling (falls back to Math.random). */
export function rollDie(rng) {
  if (rng) return 1 + Math.floor(rng() * 6);
  try {
    const buf = new Uint32Array(1), max = 0x100000000 - (0x100000000 % 6);
    do { crypto.getRandomValues(buf); } while (buf[0] >= max);
    return 1 + buf[0] % 6;
  } catch { return 1 + Math.floor(Math.random() * 6); }
}

export function newGame(active, first) {
  return { active: [...active], tokens: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], turn: first ?? active[0], phase: 'roll', dice: 0, sixes: 0, rank: [], over: false, moves: 0 };
}
export const clone = (s) => JSON.parse(JSON.stringify(s));
const done = (s, c) => s.tokens[c].every((p) => p === FINISH);

export function legalMoves(s) {
  if (s.phase !== 'move') return [];
  const c = s.turn, d = s.dice, r = [];
  for (let t = 0; t < 4; t++) {
    const p = s.tokens[c][t];
    if (p === 0) { if (d === 6) r.push(t); } else if (p < FINISH && p + d <= FINISH) r.push(t);
  }
  return r;
}
export function nextTurn(s) {
  s.sixes = 0; s.phase = 'roll'; s.dice = 0;
  const n = s.active.length; let i = s.active.indexOf(s.turn);
  for (let k = 0; k < n; k++) { i = (i + 1) % n; if (!s.rank.includes(s.active[i])) { s.turn = s.active[i]; return; } }
}
/** Apply a dice value for the current player. Mutates s; returns events. */
export function roll(s, value) {
  if (s.over || s.phase !== 'roll') return [];
  const c = s.turn; const ev = [{ type: 'roll', color: c, value }];
  s.dice = value; s.moves++;
  if (value === 6) { s.sixes++; if (s.sixes >= 3) { ev.push({ type: 'triple', color: c }); nextTurn(s); return ev; } }
  s.phase = 'move';
  if (!legalMoves(s).length) { ev.push({ type: 'skip', color: c }); nextTurn(s); }
  return ev;
}
/** Move token t of the current player by the dice value. */
export function move(s, t) {
  if (s.over || s.phase !== 'move' || !legalMoves(s).includes(t)) return [];
  const c = s.turn, d = s.dice, from = s.tokens[c][t], to = from === 0 ? 1 : from + d;
  const ev = [{ type: 'move', color: c, token: t, from, to }];
  s.tokens[c][t] = to; let extra = d === 6, captured = false;
  const a = absIndex(c, to);
  if (a >= 0 && !SAFE_ABS.has(a)) {
    for (const o of s.active) if (o !== c) for (let k = 0; k < 4; k++) if (absIndex(o, s.tokens[o][k]) === a) {
      ev.push({ type: 'capture', color: o, token: k, from: s.tokens[o][k], by: c }); s.tokens[o][k] = 0; captured = true;
    }
  }
  if (captured) extra = true;
  if (to === FINISH) { extra = true; ev.push({ type: 'home', color: c, token: t }); }
  if (to === FINISH && done(s, c)) {
    s.rank.push(c); ev.push({ type: 'win', color: c, place: s.rank.length });
    const left = s.active.filter((x) => !s.rank.includes(x));
    if (left.length <= 1) { left.forEach((x) => s.rank.push(x)); s.over = true; s.phase = 'over'; ev.push({ type: 'over', rank: [...s.rank] }); return ev; }
  }
  if (d !== 6) s.sixes = 0;
  if (extra && !s.rank.includes(c)) { s.phase = 'roll'; s.dice = 0; } else nextTurn(s);
  return ev;
}

/* ---------------- AI ---------------- */
function danger(s, c, p) { // can an opponent hit color c at progress p next turn?
  const a = absIndex(c, p); if (a < 0 || SAFE_ABS.has(a)) return 0;
  let n = 0;
  for (const o of s.active) if (o !== c) for (let k = 0; k < 4; k++) {
    const q = s.tokens[o][k], b = absIndex(o, q);
    if (b >= 0) { const dist = (a - b + 52) % 52; if (dist >= 1 && dist <= 6) n++; }
  }
  return n;
}
export function aiChoose(s, level = 1, rnd = Math.random) {
  const moves = legalMoves(s); if (!moves.length) return -1;
  if (level === 0 && rnd() < 0.5) return moves[Math.floor(rnd() * moves.length)];
  const c = s.turn; let best = -1e9, pick = moves[0];
  for (const t of moves) {
    const from = s.tokens[c][t], to = from === 0 ? 1 : from + s.dice; let sc = rnd() * 3;
    const a = absIndex(c, to);
    if (a >= 0 && !SAFE_ABS.has(a)) for (const o of s.active) if (o !== c) for (let k = 0; k < 4; k++) {
      const q = s.tokens[o][k]; if (absIndex(o, q) === a) sc += 100 + q;
    }
    if (to === FINISH) sc += 80;
    if (to > 51 && from <= 51) sc += 45;
    if (from === 0) sc += 55;
    if (isSafeProgress(c, to)) sc += 22;
    const dFrom = from > 0 ? danger(s, c, from) : 0, dTo = danger(s, c, to);
    sc += dFrom * (25 + from * 0.5) - dTo * (30 + to * 0.6);
    if (level >= 1) sc += to * 0.4;
    if (sc > best) { best = sc; pick = t; }
  }
  return pick;
}

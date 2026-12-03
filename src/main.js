import Peer from 'peerjs';
import * as E from './engine.js';
import { sfx, isMuted, setMuted, unlock } from './sound.js';
import * as stats from './stats.js';

const { COLORS, NAMES } = E;
const HEX = ['#e63946', '#2bb673', '#f4c20d', '#2d7ff9'];
const DARK = ['#a3202c', '#16804e', '#b08a00', '#1a56b8'];
const LIGHT = ['#ffd6da', '#c9f2dd', '#fdf0b5', '#cfe3ff'];
const app = document.getElementById('app');
const $ = (s) => document.querySelector(s);
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const rid = () => Math.random().toString(36).slice(2, 8);
let SPEED = 1; // test hook: tiny value = near-instant animations
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms * SPEED)));
const toast = (m, ms = 2200) => { const t = h(`<div class="toast">${m}</div>`); document.body.append(t); setTimeout(() => t.remove(), ms); };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let G = null; // current game
let net = null; // network session
let timers = [];
const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };

/* ---------------------------------------------------------------- chrome */
function topbar(showBack) {
  const t = h(`<div class="top"><div class="brand" id="brand"><i><b style="background:${HEX[0]}"></b><b style="background:${HEX[1]}"></b><b style="background:${HEX[3]}"></b><b style="background:${HEX[2]}"></b></i>Ludo Party</div>
  <div class="r">${showBack ? '<button class="icon" id="back" title="Menu">☰</button>' : ''}<button class="icon" id="mute" title="Sound">${isMuted() ? '🔇' : '🔊'}</button></div></div>`);
  t.querySelector('#brand').onclick = () => { if (!G || confirm('Leave this game?')) goHome(); };
  const b = t.querySelector('#back'); if (b) b.onclick = () => { if (confirm('Leave this game?')) goHome(); };
  t.querySelector('#mute').onclick = (e) => { setMuted(!isMuted()); e.currentTarget.textContent = isMuted() ? '🔇' : '🔊'; unlock(); };
  return t;
}
function teardown() {
  timers.forEach(clearTimeout); timers = [];
  if (net) { try { net.peer?.destroy(); } catch { } net = null; }
  G = null; document.querySelectorAll('.overlay,.confetti').forEach((e) => e.remove());
  if (raf) cancelAnimationFrame(raf); raf = 0;
}
function goHome() {
  teardown(); history.replaceState(null, '', location.pathname + location.search);
  app.replaceChildren(topbar());
  const p = stats.load();
  app.append(h(`<div class="home"><h1 class="hero"><span>L</span><span>u</span><span>d</span><span>o</span></h1><p class="sub">Roll. Race. Capture. Play bots or friends.</p>
  <div class="card"><button class="btn" id="mAI">🤖 Play vs Computer</button><button class="btn g" id="mLocal">👥 Pass &amp; Play</button><button class="btn o" id="mOnline">🔗 Play with Friends</button><button class="btn sec" id="mStats">🏆 My Stats</button>
  <div class="lbl">Your name</div><input class="txt" id="pname" maxlength="14" value="${esc(p.name)}"></div></div>`));
  const nm = $('#pname'); nm.onchange = () => { const s = stats.load(); s.name = (nm.value.trim() || 'Player').slice(0, 14); stats.save(s); };
  $('#mAI').onclick = () => { unlock(); setupAI(); };
  $('#mLocal').onclick = () => { unlock(); setupLocal(); };
  $('#mOnline').onclick = () => { unlock(); hostRoom(); };
  $('#mStats').onclick = showStats;
}
const myName = () => stats.load().name || 'Player';

function showStats() {
  const s = stats.load(); const pct = s.games ? Math.round((s.wins / Math.max(1, s.modes.ai.games + s.modes.online.games)) * 100) : 0;
  const o = h(`<div class="overlay"><div class="modal"><h2>🏆 My Stats</h2>
  <div class="stat"><span>Games played</span><b>${s.games}</b></div><div class="stat"><span>Wins (vs bots + online)</span><b>${s.wins}</b></div><div class="stat"><span>Win rate</span><b>${pct}%</b></div>
  <div class="stat"><span>vs Computer</span><b>${s.modes.ai.wins} / ${s.modes.ai.games}</b></div><div class="stat"><span>Online</span><b>${s.modes.online.wins} / ${s.modes.online.games}</b></div>
  <div class="stat"><span>Pass &amp; Play games</span><b>${s.modes.local.games}</b></div>
  <div class="stat"><span>Finishes 🥇 🥈 🥉 4th</span><b>${s.places.join(' · ')}</b></div>
  <div class="stat"><span>Pass &amp; Play wins R/G/Y/B</span><b>${s.localWins.join(' · ')}</b></div>
  <button class="btn sec" id="x" style="margin-top:16px;margin-bottom:0">Close</button></div></div>`);
  document.body.append(o); o.querySelector('#x').onclick = () => o.remove(); o.onclick = (e) => { if (e.target === o) o.remove(); };
}

/* ---------------------------------------------------------------- setup screens */
function seg(id, opts, sel) { return `<div class="seg" id="${id}">${opts.map(([v, l]) => `<button data-v="${v}" class="${v == sel ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
function bindSeg(id, onc) { document.querySelectorAll(`#${id} button`).forEach((b) => b.onclick = () => { document.querySelectorAll(`#${id} button`).forEach((x) => x.classList.remove('on')); b.classList.add('on'); onc(b.dataset.v); sfx.click(); }); }
function setupAI() {
  teardown(); app.replaceChildren(topbar());
  let color = 0, n = 4, lvl = 1;
  app.append(h(`<div class="home"><div class="card"><h2 style="margin:0 0 4px">Play vs Computer</h2>
  <div class="lbl">Your color</div><div class="seg colors" id="sc">${[0, 1, 2, 3].map((c) => `<button data-v="${c}" style="background:${HEX[c]}" class="${c === 0 ? 'on' : ''}"></button>`).join('')}</div>
  <div class="lbl">Players</div>${seg('sn', [[2, '2'], [3, '3'], [4, '4']], 4)}
  <div class="lbl">Bot level</div>${seg('sl', [[0, 'Easy'], [1, 'Smart']], 1)}
  <button class="btn" id="go" style="margin-top:20px">Start game</button><button class="btn sec" id="bk" style="margin-bottom:0">Back</button></div></div>`));
  bindSeg('sc', (v) => color = +v); bindSeg('sn', (v) => n = +v); bindSeg('sl', (v) => lvl = +v);
  $('#bk').onclick = goHome;
  $('#go').onclick = () => {
    const order = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] }[n].map((o) => (o + color) % 4).sort((a, b) => a - b);
    const full = n === 3 ? [color, (color + 1) % 4, (color + 3) % 4].sort((a, b) => a - b) : order;
    const seats = [0, 1, 2, 3].map((c) => full.includes(c) ? (c === color ? { type: 'human', name: myName() } : { type: 'bot', name: 'Bot ' + NAMES[c] }) : { type: 'none' });
    startGame({ mode: 'ai', seats, mine: [color], level: lvl });
  };
}
function setupLocal() {
  teardown(); app.replaceChildren(topbar()); let n = 2;
  app.append(h(`<div class="home"><div class="card"><h2 style="margin:0 0 4px">Pass &amp; Play</h2><p class="net" style="text-align:left">Share one device. Players take turns in color order.</p>
  <div class="lbl">Players</div>${seg('sn', [[2, '2'], [3, '3'], [4, '4']], 2)}
  <button class="btn g" id="go" style="margin-top:20px">Start game</button><button class="btn sec" id="bk" style="margin-bottom:0">Back</button></div></div>`));
  bindSeg('sn', (v) => n = +v); $('#bk').onclick = goHome;
  $('#go').onclick = () => {
    const act = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] }[n];
    const seats = [0, 1, 2, 3].map((c) => act.includes(c) ? { type: 'human', name: NAMES[c] } : { type: 'none' });
    startGame({ mode: 'local', seats, mine: act });
  };
}

/* ---------------------------------------------------------------- game core */
const isAuth = () => G && G.role !== 'guest';
function startGame({ mode, seats, mine, level = 1, role = null, state = null, you = null }) {
  teardown0();
  const active = seats.map((s, i) => s.type !== 'none' ? i : -1).filter((i) => i >= 0);
  const st = state || E.newGame(active);
  G = { mode, seats, mine: new Set(mine), level, role, state: st, shown: E.clone(st), disp: E.clone(st.tokens), ov: new Map(), pending: 0, chain: Promise.resolve(), diceVal: 0, rot: [0, 0], recorded: false, you, ended: false, flash: [] };
  if (net) G.net = net;
  buildGameUI(); startRender(); refreshUI(); drive();
}
function teardown0() { timers.forEach(clearTimeout); timers = []; if (raf) cancelAnimationFrame(raf); raf = 0; document.querySelectorAll('.overlay,.confetti').forEach((e) => e.remove()); }

function authApply(action) {
  const g = G; if (!g || g.state.over) return false; const s = g.state;
  if (action.t === 'roll') { if (s.phase !== 'roll') return false; const v = 1 + Math.floor(Math.random() * 6); publish(E.roll(s, v)); return true; }
  if (action.t === 'move') { if (s.phase !== 'move') return false; const ev = E.move(s, action.tok); if (!ev.length) return false; publish(ev); return true; }
  return false;
}
function publish(ev) {
  const st = E.clone(G.state);
  if (G.role === 'host') broadcast({ t: 'upd', state: st, ev, seats: pubSeats(G.seats) });
  enqueue(ev, st);
}
function enqueue(ev, st) {
  const g = G; g.pending++; g.state = g.role === 'guest' ? st : g.state; g.latest = st;
  g.chain = g.chain.then(() => play(g, ev, st)).catch(() => { }).then(() => { g.pending--; if (G === g) { refreshUI(); if (isAuth()) drive(); } });
}
function act(a) { // user action from this client
  if (!G || G.ended) return; unlock();
  if (G.role === 'guest') { if (net?.conn?.open) net.conn.send({ t: 'act', a }); return; }
  if (G.pending) return; authApply(a);
}
function drive() {
  const g = G; if (!g || g.pending || g.ended || !isAuth()) return;
  const s = g.state; if (s.over) return;
  clearTimeout(g.driveT);
  const seat = g.seats[s.turn];
  if (seat.type === 'bot') {
    g.driveT = later(() => {
      if (G !== g || g.pending) return;
      if (s.phase === 'roll') authApply({ t: 'roll' }); else authApply({ t: 'move', tok: E.aiChoose(s, g.level) });
    }, s.phase === 'roll' ? 750 * SPEED : 550 * SPEED);
  }
}

/* ---------------------------------------------------------------- animation of events */
async function play(g, ev, st) {
  const chk = () => { if (G !== g) throw new Error('left'); };
  for (const e of ev) {
    chk();
    if (e.type === 'roll') { g.shown = { ...g.shown, turn: e.color }; refreshUI(true); await rollDice(g, e.value); if (e.value === 6) sfx.six(); }
    else if (e.type === 'move') {
      const path = e.from === 0 ? [1] : Array.from({ length: e.to - e.from }, (_, i) => e.from + 1 + i);
      let prev = E.cellOf(e.color, e.from, e.token); const key = e.color * 4 + e.token;
      for (const p of path) { const nx = E.cellOf(e.color, p, e.token); await hop(g, key, prev, nx, e.from === 0 ? 260 : 170); chk(); prev = nx; }
      g.ov.delete(key); g.disp[e.color][e.token] = e.to;
    } else if (e.type === 'capture') {
      sfx.capture(); g.flash.push({ pos: E.cellOf(e.by, g.disp[e.by][0] ? 1 : 1), t: performance.now(), c: e.color });
      const key = e.color * 4 + e.token; await hop(g, key, E.cellOf(e.color, e.from), E.cellOf(e.color, 0, e.token), 420, true); g.ov.delete(key); g.disp[e.color][e.token] = 0;
    } else if (e.type === 'home') { sfx.home(); await sleep(350); }
    else if (e.type === 'triple') { toast(`${NAMES[e.color]} rolled three 6s in a row. Turn lost!`); await sleep(900); }
    else if (e.type === 'skip') { await sleep(550); }
    else if (e.type === 'win') { sfx.win(); toast(`${NAMES[e.color]} finished ${['1st 🥇', '2nd 🥈', '3rd 🥉', '4th'][e.place - 1]}!`, 2600); await sleep(600); }
    else if (e.type === 'over') { g.disp = E.clone(st.tokens); g.shown = E.clone(st); g.ended = true; await sleep(500); chk(); showWin(g, e.rank); }
  }
  chk(); g.disp = E.clone(st.tokens); g.ov.clear(); g.shown = E.clone(st);
}
function hop(g, key, a, b, ms, slide) {
  ms *= SPEED; if (!slide) sfx.move();
  return new Promise((res) => {
    if (ms < 8) { g.ov.set(key, { x: b[1], y: b[0], z: 0 }); return res(); }
    const t0 = performance.now(); const step = (now) => {
      if (G !== g) return res(); const k = Math.min(1, (now - t0) / ms), e = slide ? k * k * (3 - 2 * k) : k;
      g.ov.set(key, { x: a[1] + (b[1] - a[1]) * e, y: a[0] + (b[0] - a[0]) * e, z: slide ? Math.sin(k * Math.PI) * 0.6 : Math.sin(k * Math.PI) * 0.45 });
      if (k < 1) requestAnimationFrame(step); else res();
    }; requestAnimationFrame(step);
  });
}

/* ---------------------------------------------------------------- dice */
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const FACE = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
function diceHTML() { return `<div class="cube" id="cube">${[1, 2, 3, 4, 5, 6].map((f) => `<div class="face f${f}">${Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[f].includes(i) ? 'on' : ''}"></i>`).join('')}</div>`).join('')}</div>`; }
function setCube(v, spin) {
  const c = $('#cube'); if (!c) return; const [x, y] = FACE[v];
  if (spin) { G.rot = [G.rot[0] + 720, G.rot[1] + 720]; c.style.transition = 'transform .75s cubic-bezier(.2,.7,.2,1)'; } else c.style.transition = 'none';
  c.style.transform = `rotateX(${G.rot[0] + x}deg) rotateY(${G.rot[1] + y + (spin ? 0 : 0)}deg)`;
}
async function rollDice(g, v) {
  g.diceVal = v; sfx.dice();
  const holder = $('#dice'); if (holder) holder.style.background = 'transparent';
  if (SPEED < 0.1) { setCube(v, false); return; }
  setCube(v, true); await sleep(780);
}

/* ---------------------------------------------------------------- UI */
function buildGameUI() {
  app.replaceChildren(topbar(true));
  const act0 = G.state.active;
  app.append(h(`<div class="game"><div class="chips" id="chips"></div><div class="boardwrap"><canvas id="cv"></canvas></div>
  <div class="panel"><div class="diceholder" id="dice">${diceHTML()}</div><div class="status" id="status"></div></div></div>`));
  const cv = $('#cv'); cv.addEventListener('pointerdown', onBoardTap); $('#dice').onclick = onDiceTap;
  new ResizeObserver(() => { sizeCanvas(); }).observe($('.boardwrap')); sizeCanvas(); setCube(G.diceVal || 1, false);
}
function myTurn(s = G.shown) { return G && !G.ended && G.mine.has(s.turn) && G.seats[s.turn].type === 'human' && !G.pending; }
function onDiceTap() { if (G && myTurn() && G.shown.phase === 'roll') act({ t: 'roll' }); }
function refreshUI(rollingNow) {
  if (!G) return; const s = G.shown; const chips = $('#chips'); if (!chips) return;
  chips.innerHTML = s.active.map((c) => {
    const seat = G.seats[c]; const home = s.tokens[c].filter((p) => p === 57).length; const place = s.rank.indexOf(c);
    const you = G.mode !== 'local' && G.mine.has(c);
    return `<div class="chip ${s.turn === c && !s.over ? 'turn' : ''} ${place >= 0 ? 'fin' : ''}"><span class="dot" style="background:${HEX[c]}"></span><span class="nm">${esc(seat.name || NAMES[c])}${you ? ' (you)' : ''}</span><small>${place >= 0 ? ['🥇', '🥈', '🥉', '4th'][place] : home + '/4'}</small>${seat.type === 'bot' && G.mode !== 'ai' ? '<small>🤖</small>' : ''}</div>`;
  }).join('');
  const mine = myTurn(s); const st = $('#status'); const dice = $('#dice'); if (!st) return;
  const nm = G.seats[s.turn].name || NAMES[s.turn];
  let msg;
  if (s.over) msg = 'Game over';
  else if (G.pending || rollingNow) msg = `${nm} rolling…`;
  else if (mine && s.phase === 'roll') msg = G.mode === 'local' ? `${NAMES[s.turn]}: tap the dice!` : 'Your turn: tap the dice!';
  else if (mine && s.phase === 'move') msg = 'Tap a glowing token';
  else msg = `${nm} is playing…`;
  st.textContent = msg; st.style.color = HEX[s.turn];
  dice.classList.toggle('ready', mine && s.phase === 'roll');
  dice.style.background = `radial-gradient(circle,${HEX[s.turn]}55,transparent 70%)`;
  $('#cv').style.cursor = mine && s.phase === 'move' ? 'pointer' : 'default';
  // auto move when there is only one distinct option
  clearTimeout(G.autoT);
  if (mine && s.phase === 'move') {
    const lm = E.legalMoves(s); const uniq = new Set(lm.map((t) => s.tokens[s.turn][t]));
    if (uniq.size === 1) { const g = G; G.autoT = later(() => { if (G === g && myTurn() && g.shown.phase === 'move') act({ t: 'move', tok: lm[0] }); }, 450 * SPEED); }
  }
}
function legalPositions() { // client coords of tokens that can move (test + input helper)
  const s = G.shown; if (!myTurn(s) || s.phase !== 'move') return []; const r = $('#cv').getBoundingClientRect(), cs = r.width / 15;
  return E.legalMoves(s).map((t) => { const p = tokPos(G, s.turn, t); return { tok: t, x: r.left + p.x * cs, y: r.top + (p.y - p.z) * cs }; });
}
function onBoardTap(ev) {
  if (!G || !myTurn() || G.shown.phase !== 'move') return;
  const r = $('#cv').getBoundingClientRect(), cs = r.width / 15; const mx = (ev.clientX - r.left) / cs, my = (ev.clientY - r.top) / cs;
  let best = null, bd = 1.1;
  for (const t of E.legalMoves(G.shown)) { const p = tokPos(G, G.shown.turn, t); const d = Math.hypot(p.x - mx, p.y - my); if (d < bd) { bd = d; best = t; } }
  if (best != null) act({ t: 'move', tok: best });
}

/* ---------------------------------------------------------------- canvas rendering */
let raf = 0, boardCache = null, cvSize = 0;
function sizeCanvas() {
  const cv = $('#cv'); if (!cv) return; const w = cv.clientWidth, dpr = Math.min(2.5, window.devicePixelRatio || 1);
  cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr); cvSize = cv.width; boardCache = null;
}
function buildBoard(S) {
  const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); const u = S / 15;
  const rr = (a, b, w, hh, r) => { x.beginPath(); x.roundRect(a * u, b * u, w * u, hh * u, r * u); };
  const bg = x.createLinearGradient(0, 0, S, S); bg.addColorStop(0, '#fffaf0'); bg.addColorStop(1, '#f0e6d0'); x.fillStyle = bg; x.fillRect(0, 0, S, S);
  const corners = [[0, 0], [9, 0], [9, 9], [0, 9]]; // [col,row] for colors red, green, yellow, blue
  corners.forEach(([cx, cy], i) => {
    const g = x.createLinearGradient(cx * u, cy * u, (cx + 6) * u, (cy + 6) * u); g.addColorStop(0, HEX[i]); g.addColorStop(1, DARK[i]); x.fillStyle = g; x.fillRect(cx * u, cy * u, 6 * u, 6 * u);
    x.fillStyle = '#fffdf6'; rr(cx + 1, cy + 1, 4, 4, 0.8); x.fill(); x.fillStyle = LIGHT[i];
    E.BASE_SPOTS[i].forEach(([r, cc]) => { x.beginPath(); x.arc(cc * u, r * u, 0.62 * u, 0, 7); x.fill(); x.strokeStyle = HEX[i]; x.lineWidth = u * 0.08; x.stroke(); });
  });
  // track cells
  const cell = (r, cc, fill) => { x.fillStyle = fill; x.fillRect(cc * u, r * u, u, u); x.strokeStyle = '#8a7f6a88'; x.lineWidth = Math.max(1, u * 0.04); x.strokeRect(cc * u, r * u, u, u); };
  E.TRACK.forEach(([r, cc]) => cell(r, cc, '#fffdf6'));
  E.START.forEach((a, i) => { const [r, cc] = E.TRACK[a]; cell(r, cc, HEX[i]); });
  E.HOME_COL.forEach((col, i) => col.forEach(([r, cc]) => cell(r, cc, HEX[i])));
  // stars on safe non-start squares
  [8, 21, 34, 47].forEach((a) => { const [r, cc] = E.TRACK[a]; star(x, (cc + 0.5) * u, (r + 0.5) * u, u * 0.36, '#9a8f78'); });
  E.START.forEach((a, i) => { const [r, cc] = E.TRACK[a]; star(x, (cc + 0.5) * u, (r + 0.5) * u, u * 0.3, '#ffffffcc'); });
  // arrows into home columns (small chevrons)
  // centre
  const tri = (pts, f) => { x.fillStyle = f; x.beginPath(); pts.forEach(([a, b], k) => k ? x.lineTo(a * u, b * u) : x.moveTo(a * u, b * u)); x.closePath(); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = u * 0.05; x.stroke(); };
  tri([[6, 6], [6, 9], [7.5, 7.5]], HEX[0]); tri([[6, 6], [9, 6], [7.5, 7.5]], HEX[1]); tri([[9, 6], [9, 9], [7.5, 7.5]], HEX[2]); tri([[6, 9], [9, 9], [7.5, 7.5]], HEX[3]);
  x.strokeStyle = '#5b4f3a'; x.lineWidth = u * 0.08; x.strokeRect(0, 0, S, S);
  return c;
}
function star(x, cx, cy, R, f) { x.fillStyle = f; x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? R * 0.45 : R; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.closePath(); x.fill(); }
function tokPos(g, c, t) { // board-unit position incl. stacking offset and animation override
  const o = g.ov.get(c * 4 + t); if (o) return { x: o.x, y: o.y, z: o.z, s: 1 };
  const p = g.disp[c][t]; const [r, cc] = E.cellOf(c, p, t); let x = cc, y = r, s = 1;
  if (p > 0) {
    const mates = []; const kk = (q) => q.join(',');
    for (const oc of g.state.active) for (let k = 0; k < 4; k++) { const q = g.disp[oc][k]; if (q > 0 && !g.ov.has(oc * 4 + k) && kk(E.cellOf(oc, q)) === kk([r, cc])) mates.push(oc * 4 + k); }
    const i = mates.indexOf(c * 4 + t), n = mates.length;
    if (n > 1) { s = n > 2 ? 0.62 : 0.72; const ang = (i / n) * Math.PI * 2 + 0.6, rad = 0.22; x += Math.cos(ang) * rad; y += Math.sin(ang) * rad * 0.9; }
  }
  return { x, y, z: 0, s };
}
function startRender() { if (raf) cancelAnimationFrame(raf); const loop = (now) => { raf = requestAnimationFrame(loop); draw(now); }; raf = requestAnimationFrame(loop); }
function draw(now) {
  const g = G; const cv = $('#cv'); if (!g || !cv) return; const S = cv.width; if (!S) return; if (!boardCache || boardCache.width !== S) boardCache = buildBoard(S);
  const x = cv.getContext('2d'); x.drawImage(boardCache, 0, 0); const u = S / 15;
  const s = g.shown; const movable = myTurn(s) && s.phase === 'move' ? E.legalMoves(s) : [];
  const list = [];
  for (const c of g.state.active) for (let t = 0; t < 4; t++) { const p = tokPos(g, c, t); list.push({ c, t, ...p }); }
  list.sort((a, b) => a.y - b.y);
  // destination markers
  const pulse = 0.5 + 0.5 * Math.sin(now / 160);
  for (const t of movable) { const from = g.disp[s.turn][t], to = from === 0 ? 1 : from + s.dice; const [r, cc] = E.cellOf(s.turn, to, t); x.strokeStyle = '#fff'; x.setLineDash([u * 0.18, u * 0.14]); x.lineWidth = u * 0.1; x.beginPath(); x.arc(cc * u, r * u, u * 0.36, 0, 7); x.stroke(); x.setLineDash([]); }
  for (const k of list) {
    const R = u * 0.4 * k.s; const px = k.x * u, py = (k.y - k.z) * u;
    x.fillStyle = '#0004'; x.beginPath(); x.ellipse(k.x * u + u * 0.04, k.y * u + u * 0.2, R * 0.9, R * 0.45, 0, 0, 7); x.fill();
    const isM = k.c === s.turn && movable.includes(k.t);
    if (isM) { x.strokeStyle = `rgba(255,255,255,${0.5 + pulse * 0.5})`; x.lineWidth = u * 0.12; x.beginPath(); x.arc(px, py - u * 0.1, R + u * (0.1 + pulse * 0.08), 0, 7); x.stroke(); x.strokeStyle = HEX[k.c]; x.lineWidth = u * 0.05; x.stroke(); }
    const gr = x.createRadialGradient(px - R * 0.35, py - u * 0.1 - R * 0.4, R * 0.1, px, py - u * 0.1, R * 1.05); gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, HEX[k.c]); gr.addColorStop(1, DARK[k.c]);
    x.fillStyle = gr; x.beginPath(); x.arc(px, py - u * 0.1, R, 0, 7); x.fill(); x.strokeStyle = '#fffd'; x.lineWidth = u * 0.06; x.stroke();
    x.fillStyle = '#ffffffcc'; x.beginPath(); x.arc(px, py - u * 0.1, R * 0.38, 0, 7); x.fill(); x.strokeStyle = DARK[k.c]; x.lineWidth = u * 0.04; x.stroke();
  }
  g.flash = g.flash.filter((f) => now - f.t < 500);
}

/* ---------------------------------------------------------------- win screen */
function showWin(g, rank) {
  if (!g.recorded) { g.recorded = true; const my = g.mode === 'local' ? null : [...g.mine][0]; stats.record(g.mode, rank, my); }
  const medals = ['🥇', '🥈', '🥉', '4️⃣'];
  const iWon = g.mode !== 'local' && g.mine.has(rank[0]); const canAgain = g.role !== 'guest';
  const o = h(`<div class="overlay" id="win"><div class="modal"><div class="trophy">${iWon || g.mode === 'local' || !g.mine.size ? '🏆' : '🎲'}</div><h2>${g.mode === 'local' || !g.mine.size ? `${esc(g.seats[rank[0]].name || NAMES[rank[0]])} wins!` : iWon ? 'You win!' : `${esc(g.seats[rank[0]].name || NAMES[rank[0]])} wins`}</h2>
  ${rank.map((c, i) => `<div class="rank ${i === 0 ? 'first' : ''}"><span class="m">${medals[i]}</span><span class="dot" style="background:${HEX[c]}"></span><span>${esc(g.seats[c].name || NAMES[c])}</span></div>`).join('')}
  ${canAgain ? '<button class="btn" id="again" style="margin-top:14px">Play again</button>' : '<p class="net">Waiting for host to start a rematch…</p>'}<button class="btn sec" id="menu" style="margin-bottom:0">Menu</button></div></div>`);
  document.body.append(o); sfx.win(); if (iWon || g.mode === 'local') confetti();
  o.querySelector('#menu').onclick = goHome;
  const ag = o.querySelector('#again'); if (ag) ag.onclick = () => rematch(g);
}
function confetti() { for (let i = 0; i < 60; i++) { const e = h(`<div class="confetti" style="left:${Math.random() * 100}vw;background:${HEX[i % 4]};animation-duration:${2 + Math.random() * 2.5}s;animation-delay:${Math.random()}s"></div>`); document.body.append(e); setTimeout(() => e.remove(), 6000); } }
function rematch(g) {
  const seats = g.seats.map((s) => ({ ...s })); const st = E.newGame(seats.map((s, i) => s.type !== 'none' ? i : -1).filter((i) => i >= 0));
  if (g.role === 'host') { const gg = G; startGame({ mode: g.mode, seats, mine: [...g.mine], level: g.level, role: 'host', state: st, you: 0 }); broadcast({ t: 'start', state: st, seats: pubSeats(seats) }); void gg; }
  else startGame({ mode: g.mode, seats, mine: [...g.mine], level: g.level, state: st });
}

/* ---------------------------------------------------------------- online (PeerJS) */
const pubSeats = (seats) => seats.map((s) => ({ type: s.type, name: s.name }));
const link = (id) => location.href.split('#')[0] + '#room=' + id;
function broadcast(m) { net?.conns?.forEach((c) => { if (c?.open) { try { c.send(m); } catch { } } }); }
function sendTo(c, m) { try { if (c?.open) c.send(m); } catch { } }
function lobbyHTML(seats, you, isHost) {
  return seats.map((s, i) => `<div class="seat"><span class="dot" style="background:${HEX[i]}"></span><span class="nm">${s.type === 'open' ? '<i style="opacity:.6">Waiting for a friend…</i>' : esc(s.name)}</span><span class="tg">${i === 0 ? 'host' : s.type === 'bot' ? '🤖 bot' : s.type === 'human' ? (i === you ? 'you' : 'joined ✓') : ''}</span></div>`).join('');
}
const GUEST_ORDER = [2, 1, 3];
function hostRoom() {
  teardown(); const id = 'ludoparty-' + rid();
  net = { role: 'host', id, conns: [null, null, null, null], seats: [{ type: 'human', name: myName() }, { type: 'open' }, { type: 'open' }, { type: 'open' }], fill: true, started: false };
  app.replaceChildren(topbar());
  app.append(h(`<div class="home"><div class="card"><h2 style="margin:0 0 4px;text-align:center">🔗 Play with Friends</h2><p class="net">Send this link to your friends (up to 3). They join instantly, no sign-up.</p>
  <div class="link"><input id="lnk" readonly value="Creating link…"><button class="btn sm" id="copy" disabled>Copy</button></div>
  <button class="btn sec" id="share">Share…</button>
  <div class="lbl">Players</div><div class="seats" id="seats"></div>
  <label class="chk"><input type="checkbox" id="fill" checked> Fill empty seats with bots</label>
  <div class="net"><span class="pulse wait" id="ld"></span><span id="lobbyState">Contacting server…</span></div>
  <button class="btn g" id="start" disabled style="margin-top:10px">Start game</button><button class="btn sec" id="cancel" style="margin-bottom:0">Cancel</button></div></div>`));
  const renderSeats = () => { $('#seats').innerHTML = lobbyHTML(net.seats, 0, true); $('#start').disabled = !(net.seats.some((s, i) => i && s.type === 'human')); };
  net.renderSeats = renderSeats; renderSeats();
  $('#cancel').onclick = goHome; $('#fill').onchange = (e) => net.fill = e.target.checked;
  $('#start').onclick = hostStart;
  const peer = new Peer(id, { debug: 0 }); net.peer = peer;
  peer.on('open', () => {
    const L = link(id); $('#lnk').value = L; $('#copy').disabled = false; $('#lobbyState').textContent = 'Waiting for friends to join…'; $('#ld').className = 'pulse';
    $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(L); } catch { $('#lnk').select(); document.execCommand('copy'); } toast('Link copied!'); };
    $('#share').onclick = () => navigator.share ? navigator.share({ title: 'Play Ludo with me', url: L }).catch(() => { }) : $('#copy').click();
  });
  peer.on('connection', (c) => hostWire(c));
  peer.on('disconnected', () => { try { peer.reconnect(); } catch { } });
  peer.on('error', (e) => { if (e.type === 'unavailable-id') hostRoom(); else if (e.type !== 'peer-unavailable') { const l = $('#lobbyState'); if (l) { l.textContent = 'Connection problem: ' + e.type; $('#ld').className = 'pulse off'; } } });
}
function lobbyBroadcast() { net.conns.forEach((c, i) => { if (c) sendTo(c, { t: 'lobby', seats: pubSeats(net.seats), you: i }); }); net.renderSeats?.(); }
function hostWire(c) {
  let seat = -1;
  c.on('data', (m) => {
    if (m.t === 'hello') {
      const name = String(m.name || 'Player').slice(0, 14);
      if (net.started) { // reclaim own seat after a dropped link
        const i = net.seats.findIndex((s, k) => net.keys?.[k] && net.keys[k] === m.key && s.type === 'bot');
        if (i < 0) return sendTo(c, { t: 'full' });
        seat = i; net.conns[i] = c; net.seats[i] = { type: 'human', name: net.names[i] }; if (G) G.seats[i] = net.seats[i];
        sendTo(c, { t: 'start', state: G.state, seats: pubSeats(net.seats), you: i }); lobbyBroadcast(); toast(`${net.names[i]} is back`); if (G) refreshUI(); return;
      }
      const i = GUEST_ORDER.find((k) => net.seats[k].type === 'open'); if (i == null) return sendTo(c, { t: 'full' });
      seat = i; net.conns[i] = c; net.seats[i] = { type: 'human', name }; net.keys = net.keys || []; net.keys[i] = m.key; lobbyBroadcast();
      const l = $('#lobbyState'); if (l) l.textContent = `${name} joined!`; sfx.click();
    } else if (m.t === 'act' && net.started && G && seat >= 0 && G.state.turn === seat && G.seats[seat].type === 'human' && !G.pending) authApply(m.a);
  });
  const lost = () => {
    if (seat < 0 || net.conns[seat] !== c) return; net.conns[seat] = null; const nm = net.seats[seat].name;
    if (!net.started) { net.seats[seat] = { type: 'open' }; lobbyBroadcast(); const l = $('#lobbyState'); if (l) l.textContent = `${nm} left`; }
    else { net.names = net.names || []; net.names[seat] = nm; net.seats[seat] = { type: 'bot', name: nm + ' 🤖' }; if (G) { G.seats[seat] = net.seats[seat]; refreshUI(); drive(); } toast(`${nm} disconnected. A bot takes over.`, 3200); broadcast({ t: 'seats', seats: pubSeats(net.seats) }); }
  };
  c.on('close', lost); c.on('error', lost);
}
function hostStart() {
  if (!net || net.started) return; const seats = net.seats.map((s, i) => s.type === 'open' ? (net.fill ? { type: 'bot', name: 'Bot ' + NAMES[i] } : { type: 'none' }) : s);
  if (seats.filter((s) => s.type !== 'none').length < 2) return toast('Need at least 2 players');
  net.started = true; net.names = seats.map((s) => s.name); net.seats = seats;
  const st = E.newGame(seats.map((s, i) => s.type !== 'none' ? i : -1).filter((i) => i >= 0));
  net.conns.forEach((c, i) => c && sendTo(c, { t: 'start', state: st, seats: pubSeats(seats), you: i }));
  startGame({ mode: 'online', seats, mine: [0], role: 'host', state: st, you: 0 });
}
function joinRoom(id) {
  teardown(); const key = sessionStorage.getItem('ludo-key') || rid(); sessionStorage.setItem('ludo-key', key);
  net = { role: 'guest', id, tries: 0, key };
  app.replaceChildren(topbar());
  app.append(h(`<div class="home"><div class="card"><h2 style="margin:0 0 4px;text-align:center">🎲 Joining game…</h2><div class="seats" id="seats"></div><div class="net"><span class="pulse wait" id="ld"></span><span id="lobbyState">Connecting to your friend…</span></div><button class="btn sec" id="cancel" style="margin-bottom:0">Cancel</button></div></div>`));
  $('#cancel').onclick = goHome;
  const peer = new Peer({ debug: 0 }); net.peer = peer;
  peer.on('open', connectGuest);
  peer.on('disconnected', () => { try { peer.reconnect(); } catch { } });
  peer.on('error', (e) => {
    if (e.type === 'peer-unavailable') { net.tries++; if (net.tries > 10) setLobby('off', 'Could not find this game. The host may have closed it.'); else { setLobby('wait', G ? 'Reconnecting…' : 'Looking for the game…'); later(connectGuest, 2000); } }
    else setLobby('off', 'Connection problem: ' + e.type);
  });
}
function setLobby(st, msg) { const l = $('#lobbyState'); if (l) l.textContent = msg; const d = $('#ld'); if (d) d.className = 'pulse ' + (st === 'ok' ? '' : st); }
function connectGuest() {
  if (!net || net.role !== 'guest' || net.conn?.open) return; const c = net.peer.connect(net.id, { reliable: true }); net.conn = c;
  c.on('open', () => { net.tries = 0; c.send({ t: 'hello', name: myName(), key: net.key }); setLobby('ok', 'Connected. Waiting for the host to start…'); });
  c.on('data', guestMsg);
  const lost = () => {
    if (net?.conn !== c) return;
    if (net.hostGone) return;
    if (G && !G.ended) { showHostLeft(); } else if (!G) setLobby('off', 'Disconnected from host.');
  };
  c.on('close', lost); c.on('error', lost);
}
function showHostLeft() {
  if (document.getElementById('hostleft')) return;
  const o = h(`<div class="overlay" id="hostleft"><div class="modal"><div class="trophy">📡</div><h2>Host disconnected</h2><p class="net">The game owner left or lost connection.</p><button class="btn" id="rj">Try to reconnect</button><button class="btn sec" id="mn" style="margin-bottom:0">Menu</button></div></div>`);
  document.body.append(o); o.querySelector('#mn').onclick = goHome;
  o.querySelector('#rj').onclick = () => { o.remove(); net.tries = 0; net.conn = null; connectGuest(); toast('Reconnecting…'); later(() => { if (!net?.conn?.open) showHostLeft(); }, 6000); };
}
function guestMsg(m) {
  if (m.t === 'lobby') { net.seatsPub = m.seats; const el = $('#seats'); if (el) el.innerHTML = lobbyHTML(m.seats, m.you, false); }
  else if (m.t === 'full') { net.hostGone = true; setLobby('off', 'Sorry, this game is full or already started.'); }
  else if (m.t === 'start') {
    document.getElementById('hostleft')?.remove();
    startGame({ mode: 'online', seats: m.seats, mine: [m.you], role: 'guest', state: m.state, you: m.you });
  } else if (m.t === 'seats' && G) { G.seats = m.seats; refreshUI(); }
  else if (m.t === 'upd' && G) { G.seats = m.seats; enqueue(m.ev, m.state); }
}

/* ---------------------------------------------------------------- boot + test hooks */
window.__ludo = {
  game: () => G, state: () => G && G.state, shown: () => G && G.shown, setSpeed: (v) => { SPEED = v; }, legalPositions, net: () => net,
  startAuto(n = 4, fast = true, level = 1) { if (fast) SPEED = 0.003; const act = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] }[n]; startGame({ mode: 'ai', seats: [0, 1, 2, 3].map((c) => act.includes(c) ? { type: 'bot', name: 'Bot ' + NAMES[c] } : { type: 'none' }), mine: [], level }); },
  lobbySeats: () => net?.seats, engine: E,
};
window.addEventListener('pagehide', () => { try { net?.peer?.destroy(); } catch { } });
const m = location.hash.match(/room=([\w-]+)/);
if (m) joinRoom(m[1]); else goHome();
window.addEventListener('hashchange', () => { const mm = location.hash.match(/room=([\w-]+)/); if (mm) joinRoom(mm[1]); });

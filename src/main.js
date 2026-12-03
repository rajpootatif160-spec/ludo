import Peer from 'peerjs';
import * as E from './engine.js';
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-700.css';
import { sfx, isMuted, setMuted, isMusic, setMusic, unlock } from './sound.js';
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
  const online = !!(net && (net.role === 'host' || net.role === 'guest'));
  const t = h(`<div class="top ${showBack ? 'slim' : ''}"><div class="brand" id="brand"><i><b style="background:${HEX[0]}"></b><b style="background:${HEX[1]}"></b><b style="background:${HEX[3]}"></b><b style="background:${HEX[2]}"></b></i>Ludo Party</div>
  <div class="r">${showBack ? '<button class="icon" id="back" title="Menu">☰</button>' : ''}${online ? '<button class="icon" id="chat" title="Chat">💬<span class="badge" id="chatBadge" hidden>0</span></button><button class="icon off" id="mic" title="Microphone">🎤</button>' : ''}<button class="icon ${isMusic() ? '' : 'off'}" id="music" title="Music">🎵</button><button class="icon" id="mute" title="Sound effects">${isMuted() ? '🔇' : '🔊'}</button></div></div>`);
  t.querySelector('#brand').onclick = () => { if (!G || confirm('Leave this game?')) goHome(); };
  const b = t.querySelector('#back'); if (b) b.onclick = () => { if (confirm('Leave this game?')) goHome(); };
  t.querySelector('#mute').onclick = (e) => { unlock(); setMuted(!isMuted()); e.currentTarget.textContent = isMuted() ? '🔇' : '🔊'; sfx.click(); };
  t.querySelector('#music').onclick = (e) => { unlock(); setMusic(!isMusic()); e.currentTarget.classList.toggle('off', !isMusic()); toast(isMusic() ? 'Music on 🎵' : 'Music off', 1200); };
  if (online) {
    t.querySelector('#chat').onclick = () => { unlock(); sfx.click(); toggleChat(true); };
    t.querySelector('#mic').onclick = () => { unlock(); toggleMic(); };
    later(() => { updateChatBadge(); updateMicBtn(); }, 0);
  }
  return t;
}
function teardown() {
  timers.forEach(clearTimeout); timers = [];
  stopVoice();
  document.getElementById('chatPanel')?.remove();
  if (net) { try { net.peer?.destroy(); } catch { } net = null; }
  G = null; document.querySelectorAll('.overlay,.confetti').forEach((e) => e.remove());
  if (raf) cancelAnimationFrame(raf); raf = 0;
}
function goHome() {
  teardown(); history.replaceState(null, '', location.pathname + location.search);
  app.replaceChildren(topbar());
  const p = stats.load();
  app.append(h(`<div class="home"><span class="floaty" style="left:6%;top:8%">🎲</span><span class="floaty" style="right:7%;top:18%;animation-delay:1.5s">⭐</span><span class="floaty" style="left:12%;top:60%;animation-delay:3s">♟️</span><span class="floaty" style="right:10%;top:68%;animation-delay:2s">🎲</span>
  <h1 class="logo"><span>L</span><span>u</span><span>d</span><span>o</span></h1><p class="tag">PARTY</p>
  <div class="card"><button class="btn" id="mAI"><span class="ic">🤖</span>Play vs Computer</button><button class="btn g" id="mLocal"><span class="ic">👥</span>Pass &amp; Play</button><button class="btn o" id="mOnline"><span class="ic">🔗</span>Play with Friends</button><button class="btn sec" id="mStats"><span class="ic">🏆</span>My Stats</button>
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
  teardown(); app.replaceChildren(topbar());
  const kinds = ['human', 'none', 'human', 'none']; // default 2 humans (Red + Yellow)
  app.append(h(`<div class="home"><div class="card"><h2 style="margin:0 0 4px">Pass &amp; Play</h2><p class="net" style="text-align:left">Share one device, or mix in bots. Set each color to Human, Bot, or Off.</p>
  <div class="lbl">Quick setup</div>${seg('sn', [[2, '2 humans'], [3, '3 humans'], [4, '4 humans']], 2)}
  <div class="lbl">Seats</div><div class="seats" id="lseats"></div>
  <label class="chk"><input type="checkbox" id="fill"> Fill empty seats with bots</label>
  <button class="btn g" id="go" style="margin-top:16px">Start game</button><button class="btn sec" id="bk" style="margin-bottom:0">Back</button></div></div>`));
  const paint = () => {
    $('#lseats').innerHTML = [0, 1, 2, 3].map((c) => `<div class="seat" data-c="${c}"><span class="dot" style="background:${HEX[c]}"></span><span class="nm">${NAMES[c]}</span><div class="kseg" data-c="${c}">${[['human', 'Human'], ['bot', 'Bot'], ['none', 'Off']].map(([k, l]) => `<button type="button" data-k="${k}" class="${kinds[c] === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>`).join('');
    $('#lseats').querySelectorAll('.kseg button').forEach((b) => b.onclick = () => { kinds[+b.parentElement.dataset.c] = b.dataset.k; if (b.dataset.k !== 'none') $('#fill').checked = false; paint(); sfx.click(); });
  };
  paint();
  const applyN = (n) => { const act = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] }[+n]; for (let c = 0; c < 4; c++) kinds[c] = act.includes(c) ? 'human' : ($('#fill').checked ? 'bot' : 'none'); paint(); };
  bindSeg('sn', applyN);
  $('#fill').onchange = () => { for (let c = 0; c < 4; c++) if (kinds[c] !== 'human') kinds[c] = $('#fill').checked ? 'bot' : 'none'; paint(); };
  $('#bk').onclick = goHome;
  $('#go').onclick = () => {
    const seats = kinds.map((k, c) => k === 'human' ? { type: 'human', name: NAMES[c] } : k === 'bot' ? { type: 'bot', name: 'Bot ' + NAMES[c] } : { type: 'none' });
    const mine = seats.map((s, i) => s.type === 'human' ? i : -1).filter((i) => i >= 0);
    if (seats.filter((s) => s.type !== 'none').length < 2) return toast('Need at least 2 players');
    if (!mine.length) return toast('Need at least one human player');
    startGame({ mode: mine.length === 1 ? 'ai' : 'local', seats, mine });
  };
}

/* ---------------------------------------------------------------- game core */
const isAuth = () => G && G.role !== 'guest';
function startGame({ mode, seats, mine, level = 1, role = null, state = null, you = null }) {
  teardown0();
  const active = seats.map((s, i) => s.type !== 'none' ? i : -1).filter((i) => i >= 0);
  const st = state || E.newGame(active);
  G = { mode, seats, mine: new Set(mine), level, role, state: st, shown: E.clone(st), disp: E.clone(st.tokens), ov: new Map(), pending: 0, chain: Promise.resolve(), diceVal: 0, rot: [[0, 0], [0, 0], [0, 0], [0, 0]], last: [1, 1, 1, 1], recorded: false, you, ended: false, fx: [], bonus: false, lastProg: Date.now(), forced: [], queuedRoll: false };
  if (net) G.net = net;
  buildGameUI(); startRender(); refreshUI(); drive(); watchdog(G);
}
function teardown0() { timers.forEach(clearTimeout); timers = []; if (raf) cancelAnimationFrame(raf); raf = 0; document.querySelectorAll('.overlay,.confetti').forEach((e) => e.remove()); }

function authApply(action) {
  const g = G; if (!g || g.state.over) return false; const s = g.state;
  if (action.t === 'roll') { if (s.phase !== 'roll') return false; const v = (g.forced?.length && window.__LUDO_TEST) ? g.forced.shift() : E.rollDie(); publish(E.roll(s, v)); return true; }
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
  g.chain = g.chain.then(() => play(g, ev, st)).catch(() => { }).then(() => {
    g.pending--;
    if (G !== g) return;
    refreshUI();
    if (g.queuedRoll && g.state.phase === 'roll' && !g.state.over && g.mine.has(g.state.turn) && g.seats[g.state.turn].type === 'human') {
      g.queuedRoll = false; if (isAuth()) authApply({ t: 'roll' }); else if (net?.conn?.open) net.conn.send({ t: 'act', a: { t: 'roll' } });
    } else if (isAuth()) drive();
  });
}
function act(a) { // user action from this client
  if (!G || G.ended) return; unlock();
  if (G.pending) {
    // Player often taps the dice for a bonus roll while the token is still hopping after a 6/capture/home.
    if (a.t === 'roll' && G.state.phase === 'roll' && !G.state.over && G.mine.has(G.state.turn) && G.seats[G.state.turn].type === 'human') G.queuedRoll = true;
    return;
  }
  if (G.role === 'guest') { if (net?.conn?.open) net.conn.send({ t: 'act', a }); return; }
  authApply(a);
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
const DIR = [[-1, 0], [0, -1], [1, 0], [0, 1]];
function posOf(c, p, t) { // [row, col] in board units; finished pawns fan out inside their home triangle
  if (p === 57) { const d = DIR[c], off = (t - 1.5) * 0.36; return [7.5 + d[1] * 1.0 + (d[1] ? 0 : off), 7.5 + d[0] * 1.0 + (d[0] ? 0 : off)]; }
  return E.cellOf(c, p, t);
}
async function play(g, ev, st) {
  const chk = () => { if (G !== g) throw new Error('left'); };
  let movedColor = -1;
  for (const e of ev) {
    chk(); g.lastProg = Date.now();
    if (e.type === 'roll') { g.bonus = false; g.shown = { ...g.shown, turn: e.color, phase: 'roll' }; refreshUI(true); await rollDice(g, e.value, e.color); if (e.value === 6) sfx.six(); }
    else if (e.type === 'move') {
      movedColor = e.color;
      const path = e.from === 0 ? [1] : Array.from({ length: e.to - e.from }, (_, i) => e.from + 1 + i);
      let prev = posOf(e.color, e.from, e.token); const key = e.color * 4 + e.token;
      for (const p of path) { const nx = posOf(e.color, p, e.token); await hop(g, key, prev, nx, e.from === 0 ? 300 : 190); chk(); prev = nx; g.lastProg = Date.now(); }
      g.ov.delete(key); g.disp[e.color][e.token] = e.to;
    } else if (e.type === 'capture') {
      const at = posOf(e.color, e.from, e.token); burst(g, at[1], at[0], HEX[e.color], 30); sfx.capture();
      const key = e.color * 4 + e.token; await hop(g, key, at, E.cellOf(e.color, 0, e.token), 460, true); g.ov.delete(key); g.disp[e.color][e.token] = 0;
    } else if (e.type === 'home') { const at = posOf(e.color, 57, e.token); sparkle(g, at[1], at[0], HEX[e.color]); sfx.home(); await sleep(450); }
    else if (e.type === 'triple') { toast(`${NAMES[e.color]} rolled three 6s in a row. Turn lost!`); await sleep(900); }
    else if (e.type === 'skip') { await sleep(600); }
    else if (e.type === 'win') { sfx.win(); toast(`${NAMES[e.color]} finished ${['1st 🥇', '2nd 🥈', '3rd 🥉', '4th'][e.place - 1]}!`, 2600); await sleep(600); }
    else if (e.type === 'over') { g.disp = E.clone(st.tokens); g.shown = E.clone(st); g.ended = true; await sleep(500); chk(); showWin(g, e.rank); }
  }
  chk(); g.disp = E.clone(st.tokens); g.ov.clear(); g.shown = E.clone(st);
  g.bonus = movedColor >= 0 && !st.over && st.phase === 'roll' && st.turn === movedColor;
  if (g.bonus && g.mine.has(st.turn) && g.seats[st.turn].type === 'human') toast('Roll again! 🎲', 1400);
}
function hop(g, key, a, b, ms, slide) {
  ms *= SPEED; if (!slide) sfx.step();
  return new Promise((res) => {
    if (ms < 8) { g.ov.set(key, { x: b[1], y: b[0], z: 0, sx: 1, sy: 1 }); return res(); }
    const t0 = performance.now(); const step = (now) => {
      if (G !== g) return res(); const k = Math.min(1, (now - t0) / ms), e = slide ? k * k * (3 - 2 * k) : k;
      const arc = Math.sin(k * Math.PI), edge = Math.max(0, 1 - Math.min(k, 1 - k) / 0.16);
      const sy = slide ? 1 : 1 + 0.18 * arc - 0.2 * edge;
      g.ov.set(key, { x: a[1] + (b[1] - a[1]) * e, y: a[0] + (b[0] - a[0]) * e, z: arc * (slide ? 0.9 : 0.6), sx: 1 / sy, sy });
      if (k < 1) requestAnimationFrame(step); else res();
    }; requestAnimationFrame(step);
  });
}
function burst(g, x, y, col, n) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = 2 + Math.random() * 4; g.fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, life: 0, max: 0.6 + Math.random() * 0.5, col: i % 3 ? col : '#fff', r: 0.07 + Math.random() * 0.1, g: 9 }); }
  g.fx.push({ x, y, ring: true, life: 0, max: 0.5, col });
}
function sparkle(g, x, y, col) {
  for (let i = 0; i < 36; i++) { const a = Math.random() * 7, v = 1 + Math.random() * 3.5; g.fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, life: 0, max: 0.8 + Math.random() * 0.7, col: i % 2 ? '#ffe27a' : i % 3 ? '#fff' : col, r: 0.06 + Math.random() * 0.09, g: 4, star: true }); }
  g.fx.push({ x, y, ring: true, life: 0, max: 0.8, col: '#ffe27a' });
}
/* never let the UI get stuck: if an animation chain stalls, resync from the authoritative state */
function watchdog(g) {
  const t = setInterval(() => {
    if (G !== g) return clearInterval(t);
    if (g.pending > 0 && Date.now() - g.lastProg > 7000) {
      g.pending = 0; g.chain = Promise.resolve(); g.ov.clear(); const st = g.latest || g.state; g.disp = E.clone(st.tokens); g.shown = E.clone(st); refreshUI(); if (isAuth()) drive();
    }
  }, 1000);
}

/* ---------------------------------------------------------------- dice */
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const FACE = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
function diceHTML() { return `<div class="spin"><div class="cube" data-face="1">${[1, 2, 3, 4, 5, 6].map((f) => `<div class="face f${f}">${Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[f].includes(i) ? 'on' : ''}"></i>`).join('')}</div>`).join('')}</div></div>`; }
function faceXform(v, spinX = 0, spinY = 0) { const [x, y] = FACE[v]; return `rotateX(${spinX + x}deg) rotateY(${spinY + y}deg)`; }
function setCube(v, col) { const c = $(`#dice${col} .cube`); if (!c) return; c.style.transform = faceXform(v); c.dataset.face = String(v); }
function visibleFace(el) {
  if (!el) return 0;
  const m = new DOMMatrix(getComputedStyle(el).transform);
  // CSS: +Z towards the viewer, +Y down. Face local normals after the cube transform; pick the one pointing at the camera (max m * n · [0,0,1]).
  const faces = { 1: [0, 0, 1], 6: [0, 0, -1], 3: [1, 0, 0], 4: [-1, 0, 0], 2: [0, -1, 0], 5: [0, 1, 0] };
  let best = 0, z = -1e9;
  for (const [f, n] of Object.entries(faces)) { const t = m.transformPoint(new DOMPoint(n[0], n[1], n[2], 0)); if (t.z > z) { z = t.z; best = +f; } }
  return best;
}
async function rollDice(g, v, col) {
  g.diceVal = v; g.last[col] = v; sfx.dice(); g.lastProg = Date.now();
  const c = $(`#dice${col} .cube`), hold = $(`#dice${col}`), spin = $(`#dice${col} .spin`); if (!c) return;
  c.getAnimations().forEach((a) => a.cancel()); spin?.getAnimations().forEach((a) => a.cancel()); hold.getAnimations().forEach((a) => a.cancel());
  const fin = faceXform(v);
  c.dataset.face = String(v);
  if (SPEED < 0.1) { c.style.transform = fin; return; }
  const cur = getComputedStyle(c).transform;
  const spinX = 360 + Math.round(Math.random() * 2) * 360, spinY = 360 + Math.round(Math.random() * 2) * 360;
  const anim = c.animate([
    { transform: cur },
    { transform: `rotateX(${spinX * 0.4 + 80}deg) rotateY(${spinY * 0.35 - 50}deg) rotateZ(80deg)`, offset: 0.35 },
    { transform: `rotateX(${spinX * 0.75 - 40}deg) rotateY(${spinY * 0.7 + 110}deg) rotateZ(-55deg)`, offset: 0.7 },
    { transform: faceXform(v, spinX, spinY), offset: 0.92 },
    { transform: fin }
  ], { duration: 900, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' });
  (spin || hold).animate([{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-28px) scale(1.18)', offset: 0.3 }, { transform: 'translateY(0) scale(1)', offset: 0.55 }, { transform: 'translateY(-10px) scale(1.06)', offset: 0.75 }, { transform: 'translateY(0) scale(1)' }], { duration: 900 });
  await anim.finished.catch(() => { });
  c.style.transform = fin; anim.cancel();
  await sleep(80);
}

/* ---------------------------------------------------------------- UI */
const AV = ['🦊', '🐯', '🐼', '🦄'];
function buildGameUI() {
  app.replaceChildren(topbar(true));
  app.append(h(`<div class="arena">${[0, 1, 2, 3].map((c) => `<div class="pcard c${c} ${G.state.active.includes(c) ? '' : 'off'}" id="pc${c}" style="--c:${HEX[c]};--d:${DARK[c]}"><div class="av">${G.seats[c].type === 'bot' ? '🤖' : AV[c]}</div><span class="mico">🎤</span><div class="pi"><div class="pn"></div><div class="ph"></div><div class="pips"><i></i><i></i><i></i><i></i></div></div><div class="slot"><div class="diceholder idle" id="dice${c}" data-c="${c}">${diceHTML()}</div></div></div>`).join('')}
  <div class="boardwrap"><canvas id="cv"></canvas></div></div>`));
  $('#cv').addEventListener('pointerdown', onBoardTap);
  document.querySelectorAll('.diceholder, .pcard').forEach((el) => {
    el.addEventListener('pointerdown', onDicePointer, { passive: false });
  });
  new ResizeObserver(() => sizeCanvas()).observe($('.boardwrap')); sizeCanvas(); [0, 1, 2, 3].forEach((c) => setCube(1, c));
  if (net && (net.role === 'host' || net.role === 'guest')) { ensureChatPanel(); later(ensureVoiceMesh, 400); }
}
function myTurn(s = G.shown) { return G && !G.ended && G.mine.has(s.turn) && G.seats[s.turn].type === 'human' && !G.pending; }
function onDicePointer(ev) {
  if (ev.button && ev.button !== 0) return;
  // The card is also a roll target; don't steal token-area clicks or UI buttons.
  if (ev.target.closest('.icon, a, button, .chatPanel, .bub') && !ev.target.closest('.diceholder')) return;
  const can = G && !G.ended && (myTurn() && G.shown.phase === 'roll' || (G.pending && G.state.phase === 'roll' && G.mine.has(G.state.turn) && G.seats[G.state.turn].type === 'human'));
  if (!can) return;
  ev.preventDefault(); ev.stopPropagation();
  act({ t: 'roll' });
}
function refreshUI(rollingNow) {
  if (!G) return; const s = G.shown; if (!$('#dice0')) return; paintVoiceUi();
  const mine = myTurn(s);
  for (const c of [0, 1, 2, 3]) {
    const el = $(`#pc${c}`); if (!el || !s.active.includes(c)) continue; const seat = G.seats[c];
    const home = s.tokens[c].filter((p) => p === 57).length, place = s.rank.indexOf(c), you = G.mode !== 'local' && G.mine.has(c);
    el.classList.toggle('turn', s.turn === c && !s.over);
    el.querySelector('.pn').textContent = (seat.name || NAMES[c]) + (you ? ' (you)' : '') + (place >= 0 ? ' ' + ['🥇', '🥈', '🥉', '4th'][place] : '');
    el.querySelectorAll('.pips i').forEach((i, k) => i.classList.toggle('on', k < home));
    let msg = '';
    if (s.turn === c && !s.over && place < 0) {
      const bonus = G.bonus || (s.phase === 'roll' && s.sixes > 0);
      if (G.pending || rollingNow) msg = 'Rolling…';
      else if (mine && s.phase === 'roll') msg = bonus ? '🎲 Roll again!' : '👆 Tap the dice!';
      else if (mine && s.phase === 'move') msg = `Rolled ${s.dice} — pick a token`;
      else msg = bonus && s.phase === 'roll' ? 'Rolls again…' : 'Thinking…';
    }
    el.querySelector('.ph').textContent = msg;
  }
  for (const c of [0, 1, 2, 3]) { const d = $(`#dice${c}`); d.classList.toggle('ready', mine && s.phase === 'roll' && c === s.turn); d.classList.toggle('idle', c !== s.turn || s.over); }
  $('#cv').style.cursor = mine && s.phase === 'move' ? 'pointer' : 'default';
  clearTimeout(G.autoT);
  if (mine && s.phase === 'move') {
    const lm = E.legalMoves(s); const uniq = new Set(lm.map((t) => s.tokens[s.turn][t]));
    if (uniq.size === 1) { const g = G; G.autoT = later(() => { if (G === g && myTurn() && g.shown.phase === 'move') act({ t: 'move', tok: lm[0] }); }, 450 * SPEED); }
  }
}
// board units <-> client coords
const geom = (S) => { const F = S * 0.035; return { F, u: (S - 2 * F) / 15 }; };
function legalPositions() {
  const s = G.shown; if (!myTurn(s) || s.phase !== 'move') return []; const r = $('#cv').getBoundingClientRect(), k = r.width / 15.7;
  const fr = r.width * 0.035, u = (r.width - 2 * fr) / 15;
  return E.legalMoves(s).map((t) => { const p = tokPos(G, s.turn, t); return { tok: t, x: r.left + fr + p.x * u, y: r.top + fr + (p.y - 0.4) * u }; });
}
function onBoardTap(ev) {
  if (!G || !myTurn() || G.shown.phase !== 'move') return;
  const r = $('#cv').getBoundingClientRect(), fr = r.width * 0.035, u = (r.width - 2 * fr) / 15;
  const mx = (ev.clientX - r.left - fr) / u, my = (ev.clientY - r.top - fr) / u;
  let best = null, bd = 1.2;
  for (const t of E.legalMoves(G.shown)) { const p = tokPos(G, G.shown.turn, t); const d = Math.hypot(p.x - mx, p.y - 0.4 - my); if (d < bd) { bd = d; best = t; } }
  if (best != null) { unlock(); act({ t: 'move', tok: best }); }
}

/* ---------------------------------------------------------------- canvas rendering */
let raf = 0, boardCache = null;
const LIGHTER = ['#ff9aa2', '#8df0bd', '#ffe68a', '#9ccaff'];
function sizeCanvas() {
  const cv = $('#cv'); if (!cv) return; const w = cv.clientWidth, dpr = Math.min(2.5, window.devicePixelRatio || 1);
  cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr); boardCache = null;
}
function starPath(x, cx, cy, R) { x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? R * 0.46 : R; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.closePath(); }
function star(x, cx, cy, R, gold) {
  starPath(x, cx, cy, R);
  if (gold) { const g = x.createLinearGradient(cx, cy - R, cx, cy + R); g.addColorStop(0, '#fff3a8'); g.addColorStop(1, '#f0a30a'); x.fillStyle = g; x.fill(); x.strokeStyle = '#8a5200'; x.lineWidth = R * 0.12; x.stroke(); }
  else { x.fillStyle = '#fff'; x.fill(); x.strokeStyle = '#0006'; x.lineWidth = R * 0.12; x.stroke(); }
}
function buildBoard(S) {
  const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); const { F, u } = geom(S); const U = (v) => F + v * u;
  let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // wooden frame
  x.save(); x.beginPath(); x.roundRect(0, 0, S, S, S * 0.035); x.clip();
  let g = x.createLinearGradient(0, 0, S, S); g.addColorStop(0, '#b9783c'); g.addColorStop(0.5, '#7d4a22'); g.addColorStop(1, '#a86a33'); x.fillStyle = g; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 160; i++) { const y0 = rng() * S; x.strokeStyle = rng() < 0.5 ? 'rgba(50,25,8,.16)' : 'rgba(255,215,160,.10)'; x.lineWidth = 1 + rng() * 2; x.beginPath(); x.moveTo(0, y0); for (let k = 1; k <= 8; k++) x.lineTo(S * k / 8, y0 + Math.sin(k + i) * S * 0.006); x.stroke(); }
  x.restore();
  x.lineWidth = S * 0.007; x.strokeStyle = 'rgba(255,235,200,.75)'; x.beginPath(); x.moveTo(S * 0.01, S * 0.97); x.lineTo(S * 0.01, S * 0.04); x.quadraticCurveTo(S * 0.01, S * 0.01, S * 0.04, S * 0.01); x.lineTo(S * 0.97, S * 0.01); x.stroke();
  x.strokeStyle = 'rgba(30,12,2,.7)'; x.beginPath(); x.moveTo(S * 0.99, S * 0.03); x.lineTo(S * 0.99, S * 0.96); x.quadraticCurveTo(S * 0.99, S * 0.99, S * 0.96, S * 0.99); x.lineTo(S * 0.03, S * 0.99); x.stroke();
  x.strokeStyle = '#f0c869'; x.lineWidth = S * 0.005; x.strokeRect(F * 0.55, F * 0.55, S - F * 1.1, S - F * 1.1); x.strokeStyle = 'rgba(0,0,0,.45)'; x.lineWidth = S * 0.004; x.strokeRect(F * 0.55 + S * 0.005, F * 0.55 + S * 0.005, S - F * 1.1 - S * 0.01, S - F * 1.1 - S * 0.01);
  // sunken playing surface
  x.save(); x.shadowColor = 'rgba(0,0,0,.65)'; x.shadowBlur = S * 0.02; x.fillStyle = '#fbf3df'; x.fillRect(F, F, 15 * u, 15 * u); x.restore();
  const rr = (a, b, w, hh, r) => { x.beginPath(); x.roundRect(U(a), U(b), w * u, hh * u, r * u); };
  // bases
  [[0, 0], [9, 0], [9, 9], [0, 9]].forEach(([cx, cy], i) => {
    g = x.createLinearGradient(U(cx), U(cy), U(cx + 6), U(cy + 6)); g.addColorStop(0, LIGHTER[i]); g.addColorStop(0.25, HEX[i]); g.addColorStop(1, DARK[i]);
    x.save(); x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = u * 0.25; x.shadowOffsetY = u * 0.08; x.fillStyle = g; rr(cx, cy, 6, 6, 0.35); x.fill(); x.restore();
    g = x.createLinearGradient(0, U(cy), 0, U(cy + 3)); g.addColorStop(0, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; rr(cx, cy, 6, 3, 0.35); x.fill();
    x.strokeStyle = DARK[i]; x.lineWidth = u * 0.07; rr(cx, cy, 6, 6, 0.35); x.stroke();
    x.save(); x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = u * 0.2; x.shadowOffsetY = u * 0.05; x.fillStyle = '#fffaf0'; rr(cx + 0.9, cy + 0.9, 4.2, 4.2, 0.7); x.fill(); x.restore();
    x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = u * 0.04; rr(cx + 0.9, cy + 0.9, 4.2, 4.2, 0.7); x.stroke();
    E.BASE_SPOTS[i].forEach(([r, cc]) => {
      const px = U(cc), py = U(r); let rg = x.createRadialGradient(px, py - u * 0.1, u * 0.1, px, py, u * 0.7); rg.addColorStop(0, 'rgba(0,0,0,.35)'); rg.addColorStop(0.7, 'rgba(0,0,0,.12)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = LIGHTER[i] + '88'; x.beginPath(); x.arc(px, py, u * 0.66, 0, 7); x.fill(); x.fillStyle = rg; x.beginPath(); x.arc(px, py, u * 0.66, 0, 7); x.fill();
      x.strokeStyle = HEX[i]; x.lineWidth = u * 0.09; x.beginPath(); x.arc(px, py, u * 0.66, 0, 7); x.stroke(); x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = u * 0.03; x.beginPath(); x.arc(px, py, u * 0.7, 0.3, 2.2); x.stroke();
    });
  });
  // cells
  const cell = (r, cc, c1, c2) => { const a = U(cc), b = U(r); const gg = x.createLinearGradient(a, b, a + u, b + u); gg.addColorStop(0, c1); gg.addColorStop(1, c2 || c1); x.fillStyle = gg; x.fillRect(a, b, u, u); x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(a, b, u, u * 0.09); x.fillStyle = 'rgba(0,0,0,.10)'; x.fillRect(a, b + u * 0.92, u, u * 0.08); x.strokeStyle = 'rgba(95,72,40,.7)'; x.lineWidth = Math.max(1.2, u * 0.05); x.strokeRect(a, b, u, u); };
  E.TRACK.forEach(([r, cc]) => cell(r, cc, '#fffdf5', '#f1e8d0'));
  E.START.forEach((a, i) => { const [r, cc] = E.TRACK[a]; cell(r, cc, LIGHTER[i], DARK[i]); });
  E.HOME_COL.forEach((col, i) => col.forEach(([r, cc], k) => {
    cell(r, cc, LIGHTER[i], HEX[i]);
    const cx = U(cc + 0.5), cy = U(r + 0.5), d = [[1, 0], [0, 1], [-1, 0], [0, -1]][i]; x.fillStyle = 'rgba(255,255,255,.75)'; x.beginPath();
    x.moveTo(cx + d[0] * u * 0.28, cy + d[1] * u * 0.28); x.lineTo(cx - d[0] * u * 0.2 + d[1] * u * 0.24, cy - d[1] * u * 0.2 + d[0] * u * 0.24); x.lineTo(cx - d[0] * u * 0.2 - d[1] * u * 0.24, cy - d[1] * u * 0.2 - d[0] * u * 0.24); x.fill();
  }));
  [8, 21, 34, 47].forEach((a) => { const [r, cc] = E.TRACK[a]; star(x, U(cc + 0.5), U(r + 0.5), u * 0.38, true); });
  E.START.forEach((a) => { const [r, cc] = E.TRACK[a]; star(x, U(cc + 0.5), U(r + 0.5), u * 0.34, false); });
  // centre home with depth
  const tri = (pts, i, from) => {
    const gg = x.createLinearGradient(U(from[0]), U(from[1]), U(7.5), U(7.5)); gg.addColorStop(0, LIGHTER[i]); gg.addColorStop(0.5, HEX[i]); gg.addColorStop(1, DARK[i]);
    x.fillStyle = gg; x.beginPath(); pts.forEach(([a, b], k) => k ? x.lineTo(U(a), U(b)) : x.moveTo(U(a), U(b))); x.closePath(); x.fill(); x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = u * 0.05; x.stroke();
  };
  x.save(); x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = u * 0.3; x.fillStyle = '#fff'; x.fillRect(U(6), U(6), 3 * u, 3 * u); x.restore();
  tri([[6, 6], [6, 9], [7.5, 7.5]], 0, [6, 7.5]); tri([[6, 6], [9, 6], [7.5, 7.5]], 1, [7.5, 6]); tri([[9, 6], [9, 9], [7.5, 7.5]], 2, [9, 7.5]); tri([[6, 9], [9, 9], [7.5, 7.5]], 3, [7.5, 9]);
  g = x.createRadialGradient(U(7.4), U(7.35), u * 0.05, U(7.5), U(7.5), u * 0.42); g.addColorStop(0, '#fff'); g.addColorStop(0.6, '#e8e2d2'); g.addColorStop(1, '#a89c80'); x.fillStyle = g; x.beginPath(); x.arc(U(7.5), U(7.5), u * 0.4, 0, 7); x.fill(); x.strokeStyle = '#d9a520'; x.lineWidth = u * 0.07; x.stroke();
  star(x, U(7.5), U(7.5), u * 0.24, true);
  // glossy glass sheen
  g = x.createLinearGradient(0, 0, S, S); g.addColorStop(0, 'rgba(255,255,255,.10)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.10)'); x.fillStyle = g; x.fillRect(F, F, 15 * u, 15 * u);
  return c;
}
function tokPos(g, c, t) { // board-unit position (x=col,y=row) incl. stacking fan-out and animation override
  const o = g.ov.get(c * 4 + t); if (o) return { ...o, s: 1 };
  const p = g.disp[c][t]; const q = posOf(c, p, t); let x = q[1], y = q[0], s = p === 57 ? 0.72 : 1;
  if (p > 0 && p < 57) {
    const mates = []; const kk = (a) => a.join(',');
    for (const oc of g.state.active) for (let k = 0; k < 4; k++) { const pp = g.disp[oc][k]; if (pp > 0 && pp < 57 && !g.ov.has(oc * 4 + k) && kk(E.cellOf(oc, pp)) === kk(E.cellOf(c, p))) mates.push(oc * 4 + k); }
    const i = mates.indexOf(c * 4 + t), n = mates.length;
    if (n > 1) {
      const F2 = [[-0.24, 0], [0.24, 0]], F3 = [[-0.3, 0.05], [0, -0.1], [0.3, 0.05]], F4 = [[-0.24, -0.14], [0.24, -0.14], [-0.24, 0.12], [0.24, 0.12]];
      const f = (n === 2 ? F2 : n === 3 ? F3 : F4)[Math.min(i, 3)]; s = n === 2 ? 0.74 : n === 3 ? 0.62 : 0.56; x += f[0]; y += f[1];
      return { x, y, z: 0, sx: 1, sy: 1, s, n, i, cx: q[1], cy: q[0] };
    }
  }
  return { x, y, z: 0, sx: 1, sy: 1, s };
}
function startRender() { if (raf) cancelAnimationFrame(raf); let last = performance.now(); const loop = (now) => { raf = requestAnimationFrame(loop); const dt = Math.min(0.05, (now - last) / 1000); last = now; draw(now, dt); }; raf = requestAnimationFrame(loop); }
function pawn(x, px, py, R, c, sx, sy, glow) {
  x.save(); x.translate(px, py); x.scale(sx, sy);
  if (glow) { x.shadowColor = '#fff'; x.shadowBlur = R * 1.2; }
  let g = x.createLinearGradient(0, -R * 0.4, 0, R * 0.5); g.addColorStop(0, HEX[c]); g.addColorStop(1, DARK[c]);
  x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, R * 0.98, R * 0.42, 0, 0, 7); x.fill(); x.shadowBlur = 0;
  x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = R * 0.07; x.stroke();
  g = x.createLinearGradient(-R, 0, R, 0); g.addColorStop(0, DARK[c]); g.addColorStop(0.3, LIGHTER[c]); g.addColorStop(0.55, HEX[c]); g.addColorStop(1, DARK[c]);
  x.fillStyle = g; x.beginPath(); x.moveTo(-R * 0.86, -R * 0.1); x.bezierCurveTo(-R * 0.7, -R * 0.62, -R * 0.34, -R * 0.78, -R * 0.26, -R * 1.2); x.lineTo(R * 0.26, -R * 1.2); x.bezierCurveTo(R * 0.34, -R * 0.78, R * 0.7, -R * 0.62, R * 0.86, -R * 0.1); x.quadraticCurveTo(0, R * 0.4, -R * 0.86, -R * 0.1); x.fill(); x.stroke();
  g = x.createRadialGradient(-R * 0.22, -R * 1.78, R * 0.05, 0, -R * 1.6, R * 0.62); g.addColorStop(0, '#fff'); g.addColorStop(0.3, LIGHTER[c]); g.addColorStop(0.7, HEX[c]); g.addColorStop(1, DARK[c]);
  x.fillStyle = g; x.beginPath(); x.arc(0, -R * 1.6, R * 0.6, 0, 7); x.fill(); x.stroke();
  x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.ellipse(-R * 0.22, -R * 1.82, R * 0.17, R * 0.1, -0.6, 0, 7); x.fill();
  x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.ellipse(-R * 0.34, -R * 0.55, R * 0.1, R * 0.3, 0.1, 0, 7); x.fill();
  x.restore();
}
function draw(now, dt) {
  const g = G; const cv = $('#cv'); if (!g || !cv) return; const S = cv.width; if (!S) return; if (!boardCache || boardCache.width !== S) boardCache = buildBoard(S);
  const x = cv.getContext('2d'); x.clearRect(0, 0, S, S); x.drawImage(boardCache, 0, 0); const { F, u } = geom(S); const U = (v) => F + v * u;
  const s = g.shown; const movable = myTurn(s) && s.phase === 'move' ? E.legalMoves(s) : []; const pulse = 0.5 + 0.5 * Math.sin(now / 200);
  const corners = [[0, 0], [9, 0], [9, 9], [0, 9]];
  for (let i = 0; i < 4; i++) {
    const [cx, cy] = corners[i];
    if (!g.state.active.includes(i)) { x.fillStyle = 'rgba(25,12,40,.55)'; x.beginPath(); x.roundRect(U(cx), U(cy), 6 * u, 6 * u, 0.35 * u); x.fill(); }
    else if (i === s.turn && !s.over) { x.save(); x.shadowColor = HEX[i]; x.shadowBlur = u * (1.2 + pulse * 1.2); x.strokeStyle = `rgba(255,255,255,${0.55 + pulse * 0.45})`; x.lineWidth = u * 0.16; x.beginPath(); x.roundRect(U(cx) + u * 0.05, U(cy) + u * 0.05, 6 * u - u * 0.1, 6 * u - u * 0.1, 0.35 * u); x.stroke(); x.fillStyle = HEX[i] + Math.round(18 + pulse * 40).toString(16).padStart(2, '0'); x.fill(); x.restore(); }
  }
  const list = []; for (const c of g.state.active) for (let t = 0; t < 4; t++) list.push({ c, t, ...tokPos(g, c, t) });
  list.sort((a, b) => a.y - b.y);
  for (const t of movable) { const from = g.disp[s.turn][t], to = from === 0 ? 1 : from + s.dice; const q = posOf(s.turn, to, t); x.save(); x.fillStyle = `rgba(255,255,255,${0.35 + pulse * 0.3})`; x.strokeStyle = HEX[s.turn]; x.lineWidth = u * 0.08; x.beginPath(); x.arc(U(q[1]), U(q[0]), u * (0.3 + pulse * 0.05), 0, 7); x.fill(); x.stroke(); x.restore(); }
  for (const k of list) {
    const R = u * 0.4 * k.s, px = U(k.x), gy = U(k.y) + u * 0.15, isM = k.c === s.turn && movable.includes(k.t);
    const bob = isM ? Math.sin(now / 150 + k.t) * u * 0.07 + u * 0.06 : 0;
    x.fillStyle = `rgba(0,0,0,${0.32 - k.z * 0.2})`; x.beginPath(); x.ellipse(px + u * 0.05, gy + u * 0.02, R * (1 - k.z * 0.25), R * 0.4, 0, 0, 7); x.fill();
    if (isM) { const rg = x.createRadialGradient(px, gy, 0, px, gy, R * 1.5); rg.addColorStop(0, `rgba(255,255,255,${0.75 + pulse * 0.25})`); rg.addColorStop(0.55, `rgba(255,255,255,${0.35 + pulse * 0.25})`); rg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = rg; x.beginPath(); x.ellipse(px, gy, R * 1.5, R * 0.75, 0, 0, 7); x.fill(); }
    pawn(x, px, gy - k.z * u - bob, R, k.c, k.sx, k.sy, isM);
  }
  for (const k of list) if (k.n > 1 && k.i === 0) { const bx = U(k.cx) + u * 0.4, by = U(k.cy) - u * 0.62; x.fillStyle = '#1b1235'; x.strokeStyle = '#fff'; x.lineWidth = u * 0.06; x.beginPath(); x.arc(bx, by, u * 0.2, 0, 7); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.font = `700 ${u * 0.26}px Fredoka,sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(k.n, bx, by + u * 0.01); }
  // particles
  g.fx = g.fx.filter((f) => (f.life += dt) < f.max);
  for (const f of g.fx) {
    const a = 1 - f.life / f.max;
    if (f.ring) { x.strokeStyle = f.col; x.globalAlpha = a; x.lineWidth = u * 0.14 * a; x.beginPath(); x.arc(U(f.x), U(f.y), u * (0.3 + (1 - a) * 2.2), 0, 7); x.stroke(); x.globalAlpha = 1; continue; }
    f.vy += f.g * dt; f.x += f.vx * dt; f.y += f.vy * dt; x.globalAlpha = a; x.fillStyle = f.col;
    if (f.star) { starPath(x, U(f.x), U(f.y), u * f.r * 2.4); x.fill(); } else { x.beginPath(); x.arc(U(f.x), U(f.y), u * f.r * 1.5, 0, 7); x.fill(); } x.globalAlpha = 1;
  }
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


/* ---------------------------------------------------------------- chat + voice (online only) */
const PRESETS = ['Nice!', 'Hurry up', 'GG', 'Good luck', 'Unlucky', 'Wow!', '😂', '🔥', '👏', '🎉'];
const mySeat = () => (G && G.you != null ? G.you : (net?.role === 'host' ? 0 : -1));
function sendNet(m) { if (!net) return; if (net.role === 'host') broadcast(m); else if (net.conn?.open) net.conn.send(m); }
function updateChatBadge() {
  const b = document.getElementById('chatBadge'); if (!b) return;
  const n = net?.unread || 0; b.hidden = n < 1; b.textContent = n > 9 ? '9+' : n;
}
function ensureChatPanel() {
  if (document.getElementById('chatPanel')) return document.getElementById('chatPanel');
  const el = h(`<div class="chatPanel" id="chatPanel"><div class="chatHead">Chat <button type="button" id="chatX" aria-label="Close">✕</button></div>
    <div class="chatLog" id="chatLog"></div>
    <div class="chatPresets">${PRESETS.map((p) => `<button type="button" data-p="${esc(p)}">${esc(p)}</button>`).join('')}</div>
    <form class="chatForm" id="chatForm"><input id="chatInp" maxlength="160" placeholder="Message…" autocomplete="off"><button type="submit">Send</button></form></div>`);
  document.body.append(el);
  el.querySelector('#chatX').onclick = () => toggleChat(false);
  el.querySelectorAll('.chatPresets button').forEach((b) => b.onclick = () => sendChat(b.dataset.p));
  el.querySelector('#chatForm').onsubmit = (e) => { e.preventDefault(); const i = $('#chatInp'); sendChat(i.value); i.value = ''; };
  return el;
}
function toggleChat(open) {
  const el = ensureChatPanel();
  const on = open ?? !el.classList.contains('open');
  el.classList.toggle('open', on);
  if (on) { net.unread = 0; updateChatBadge(); renderChat(); later(() => $('#chatInp')?.focus(), 50); }
}
function renderChat() {
  const log = document.getElementById('chatLog'); if (!log || !net) return;
  const me = mySeat();
  log.innerHTML = (net.chat || []).map((m) => `<div class="chatLine ${m.from === me ? 'me' : ''}"><b>${esc(m.name || NAMES[m.from] || 'Player')}</b>${esc(m.text)}</div>`).join('');
  log.scrollTop = log.scrollHeight;
}
function sendChat(text) {
  text = String(text || '').trim().slice(0, 160); if (!text || !net) return;
  const msg = { t: 'chat', from: mySeat(), name: myName(), text };
  receiveChat(msg);
  sendNet(msg);
}
function receiveChat(msg) {
  if (!net) return;
  net.chat = net.chat || [];
  net.chat.push({ from: msg.from, name: msg.name, text: String(msg.text || '').slice(0, 160), at: Date.now() });
  if (net.chat.length > 80) net.chat.shift();
  const open = document.getElementById('chatPanel')?.classList.contains('open');
  if (!open && msg.from !== mySeat()) net.unread = (net.unread || 0) + 1;
  renderChat(); showBubble(msg.from, msg.text); updateChatBadge();
  if (msg.from !== mySeat()) sfx.click();
}
function showBubble(seat, text) {
  const card = document.getElementById('pc' + seat);
  if (!card) return;
  card.querySelector('.bub')?.remove();
  const b = h(`<div class="bub">${esc(text)}</div>`);
  card.append(b); later(() => b.remove(), 3500);
}
function onHostChat(m, fromConn) {
  receiveChat(m);
  net.conns?.forEach((c) => { if (c && c !== fromConn) sendTo(c, m); });
}
function updateMicBtn() {
  const b = document.getElementById('mic'); if (!b) return;
  b.classList.toggle('off', !net?.micOn); b.classList.toggle('live', !!net?.micOn);
  b.textContent = net?.micOn ? '🎤' : '🎤';
  b.title = net?.micOn ? 'Mute microphone' : 'Turn on microphone';
}
function paintVoiceUi() {
  if (!G || !net) return;
  for (const c of [0, 1, 2, 3]) {
    const el = document.getElementById('pc' + c); if (!el) continue;
    el.classList.toggle('micOn', !!(net.micFlags && net.micFlags[c]));
    el.classList.toggle('talking', !!(net.speaking && net.speaking[c]));
  }
  updateMicBtn();
}
function seatForPeer(id) {
  const ids = net?.peerIds || {};
  const k = Object.keys(ids).find((s) => ids[s] === id);
  return k == null ? -1 : +k;
}
function emptyAudio() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const dest = ac.createMediaStreamDestination();
    const osc = ac.createOscillator(), g = ac.createGain(); g.gain.value = 0;
    osc.connect(g).connect(dest); osc.start();
    return dest.stream;
  } catch { return undefined; }
}
function wirePeerMedia(peer) {
  if (!peer || peer._ludoMedia) return; peer._ludoMedia = true;
  peer.on('call', (call) => {
    try { call.answer(net.localStream || emptyAudio()); } catch { try { call.answer(); } catch { } }
    hookCall(call, seatForPeer(call.peer));
  });
}
function hookCall(call, seat) {
  if (!net || seat < 0) return;
  net.calls = net.calls || {}; net.calls[seat] = call;
  call.on('stream', (stream) => { net.remotes = net.remotes || {}; net.remotes[seat] = stream; playRemote(seat, stream); watchSpeaking(seat, stream); });
  call.on('close', () => { stopRemote(seat); if (net?.calls) delete net.calls[seat]; });
  call.on('error', () => { stopRemote(seat); });
}
function playRemote(seat, stream) {
  let a = document.getElementById('voice-' + seat);
  if (!a) { a = document.createElement('audio'); a.id = 'voice-' + seat; a.autoplay = true; a.playsInline = true; a.setAttribute('playsinline', ''); a.style.display = 'none'; document.body.append(a); }
  a.srcObject = stream; a.play().catch(() => { });
}
function stopRemote(seat) {
  const a = document.getElementById('voice-' + seat);
  if (a) { a.srcObject = null; a.remove(); }
  if (net?.remotes) delete net.remotes[seat];
}
function watchSpeaking(seat, stream) {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const src = ac.createMediaStreamSource(stream); const an = ac.createAnalyser(); an.fftSize = 512; src.connect(an);
    const data = new Uint8Array(an.fftSize);
    const loop = () => {
      if (!net || !(net.remotes?.[seat] || (seat === mySeat() && net.micOn))) return;
      an.getByteTimeDomainData(data);
      let sum = 0; for (const v of data) { const x = (v - 128) / 128; sum += x * x; }
      const on = Math.sqrt(sum / data.length) > 0.045;
      net.speaking = net.speaking || {};
      if (net.speaking[seat] !== on) { net.speaking[seat] = on; document.getElementById('pc' + seat)?.classList.toggle('talking', on); }
      requestAnimationFrame(loop);
    };
    loop();
  } catch { }
}
function ensureVoiceMesh() {
  if (!net?.peer || !net.peerIds) return;
  const me = mySeat(); if (me < 0) return;
  net.calls = net.calls || {};
  for (const [seat, id] of Object.entries(net.peerIds)) {
    const s = +seat; if (s === me || !id) continue;
    if (s > me && !net.calls[s]) {
      try { hookCall(net.peer.call(id, net.localStream || emptyAudio()), s); } catch { }
    } else if (net.calls[s] && net.localStream) {
      const track = net.localStream.getAudioTracks()[0];
      const sender = net.calls[s].peerConnection?.getSenders()?.find((x) => !x.track || x.track.kind === 'audio');
      if (sender && track) sender.replaceTrack(track).catch(() => { });
    }
  }
}
function broadcastPeers() {
  if (!net || net.role !== 'host') return;
  net.peerIds = net.peerIds || { 0: net.id };
  const m = { t: 'peers', ids: { ...net.peerIds } };
  broadcast(m);
}
async function toggleMic() {
  if (!net) return;
  if (net.micOn) {
    net.localStream?.getTracks().forEach((t) => t.stop()); net.localStream = null; net.micOn = false;
    Object.values(net.calls || {}).forEach((call) => { try { call.peerConnection?.getSenders().forEach((s) => { if (s.track && s.track.kind === 'audio') s.replaceTrack(null); }); } catch { } });
    announceVoice(false); if (net.speaking) net.speaking[mySeat()] = false; paintVoiceUi(); return;
  }
  try { net.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false }); }
  catch { toast('Microphone permission denied. You can still use text chat and hear others.'); updateMicBtn(); return; }
  net.micOn = true; ensureVoiceMesh(); announceVoice(true); watchSpeaking(mySeat(), net.localStream); paintVoiceUi();
}
function announceVoice(on) {
  const m = { t: 'voice', seat: mySeat(), on: !!on };
  receiveVoice(m); sendNet(m);
}
function receiveVoice(m) {
  if (!net) return;
  net.micFlags = net.micFlags || {}; net.micFlags[m.seat] = !!m.on;
  paintVoiceUi();
}
function onHostVoice(m, fromConn) {
  receiveVoice(m);
  net.conns?.forEach((c) => { if (c && c !== fromConn) sendTo(c, m); });
}
function stopVoice() {
  try { net?.localStream?.getTracks().forEach((t) => t.stop()); } catch { }
  Object.values(net?.calls || {}).forEach((c) => { try { c.close(); } catch { } });
  document.querySelectorAll('audio[id^="voice-"]').forEach((a) => { a.srcObject = null; a.remove(); });
  if (net) { net.localStream = null; net.micOn = false; net.calls = {}; net.remotes = {}; }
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
  net = { role: 'host', id, conns: [null, null, null, null], seats: [{ type: 'human', name: myName() }, { type: 'open' }, { type: 'open' }, { type: 'open' }], fill: true, started: false, chat: [], unread: 0, peerIds: { 0: id }, calls: {}, remotes: {}, micOn: false, micFlags: {} };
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
  const peer = new Peer(id, { debug: 0 }); net.peer = peer; wirePeerMedia(peer);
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
        net.peerIds = net.peerIds || { 0: net.id }; net.peerIds[i] = m.peerId || c.peer;
        sendTo(c, { t: 'start', state: G.state, seats: pubSeats(net.seats), you: i, peers: net.peerIds }); lobbyBroadcast(); broadcastPeers(); toast(`${net.names[i]} is back`); if (G) refreshUI(); return;
      }
      const i = GUEST_ORDER.find((k) => net.seats[k].type === 'open'); if (i == null) return sendTo(c, { t: 'full' });
      seat = i; net.conns[i] = c; net.seats[i] = { type: 'human', name }; net.keys = net.keys || []; net.keys[i] = m.key;
      net.peerIds = net.peerIds || { 0: net.id }; net.peerIds[i] = m.peerId || c.peer; lobbyBroadcast(); broadcastPeers();
      const l = $('#lobbyState'); if (l) l.textContent = `${name} joined!`; sfx.click();
    } else if (m.t === 'act' && net.started && G && seat >= 0 && G.state.turn === seat && G.seats[seat].type === 'human' && !G.pending) authApply(m.a);
    else if (m.t === 'chat') onHostChat(m, c);
    else if (m.t === 'voice') onHostVoice(m, c);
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
  net.peerIds = net.peerIds || { 0: net.id };
  net.conns.forEach((c, i) => c && sendTo(c, { t: 'start', state: st, seats: pubSeats(seats), you: i, peers: net.peerIds }));
  startGame({ mode: 'online', seats, mine: [0], role: 'host', state: st, you: 0 }); later(() => { broadcastPeers(); ensureVoiceMesh(); }, 300);
}
function joinRoom(id) {
  teardown(); const key = sessionStorage.getItem('ludo-key') || rid(); sessionStorage.setItem('ludo-key', key);
  net = { role: 'guest', id, tries: 0, key, chat: [], unread: 0, peerIds: {}, calls: {}, remotes: {}, micOn: false, micFlags: {} };
  app.replaceChildren(topbar());
  app.append(h(`<div class="home"><div class="card"><h2 style="margin:0 0 4px;text-align:center">🎲 Joining game…</h2><div class="seats" id="seats"></div><div class="net"><span class="pulse wait" id="ld"></span><span id="lobbyState">Connecting to your friend…</span></div><button class="btn sec" id="cancel" style="margin-bottom:0">Cancel</button></div></div>`));
  $('#cancel').onclick = goHome;
  const peer = new Peer({ debug: 0 }); net.peer = peer; wirePeerMedia(peer);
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
  c.on('open', () => { net.tries = 0; c.send({ t: 'hello', name: myName(), key: net.key, peerId: net.peer.id }); setLobby('ok', 'Connected. Waiting for the host to start…'); });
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
    if (m.peers) net.peerIds = m.peers;
    startGame({ mode: 'online', seats: m.seats, mine: [m.you], role: 'guest', state: m.state, you: m.you });
    later(ensureVoiceMesh, 400);
  } else if (m.t === 'seats' && G) { G.seats = m.seats; refreshUI(); }
  else if (m.t === 'upd' && G) { G.seats = m.seats; enqueue(m.ev, m.state); }
  else if (m.t === 'chat') { if (m.from !== mySeat()) receiveChat(m); }
  else if (m.t === 'voice') { if (m.seat !== mySeat()) receiveVoice(m); }
  else if (m.t === 'peers') { net.peerIds = m.ids || net.peerIds; later(ensureVoiceMesh, 200); }
}

/* ---------------------------------------------------------------- boot + test hooks */
window.__ludo = {
  game: () => G, force: (a) => { if (window.__LUDO_TEST) G.forced = [...a]; }, state: () => G && G.state, shown: () => G && G.shown, setSpeed: (v) => { SPEED = v; }, legalPositions, net: () => net, rollDie: E.rollDie, visibleFace, async uiRoll(col = 0) { const v = E.rollDie(); const g = G; await rollDice(g, v, col); const el = document.querySelector(`#dice${col} .cube`); return { value: v, data: +el.dataset.face, visible: visibleFace(el) }; }, faceOf: (c) => { const el = document.querySelector(`#dice${c} .cube`); return { data: el && +el.dataset.face, visible: visibleFace(el) }; },
  startAuto(n = 4, fast = true, level = 1) { if (fast) SPEED = 0.003; const act = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] }[n]; startGame({ mode: 'ai', seats: [0, 1, 2, 3].map((c) => act.includes(c) ? { type: 'bot', name: 'Bot ' + NAMES[c] } : { type: 'none' }), mine: [], level }); },
  lobbySeats: () => net?.seats, engine: E, sendChat, chatLog: () => net?.chat || [], toggleChat, toggleMic, voice: () => ({ mic: !!net?.micOn, remotes: Object.keys(net?.remotes || {}), flags: { ...(net?.micFlags || {}) }, peerIds: { ...(net?.peerIds || {}) } }),
};
window.addEventListener('pagehide', () => { try { net?.peer?.destroy(); } catch { } });
const m = location.hash.match(/room=([\w-]+)/);
if (m) joinRoom(m[1]); else goHome();
window.addEventListener('hashchange', () => { const mm = location.hash.match(/room=([\w-]+)/); if (mm) joinRoom(mm[1]); });

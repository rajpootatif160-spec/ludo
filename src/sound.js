// Game audio: Kenney CC0 sample files (public/sfx) layered with WebAudio synthesis. Separate SFX mute and music toggle.
let ac = null, master = null, musicBus = null;
let muted = localStorage.getItem('ludo-muted') === '1';
let music = localStorage.getItem('ludo-music') === '1';
export const isMuted = () => muted;
export const isMusic = () => music;
const bufs = {}; let loading = false;
const FILES = ['place-a', 'place-b', 'place-c', 'place-d', 'remove-a', 'remove-c', 'click', 'coin', 'break', 'jump', 'land', 'match', 'swap', 'tland'];
const ctx = () => {
  if (!ac) {
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
    master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
    musicBus = ac.createGain(); musicBus.gain.value = 0; musicBus.connect(ac.destination);
    load();
  }
  if (ac.state === 'suspended') ac.resume().catch(() => { });
  return ac;
};
async function load() {
  if (loading) return; loading = true;
  await Promise.all(FILES.map(async (n) => { try { const r = await fetch(`./sfx/${n}.ogg`); bufs[n] = await ac.decodeAudioData(await r.arrayBuffer()); } catch { } }));
}
export const unlock = () => { ctx(); if (music) startMusic(); };
export const setMuted = (m) => { muted = m; localStorage.setItem('ludo-muted', m ? '1' : '0'); applyMusicGain(); };
export const setMusic = (m) => { music = m; localStorage.setItem('ludo-music', m ? '1' : '0'); if (m) { ctx(); startMusic(); } applyMusicGain(); };

function play(name, { vol = 1, rate = 1, at = 0, pan = 0 } = {}) {
  const a = ctx(); if (!a || muted || !bufs[name]) return false;
  const s = a.createBufferSource(); s.buffer = bufs[name]; s.playbackRate.value = rate;
  const g = a.createGain(); g.gain.value = vol; const p = a.createStereoPanner ? a.createStereoPanner() : null;
  if (p) { p.pan.value = pan; s.connect(g).connect(p).connect(master); } else s.connect(g).connect(master);
  s.start(a.currentTime + at); return true;
}
function tone(f, t0, dur, type = 'sine', vol = 0.15, f2) {
  const a = ctx(); if (!a || muted) return; const o = a.createOscillator(), g = a.createGain(); const t = a.currentTime + t0;
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.03);
}
function bell(f, t0, dur, vol = 0.12) { tone(f, t0, dur, 'sine', vol); tone(f * 2.01, t0, dur * 0.6, 'sine', vol * 0.4); tone(f * 3.98, t0, dur * 0.3, 'triangle', vol * 0.15); }
function noise(t0, dur, vol = 0.12, hp = 1500) {
  const a = ctx(); if (!a || muted) return; const n = Math.floor(a.sampleRate * dur), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const s = a.createBufferSource(); s.buffer = b; const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = hp; f.Q.value = 0.8; const g = a.createGain(); g.gain.value = vol;
  s.connect(f).connect(g).connect(master); s.start(a.currentTime + t0);
}
const PL = ['place-a', 'place-b', 'place-c', 'place-d'];
const rnd = (a, b) => a + Math.random() * (b - a);
let stepN = 0;
export const sfx = {
  // dice: shake (rattle of wooden clacks) then tumbling bounces
  dice() {
    for (let i = 0; i < 9; i++) { const t = i * 0.055 + Math.random() * 0.02; play(PL[i % 4], { vol: 0.35 + Math.random() * 0.2, rate: rnd(1.3, 1.9), at: t, pan: rnd(-0.4, 0.4) }); noise(t, 0.05, 0.05, 2500); }
    [0.55, 0.72, 0.84].forEach((t, i) => { play(PL[(i + 1) % 4], { vol: 0.8 - i * 0.2, rate: 0.9 + i * 0.08, at: t }); play('land', { vol: 0.35 - i * 0.08, rate: 1.2, at: t }); });
    noise(0.5, 0.18, 0.08, 900);
  },
  step() { stepN = (stepN + 1) % 4; if (!play(PL[stepN], { vol: 0.7, rate: rnd(1.05, 1.2) })) tone(520, 0, 0.07, 'triangle', 0.1, 700); play('tland', { vol: 0.25, rate: 1.5 }); },
  move() { sfx.step(); },
  land() { play('land', { vol: 0.6, rate: 1.1 }); play('place-b', { vol: 0.6, rate: 0.8 }); },
  capture() { play('break', { vol: 0.9, rate: 0.9 }); play('remove-a', { vol: 0.8, rate: 0.85, at: 0.05 }); tone(300, 0, 0.4, 'sawtooth', 0.08, 70); },
  home() { play('coin', { vol: 0.9 }); play('match', { vol: 0.6, rate: 1.1, at: 0.12 }); [784, 988, 1175, 1568].forEach((f, i) => bell(f, 0.05 + i * 0.07, 0.5, 0.09)); },
  six() { play('match', { vol: 0.8, rate: 1.25 }); [880, 1108, 1319].forEach((f, i) => bell(f, i * 0.06, 0.4, 0.08)); },
  click() { play('click', { vol: 0.7, rate: 1.2 }) || tone(660, 0, 0.05, 'sine', 0.08); },
  win() {
    const seq = [[523, 0], [659, 0.14], [784, 0.28], [1047, 0.42], [784, 0.62], [1047, 0.76], [1319, 0.92], [1568, 1.15]];
    seq.forEach(([f, t]) => { bell(f, t, 0.7, 0.13); tone(f / 2, t, 0.5, 'triangle', 0.07); });
    [0.9, 1.05, 1.2, 1.35, 1.5].forEach((t, i) => play('coin', { vol: 0.6, rate: 0.9 + i * 0.12, at: t }));
    [523, 659, 784, 1047].forEach((f) => tone(f, 1.2, 1.6, 'sawtooth', 0.035));
  },
};

/* soft generative background music: slow pentatonic pad + gentle plucks */
let musicOn = false, mTimer = 0, mStep = 0;
function applyMusicGain() { if (!ac || !musicBus) return; musicBus.gain.setTargetAtTime(music && !muted ? 0.5 : 0, ac.currentTime, 0.3); }
function startMusic() {
  const a = ctx(); if (!a || musicOn) return; musicOn = true; applyMusicGain();
  const chords = [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]];
  const pent = [523.3, 587.3, 659.3, 784, 880, 1046.5];
  const mt = (f, t0, dur, type, vol) => { const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + t0; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.5, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(musicBus); o.start(t); o.stop(t + dur + 0.05); };
  const bar = () => {
    const ch = chords[mStep % 4]; mStep++;
    ch.forEach((f) => { mt(f, 0, 3.8, 'sine', 0.05); mt(f * 2, 0.1, 3.6, 'triangle', 0.015); });
    for (let i = 0; i < 4; i++) if (Math.random() < 0.8) mt(pent[Math.floor(Math.random() * pent.length)], i * 0.95 + 0.2, 1.4, 'sine', 0.04);
    mTimer = setTimeout(bar, 3800);
  };
  bar();
}

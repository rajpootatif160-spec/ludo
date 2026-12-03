// WebAudio synthesized sound effects.
let ac = null; let muted = localStorage.getItem('ludo-muted') === '1';
export const isMuted = () => muted;
export const setMuted = (m) => { muted = m; localStorage.setItem('ludo-muted', m ? '1' : '0'); };
const ctx = () => { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } } if (ac.state === 'suspended') ac.resume().catch(() => { }); return ac; };
export const unlock = () => ctx();
function tone(f, t0, dur, type = 'sine', vol = 0.15, f2) {
  const a = ctx(); if (!a || muted) return; const o = a.createOscillator(), g = a.createGain(); const t = a.currentTime + t0;
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(t0, dur, vol = 0.12, hp = 1500) {
  const a = ctx(); if (!a || muted) return; const n = Math.floor(a.sampleRate * dur), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = a.createBufferSource(); s.buffer = b; const f = a.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; const g = a.createGain(); g.gain.value = vol;
  s.connect(f).connect(g).connect(a.destination); s.start(a.currentTime + t0);
}
export const sfx = {
  dice() { for (let i = 0; i < 7; i++) noise(i * 0.09, 0.05, 0.14, 800 + Math.random() * 1500); tone(180, 0.6, 0.08, 'triangle', 0.12, 120); },
  move() { tone(520, 0, 0.07, 'triangle', 0.12, 700); },
  capture() { tone(420, 0, 0.35, 'sawtooth', 0.14, 70); noise(0, 0.15, 0.1, 400); },
  home() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.2, 'triangle', 0.14)); },
  win() { [523, 659, 784, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.12, 0.3, 'square', 0.09)); },
  click() { tone(660, 0, 0.05, 'sine', 0.08); },
  six() { tone(880, 0, 0.12, 'sine', 0.1); tone(1175, 0.1, 0.16, 'sine', 0.1); },
};

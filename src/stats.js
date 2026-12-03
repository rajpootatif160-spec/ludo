// On-device stats (localStorage).
const KEY = 'ludo-stats-v1';
const blank = () => ({ name: 'Player', games: 0, wins: 0, places: [0, 0, 0, 0], modes: { ai: { games: 0, wins: 0 }, local: { games: 0, wins: 0 }, online: { games: 0, wins: 0 } }, localWins: [0, 0, 0, 0], captures: 0 });
export function load() { try { return { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return blank(); } }
export function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { } }
export function record(mode, rank, myColor) {
  const s = load(); const m = s.modes[mode] || (s.modes[mode] = { games: 0, wins: 0 });
  s.games++; m.games++;
  if (mode === 'local') { s.localWins[rank[0]]++; } else if (myColor != null) { const pl = rank.indexOf(myColor); if (pl >= 0) s.places[pl]++; if (pl === 0) { s.wins++; m.wins++; } }
  save(s); return s;
}

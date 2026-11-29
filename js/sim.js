// Kahin — simülasyonu çalıştırır ve ham sayımları bahis pazarlarına çevirir.
import { DC_RHO } from './model.js';

export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function runSimulation({ lh, la, cvH, cvA, n = 5000, seed = 1, onProgress }) {
  return new Promise((resolve, reject) => {
    let worker;
    try { worker = new Worker(new URL('./sim.worker.js', import.meta.url)); }
    catch (e) { reject(e); return; }
    worker.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'progress') onProgress && onProgress(m.done / m.n, m.live);
      else if (m.type === 'done') { worker.terminate(); resolve(summarize(m)); }
    };
    worker.onerror = (e) => { worker.terminate(); reject(e); };
    worker.postMessage({ lh, la, cvH, cvA, rho: DC_RHO, n, seed, chunk: Math.max(100, Math.round(n / 24)) });
  });
}

// Wilson %95 güven aralığı
export function wilson(p, n) {
  const z = 1.96, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

function summarize(r) {
  const { n, max } = r;
  const S = (i, j) => r.scores[i * (max + 1) + j] / n;
  const P = (c) => ({ p: c / n, ci: wilson(c / n, n) });
  let over = {}, under = {};
  for (const line of [0.5, 1.5, 2.5, 3.5, 4.5, 5.5]) {
    let c = 0; r.totals.forEach((v, t) => { if (t > line) c += v; });
    over[line] = P(c); under[line] = P(n - c);
  }
  const teamOver = (side, line) => {
    let c = 0;
    for (let i = 0; i <= max; i++) for (let j = 0; j <= max; j++) { const g = side === 'h' ? i : j; if (g > line) c += r.scores[i * (max + 1) + j]; }
    return P(c);
  };
  const cs = [];
  for (let i = 0; i <= max; i++) for (let j = 0; j <= max; j++) cs.push({ h: i, a: j, p: S(i, j) });
  cs.sort((a, b) => b.p - a.p);
  const margin = (cond) => { let c = 0; for (let i = 0; i <= max; i++) for (let j = 0; j <= max; j++) if (cond(i, j)) c += r.scores[i * (max + 1) + j]; return P(c); };
  let xh = 0, xa = 0;
  for (let i = 0; i <= max; i++) for (let j = 0; j <= max; j++) { xh += i * S(i, j); xa += j * S(i, j); }
  const htftLabels = ['1/1', '1/X', '1/2', 'X/1', 'X/X', 'X/2', '2/1', '2/X', '2/2'];
  return {
    n, seed: r.seed,
    home: P(r.h), draw: P(r.d), away: P(r.a),
    dc1X: P(r.h + r.d), dcX2: P(r.d + r.a), dc12: P(r.h + r.a),
    bttsYes: P(r.btts), bttsNo: P(n - r.btts),
    over, under,
    homeOver05: teamOver('h', 0.5), homeOver15: teamOver('h', 1.5), awayOver05: teamOver('a', 0.5), awayOver15: teamOver('a', 1.5),
    homeCS: margin((i, j) => j === 0), awayCS: margin((i, j) => i === 0),
    homeHcp1: margin((i, j) => i - j >= 2), awayHcp1: margin((i, j) => j - i >= 2),
    htft: r.htft.map((c, k) => ({ label: htftLabels[k], ...P(c) })),
    totals: r.totals.map((c) => c / n),
    scores: cs,
    S,
    max,
    xh, xa,
    lamSamples: r.lamSamples,
  };
}

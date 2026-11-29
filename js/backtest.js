// Kahin — geriye dönük test (walk-forward). Her maç, yalnızca o maçtan ÖNCE oynanmış maçlarla tahmin edilir.
// Böylece modelin gerçek dünyadaki isabeti dürüstçe ölçülür.
import { fitRatings, baseLambdas, scoreMatrix, outcome1x2, overProb } from './model.js';

export async function backtest(matches, { days = 200, halfLife = 200, prior = 4, onProgress } = {}) {
  const now = Date.now();
  const testFrom = now - days * 864e5;
  const all = matches.filter((m) => Date.parse(m.date) < now).sort((a, b) => a.date.localeCompare(b.date));
  const tests = all.filter((m) => Date.parse(m.date) >= testFrom);
  // tarihe göre grupla: aynı gün oynanan maçlar için model bir kez kurulur
  const byDay = new Map();
  for (const m of tests) { const k = m.date.slice(0, 10); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(m); }
  const days_ = [...byDay.keys()].sort();

  const rows = [];
  let i = 0;
  for (const day of days_) {
    const asOf = Date.parse(day + 'T00:00:00Z');
    const train = all.filter((m) => Date.parse(m.date) < asOf);
    if (train.length < 40) { i++; continue; }
    const r = fitRatings(train, { asOf, halfLife, prior });
    // temel (naif) model: eğitim verisindeki ev/beraberlik/deplasman sıklığı
    let bh = 0, bd = 0, ba = 0;
    train.slice(-300).forEach((m) => { if (m.hg > m.ag) bh++; else if (m.hg === m.ag) bd++; else ba++; });
    const bt = bh + bd + ba;
    for (const m of byDay.get(day)) {
      const g = r.games;
      if ((g[m.homeId] || 0) < 3 || (g[m.awayId] || 0) < 3) continue;
      const { lh, la } = baseLambdas(r, m.homeId, m.awayId, m.neutral);
      const M = scoreMatrix(lh, la);
      const p = outcome1x2(M);
      const o25 = overProb(M, 2.5);
      let btts = 0; for (let x = 1; x < M.length; x++) for (let y = 1; y < M.length; y++) btts += M[x][y];
      const actual = m.hg > m.ag ? 'home' : m.hg === m.ag ? 'draw' : 'away';
      rows.push({ m, p, o25, btts, actual, base: { home: bh / bt, draw: bd / bt, away: ba / bt }, lh, la });
    }
    i++;
    if (i % 3 === 0) { onProgress && onProgress(i / days_.length); await new Promise((res) => setTimeout(res, 0)); }
  }
  onProgress && onProgress(1);
  return score(rows);
}

function score(rows) {
  const n = rows.length;
  if (!n) return { n: 0 };
  let hit = 0, baseHit = 0, brier = 0, bBrier = 0, ll = 0, bll = 0, ouHit = 0, bttsHit = 0, hiN = 0, hiHit = 0;
  const bins = Array.from({ length: 10 }, () => ({ n: 0, p: 0, hit: 0 }));
  for (const r of rows) {
    const keys = ['home', 'draw', 'away'];
    const pick = keys.reduce((a, b) => (r.p[b] > r.p[a] ? b : a));
    const bpick = keys.reduce((a, b) => (r.base[b] > r.base[a] ? b : a));
    if (pick === r.actual) hit++;
    if (bpick === r.actual) baseHit++;
    for (const k of keys) { const y = k === r.actual ? 1 : 0; brier += (r.p[k] - y) ** 2; bBrier += (r.base[k] - y) ** 2; }
    ll += -Math.log(Math.max(1e-9, r.p[r.actual]));
    bll += -Math.log(Math.max(1e-9, r.base[r.actual]));
    const tot = r.m.hg + r.m.ag;
    if ((r.o25 >= 0.5) === (tot > 2.5)) ouHit++;
    if ((r.btts >= 0.5) === (r.m.hg > 0 && r.m.ag > 0)) bttsHit++;
    const pmax = r.p[pick];
    if (pmax >= 0.6) { hiN++; if (pick === r.actual) hiHit++; }
    // kalibrasyon: tüm 1X2 olasılıkları için
    for (const k of keys) {
      const b = Math.min(9, Math.floor(r.p[k] * 10));
      bins[b].n++; bins[b].p += r.p[k]; if (k === r.actual) bins[b].hit++;
    }
  }
  return {
    n,
    acc: hit / n, baseAcc: baseHit / n,
    brier: brier / n, baseBrier: bBrier / n,
    logloss: ll / n, baseLogloss: bll / n,
    ouAcc: ouHit / n, bttsAcc: bttsHit / n,
    hiN, hiAcc: hiN ? hiHit / hiN : null,
    calib: bins.map((b, i) => ({ from: i / 10, n: b.n, pred: b.n ? b.p / b.n : null, real: b.n ? b.hit / b.n : null })),
    recent: rows.slice(-12).reverse(),
  };
}

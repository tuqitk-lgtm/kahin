// Kahin — istatistik modeli.
// 1) Zaman ağırlıklı Poisson takım gücü (Maher / Dixon-Coles ailesi): her takımın hücum ve savunma katsayısı,
//    iç saha / deplasman gol ortalamaları. Eski maçlar üstel olarak daha az ağırlık alır, az veri olan takımlar
//    lig ortalamasına doğru büzülür (Bayes önseli).
// 2) Dixon-Coles düşük skor düzeltmesi (0-0, 1-0, 0-1, 1-1).
// 3) Piyasa oranları varsa, oranlardan geri çözülen gol beklentileriyle log-ölçekte harmanlama.
// 4) H2H ve eksik oyuncu düzeltmeleri (küçük, sınırlandırılmış).

export const DC_RHO = -0.06;
const DAY = 864e5;

export function fitRatings(matches, { asOf = Date.now(), halfLife = 200, prior = 4, iters = 60 } = {}) {
  const ms = [];
  for (const m of matches) {
    const t = Date.parse(m.date);
    if (!(t < asOf)) continue;
    const w = Math.pow(0.5, (asOf - t) / (halfLife * DAY));
    if (w < 0.02) continue;
    ms.push({ h: m.homeId, a: m.awayId, hg: m.hg, ag: m.ag, w, neutral: !!m.neutral });
  }
  const teams = new Set();
  ms.forEach((m) => { teams.add(m.h); teams.add(m.a); });
  const att = {}, def = {}, games = {}, scored = {}, conceded = {};
  teams.forEach((t) => { att[t] = 1; def[t] = 1; games[t] = 0; scored[t] = 0; conceded[t] = 0; });
  let W = 0, HG = 0, AG = 0;
  for (const m of ms) {
    W += m.w; HG += m.w * m.hg; AG += m.w * m.ag;
    games[m.h] += m.w; games[m.a] += m.w;
    scored[m.h] += m.w * m.hg; scored[m.a] += m.w * m.ag;
    conceded[m.h] += m.w * m.ag; conceded[m.a] += m.w * m.hg;
  }
  if (!ms.length) return { att, def, muH: 1.45, muA: 1.15, games, scored, conceded, n: 0, teams: [] };
  // Lig ortalamaları için zayıf önsel (6 maç ağırlığında 1,45 / 1,15): çok az maç varken (ör. kupada 2 maç) ortalama 0'a düşmesin
  const MU_K = 6, MU_H0 = 1.45, MU_A0 = 1.15;
  let muH = (HG + MU_K * MU_H0) / (W + MU_K), muA = (AG + MU_K * MU_A0) / (W + MU_K);
  const muN = (muH + muA) / 2;

  for (let it = 0; it < iters; it++) {
    // hücum
    const eA = {}; teams.forEach((t) => (eA[t] = 0));
    for (const m of ms) {
      const mh = m.neutral ? muN : muH, ma = m.neutral ? muN : muA;
      eA[m.h] += m.w * mh * def[m.a];
      eA[m.a] += m.w * ma * def[m.h];
    }
    teams.forEach((t) => { att[t] = (scored[t] + prior) / (eA[t] + prior); });
    // savunma
    const eD = {}; teams.forEach((t) => (eD[t] = 0));
    for (const m of ms) {
      const mh = m.neutral ? muN : muH, ma = m.neutral ? muN : muA;
      eD[m.a] += m.w * mh * att[m.h];
      eD[m.h] += m.w * ma * att[m.a];
    }
    teams.forEach((t) => { def[t] = (conceded[t] + prior) / (eD[t] + prior); });
    // normalize (geometrik ortalama = 1)
    let la = 0, ld = 0; teams.forEach((t) => { la += Math.log(att[t]); ld += Math.log(def[t]); });
    const ga = Math.exp(la / teams.size), gd = Math.exp(ld / teams.size);
    teams.forEach((t) => { att[t] /= ga; def[t] /= gd; });
    // lig ortalamaları
    let nh = 0, dh = 0, na = 0, da = 0;
    for (const m of ms) { if (m.neutral) continue; nh += m.w * m.hg; dh += m.w * att[m.h] * def[m.a]; na += m.w * m.ag; da += m.w * att[m.a] * def[m.h]; }
    muH = (nh + MU_K * MU_H0) / (dh + MU_K);
    muA = (na + MU_K * MU_A0) / (da + MU_K);
  }
  return { att, def, muH, muA, games, scored, conceded, n: ms.length, teams: [...teams] };
}

export function baseLambdas(r, homeId, awayId, neutral = false) {
  const mh = neutral ? (r.muH + r.muA) / 2 : r.muH;
  const ma = neutral ? (r.muH + r.muA) / 2 : r.muA;
  const aH = r.att[homeId] ?? 1, dH = r.def[homeId] ?? 1, aA = r.att[awayId] ?? 1, dA = r.def[awayId] ?? 1;
  return { lh: mh * aH * dA, la: ma * aA * dH, known: homeId in r.att && awayId in r.att };
}

// ---------- olasılık matrisi ----------
function poissonVec(l, max) {
  const v = new Float64Array(max + 1);
  v[0] = Math.exp(-l);
  for (let k = 1; k <= max; k++) v[k] = (v[k - 1] * l) / k;
  return v;
}
export function dcTau(x, y, lh, la, rho) {
  if (x === 0 && y === 0) return 1 - lh * la * rho;
  if (x === 0 && y === 1) return 1 + lh * rho;
  if (x === 1 && y === 0) return 1 + la * rho;
  if (x === 1 && y === 1) return 1 - rho;
  return 1;
}
export function scoreMatrix(lh, la, rho = DC_RHO, max = 10) {
  const ph = poissonVec(lh, max), pa = poissonVec(la, max);
  const M = [];
  let s = 0;
  for (let i = 0; i <= max; i++) {
    M.push(new Float64Array(max + 1));
    for (let j = 0; j <= max; j++) { const p = ph[i] * pa[j] * Math.max(0, dcTau(i, j, lh, la, rho)); M[i][j] = p; s += p; }
  }
  for (let i = 0; i <= max; i++) for (let j = 0; j <= max; j++) M[i][j] /= s;
  return M;
}
export function outcome1x2(M) {
  let h = 0, d = 0, a = 0;
  for (let i = 0; i < M.length; i++) for (let j = 0; j < M.length; j++) { if (i > j) h += M[i][j]; else if (i === j) d += M[i][j]; else a += M[i][j]; }
  return { home: h, draw: d, away: a };
}
export function overProb(M, line) {
  let o = 0;
  for (let i = 0; i < M.length; i++) for (let j = 0; j < M.length; j++) if (i + j > line) o += M[i][j];
  return o;
}

// ---------- piyasa ----------
export function impliedProbs(odds) {
  if (!odds) return null;
  const r = { home: 1 / odds.home, draw: 1 / odds.draw, away: 1 / odds.away };
  const s = r.home + r.draw + r.away;
  const out = { home: r.home / s, draw: r.draw / s, away: r.away / s, margin: s - 1 };
  if (odds.ou && odds.ou.over && odds.ou.under) {
    const o = 1 / odds.ou.over, u = 1 / odds.ou.under;
    out.ou = { line: odds.ou.line, over: o / (o + u) };
  }
  return out;
}

// Piyasa olasılıklarını en iyi açıklayan gol beklentilerini bul (ızgara arama + ince ayar)
export function fitLambdasToMarket(imp) {
  const loss = (lh, la) => {
    const M = scoreMatrix(lh, la, DC_RHO, 9);
    const o = outcome1x2(M);
    let L = (o.home - imp.home) ** 2 + (o.draw - imp.draw) ** 2 + (o.away - imp.away) ** 2;
    if (imp.ou) L += 0.7 * (overProb(M, imp.ou.line) - imp.ou.over) ** 2;
    return L;
  };
  let best = [1.3, 1.1], bl = Infinity;
  for (let lh = 0.15; lh <= 4.6; lh += 0.075) for (let la = 0.15; la <= 4.6; la += 0.075) { const l = loss(lh, la); if (l < bl) { bl = l; best = [lh, la]; } }
  let step = 0.03;
  for (let round = 0; round < 3; round++) {
    const [ch, ca] = best;
    for (let lh = ch - step * 3; lh <= ch + step * 3; lh += step) for (let la = ca - step * 3; la <= ca + step * 3; la += step) {
      if (lh <= 0.05 || la <= 0.05) continue;
      const l = loss(lh, la); if (l < bl) { bl = l; best = [lh, la]; }
    }
    step /= 3;
  }
  return { lh: best[0], la: best[1], err: Math.sqrt(bl / 3) };
}

// ---------- düzeltmeler ----------
// H2H: geçmiş karşılaşmalardaki gol üretimi modele göre ne kadar farklı? (8 sanal maçlık önsel ile büzülür, ±%8 ile sınırlı)
export function h2hFactors(h2h, homeId, awayId, lh, la, asOf = Date.now()) {
  const recent = (h2h || []).filter((m) => asOf - Date.parse(m.date) < 6 * 365 * DAY).slice(0, 8);
  if (!recent.length) return { fh: 1, fa: 1, n: 0 };
  let gH = 0, gA = 0;
  for (const m of recent) {
    if (m.homeId === homeId) { gH += m.hg; gA += m.ag; } else if (m.homeId === awayId) { gH += m.ag; gA += m.hg; }
  }
  const n = recent.length, k = 8;
  const clamp = (x) => Math.min(1.08, Math.max(0.92, x));
  const fh = clamp((gH + k * lh) / ((n + k) * lh));
  const fa = clamp((gA + k * la) / ((n + k) * la));
  return { fh, fa, n, gH, gA };
}

// Eksik oyuncu etkisi: hücum, oyuncunun takım golüne katkı payıyla azalır; kaleci/defans eksikliği yenilen golü artırır.
// Katsayılar tahminidir ve arayüzde açıkça belirtilir.
export function absenceFactors(roster, absentIds) {
  if (!roster || !absentIds || !absentIds.size) return { attack: 1, defense: 1, list: [] };
  const teamG = roster.reduce((s, p) => s + p.goals, 0), teamA = roster.reduce((s, p) => s + p.assists, 0);
  const denom = teamG + 0.5 * teamA || 1;
  let share = 0, defPen = 1;
  const list = [];
  const maxStarts = Math.max(1, ...roster.map((p) => p.starts));
  for (const p of roster) {
    if (!absentIds.has(p.id)) continue;
    const s = (p.goals + 0.5 * p.assists) / denom;
    share += s;
    const regular = p.starts / maxStarts; // ne kadar düzenli ilk 11 oyuncusu
    if (p.pos === 'G') defPen *= 1 + 0.07 * regular;
    else if (p.pos === 'D') defPen *= 1 + 0.03 * regular;
    else if (p.pos === 'M') defPen *= 1 + 0.012 * regular;
    list.push({ ...p, share: s });
  }
  // 0,5: yerine oynayan oyuncu da katkı verir; kaybın tamamı değil yaklaşık yarısı yansır
  return { attack: Math.max(0.75, 1 - 0.5 * share), defense: Math.min(1.15, defPen), list };
}

// Lambda belirsizliği (log ölçekte varyans) — Monte Carlo'da parametre belirsizliği için
export function lambdaUncertainty(r, homeId, awayId, marketWeight) {
  const g = (o, t) => (o && o[t]) || 0;
  const vh = 1 / (g(r.scored, homeId) + 4) + 1 / (g(r.conceded, awayId) + 4);
  const va = 1 / (g(r.scored, awayId) + 4) + 1 / (g(r.conceded, homeId) + 4);
  const shrink = (1 - marketWeight) ** 2 + marketWeight ** 2 * 0.12;
  const cv = (v) => Math.min(0.38, Math.max(0.05, Math.sqrt(v * shrink)));
  return { cvH: cv(vh), cvA: cv(va) };
}

// ---------- tam tahmin hattı ----------
export function buildPrediction({ ratings, homeId, awayId, neutral, odds, h2h, absH, absA, marketWeight = 0.5 }) {
  const base = baseLambdas(ratings, homeId, awayId, neutral);
  const notes = [];
  let lh = base.lh, la = base.la;
  const dataH = (ratings.games && ratings.games[homeId]) || 0, dataA = (ratings.games && ratings.games[awayId]) || 0;
  if (!base.known) notes.push('Takımlardan en az birinin bu ligde yeterli maç verisi yok; model lig ortalamasına yaslanıyor.');

  const hf = h2hFactors(h2h, homeId, awayId, lh, la);
  lh *= hf.fh; la *= hf.fa;

  if (absH) { lh *= absH.attack; la *= absH.defense; }
  if (absA) { la *= absA.attack; lh *= absA.defense; }
  const model = { lh, la };

  const imp = impliedProbs(odds);
  let mkt = null, w = 0;
  if (imp) {
    mkt = fitLambdasToMarket(imp);
    // veri azsa piyasaya daha çok güven
    const dataW = Math.min(dataH, dataA);
    w = marketWeight;
    if (!base.known || dataW < 4) w = Math.max(w, 0.8);
    // eksik oyuncu işaretlendiyse, piyasa bunu bilmiyor olabilir: düzeltmeyi piyasa kısmına da uygula
    let mh = mkt.lh, ma = mkt.la;
    if (absH) { mh *= absH.attack; ma *= absH.defense; }
    if (absA) { ma *= absA.attack; mh *= absA.defense; }
    lh = Math.exp((1 - w) * Math.log(lh) + w * Math.log(mh));
    la = Math.exp((1 - w) * Math.log(la) + w * Math.log(ma));
  }
  const unc = lambdaUncertainty(ratings, homeId, awayId, w);
  const Mmodel = scoreMatrix(model.lh, model.la);
  return {
    lh, la, model, market: mkt, implied: imp, marketWeightUsed: w, h2h: hf, unc,
    modelProbs: outcome1x2(Mmodel), modelOver25: overProb(Mmodel, 2.5),
    finalMatrix: scoreMatrix(lh, la),
    dataH, dataA, notes,
    ratings: {
      home: { att: ratings.att[homeId] ?? 1, def: ratings.def[homeId] ?? 1 },
      away: { att: ratings.att[awayId] ?? 1, def: ratings.def[awayId] ?? 1 },
      muH: ratings.muH, muA: ratings.muA,
    },
  };
}

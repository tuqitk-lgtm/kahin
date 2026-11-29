// Kahin — Monte Carlo maç simülatörü (Web Worker).
// Her simülasyonda:
//  1) Gol beklentileri parametre belirsizliğiyle yeniden örneklenir (log-normal),
//  2) Her yarı için goller Poisson'dan çekilir (ilk yarı payı ~%44,5),
//  3) Dixon-Coles düşük skor bağımlılığı kabul-ret yöntemiyle uygulanır.
// Tohumlu rastgele sayı üreteci: aynı girdi = aynı sonuç (tekrarlanabilir).

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

self.onmessage = (ev) => {
  const { lh, la, cvH, cvA, rho, n, seed, firstHalfShare = 0.445, chunk = 250 } = ev.data;
  const rnd = mulberry32(seed >>> 0);
  const gauss = () => { let u = 0, v = 0; while (u === 0) u = rnd(); v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const pois = (l) => { // Knuth (l küçük) — futbolda yeterli
    if (l <= 0) return 0;
    const L = Math.exp(-l); let k = 0, p = 1;
    do { k++; p *= rnd(); } while (p > L);
    return k - 1;
  };
  const tau = (x, y, a, b) => {
    if (x === 0 && y === 0) return 1 - a * b * rho;
    if (x === 0 && y === 1) return 1 + a * rho;
    if (x === 1 && y === 0) return 1 + b * rho;
    if (x === 1 && y === 1) return 1 - rho;
    return 1;
  };

  const MAX = 10;
  const scores = new Uint32Array((MAX + 1) * (MAX + 1));
  const htft = new Uint32Array(9); // [ht 0..2 (1,X,2)] * 3 + ft
  const totals = new Uint32Array(MAX * 2 + 1);
  let h = 0, d = 0, a = 0, btts = 0;
  const lamSamples = [];
  let i = 0;

  const step = () => {
    const end = Math.min(n, i + chunk);
    for (; i < end; i++) {
      // parametre belirsizliği (ortalama korunacak şekilde log-normal)
      const sh = lh * Math.exp(cvH * gauss() - (cvH * cvH) / 2);
      const sa = la * Math.exp(cvA * gauss() - (cvA * cvA) / 2);
      const maxT = Math.max(1, 1 - sh * sa * rho, 1 + sh * rho, 1 + sa * rho, 1 - rho);
      let h1, h2, a1, a2, x, y;
      for (let guard = 0; guard < 50; guard++) {
        h1 = pois(sh * firstHalfShare); h2 = pois(sh * (1 - firstHalfShare));
        a1 = pois(sa * firstHalfShare); a2 = pois(sa * (1 - firstHalfShare));
        x = h1 + h2; y = a1 + a2;
        // kabul-ret: her skor tau/maxT olasılıkla kabul edilir (tau=1 olanlar dahil) → hedef dağılım tam olarak DC olur
        if (rnd() * maxT <= tau(x, y, sh, sa)) break;
      }
      const cx = Math.min(MAX, x), cy = Math.min(MAX, y);
      scores[cx * (MAX + 1) + cy]++;
      totals[Math.min(MAX * 2, x + y)]++;
      if (x > y) h++; else if (x === y) d++; else a++;
      if (x > 0 && y > 0) btts++;
      const ht = h1 > a1 ? 0 : h1 === a1 ? 1 : 2;
      const ft = x > y ? 0 : x === y ? 1 : 2;
      htft[ht * 3 + ft]++;
      if (lamSamples.length < 400 && i % Math.max(1, Math.floor(n / 400)) === 0) lamSamples.push([sh, sa]);
    }
    if (i < n) {
      self.postMessage({ type: 'progress', done: i, n, live: { h, d, a } });
      setTimeout(step, 0);
    } else {
      self.postMessage({ type: 'done', n, h, d, a, btts, scores: Array.from(scores), htft: Array.from(htft), totals: Array.from(totals), max: MAX, lamSamples, seed });
    }
  };
  step();
};

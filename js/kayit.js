// Kahin — maç öncesi tahmin kaydı: kod sistemi, isabet değerlendirmesi ve özet istatistikler.
// Hem uygulama (Canlı Karne, Öne Çıkanlar, Kupon) hem de sunucu tarafı kaydedici (kahin-proxy/tools/servis.mjs) kullanır.

// Tahmin kodları → Türkçe ad
export const KOD_AD = {
  MS1: 'MS 1', MSX: 'MS X', MS2: 'MS 2', '1X': 'ÇŞ 1X', X2: 'ÇŞ X2', 12: 'ÇŞ 12',
  U15: '1,5 Üst', A15: '1,5 Alt', U25: '2,5 Üst', A25: '2,5 Alt', U35: '3,5 Üst', A35: '3,5 Alt',
  KGV: 'KG Var', KGY: 'KG Yok',
};

// verdict() çıktısındaki seçimleri koda çevir
export function kodla(x) {
  if (!x) return null;
  const k = x.key || '';
  if (k === '1') return 'MS1'; if (k === 'X') return 'MSX'; if (k === '2') return 'MS2';
  if (k === '1X' || k === 'X2' || k === '12') return k;
  const l = (x.short || x.label || '').replace(/\s+/g, ' ');
  const m = l.match(/(\d),5 (Üst|Alt)/);
  if (m) return (m[2] === 'Üst' ? 'U' : 'A') + m[1] + '5';
  if (/KG Var/.test(l)) return 'KGV';
  if (/KG Yok/.test(l)) return 'KGY';
  return null;
}

// Bir kod, h-a skorunda tuttu mu?
export function tuttu(kod, h, a) {
  if (h == null || a == null) return null;
  const t = h + a;
  switch (kod) {
    case 'MS1': return h > a; case 'MSX': return h === a; case 'MS2': return h < a;
    case '1X': return h >= a; case 'X2': return h <= a; case '12': return h !== a;
    case 'KGV': return h > 0 && a > 0; case 'KGY': return h === 0 || a === 0;
    default: {
      const m = /^([UA])(\d)5$/.exec(kod || '');
      if (!m) return null;
      const line = +m[2] + 0.5;
      return m[1] === 'U' ? t > line : t < line;
    }
  }
}

// Kaydın 1X2 olasılıklarından Brier skoru (düşük iyi)
export function brier(k) {
  if (!k.s || !k.p) return null;
  const o = k.s[0] > k.s[1] ? [1, 0, 0] : k.s[0] === k.s[1] ? [0, 1, 0] : [0, 0, 1];
  return (k.p[0] - o[0]) ** 2 + (k.p[1] - o[1]) ** 2 + (k.p[2] - o[2]) ** 2;
}

// Bitmiş kayıtlardan özet: ana tahmin, gol tahmini, en güvenli seçim, 1X2 favori isabeti, Brier
export function ozetle(kayitlar) {
  const z = { n: 0, ana: [0, 0], gol: [0, 0], guv: [0, 0], fav: [0, 0], yuksek: [0, 0], brier: 0 };
  for (const k of kayitlar) {
    if (!k.s) continue;
    z.n++;
    const [h, a] = k.s;
    const add = (arr, ok) => { if (ok == null) return; arr[1]++; if (ok) arr[0]++; };
    add(z.ana, tuttu(k.a && k.a[0], h, a));
    add(z.gol, tuttu(k.g && k.g[0], h, a));
    add(z.guv, tuttu(k.e && k.e[0], h, a));
    if (k.p) {
      const i = k.p.indexOf(Math.max(...k.p));
      add(z.fav, tuttu(['MS1', 'MSX', 'MS2'][i], h, a));
      if (k.p[i] >= 0.6) add(z.yuksek, tuttu(['MS1', 'MSX', 'MS2'][i], h, a));
    }
    z.brier += brier(k) || 0;
  }
  z.brier = z.n ? z.brier / z.n : null;
  return z;
}

// Kayıt biçimi (kısa alan adları; dosya küçük kalsın):
// { id, l: lig slug, h: ev, d: dep, hi, di: takım id, t: başlama ISO, k: kayıt zamanı ISO, r: resmi 11 (0/1),
//   o: oran kaynağı, p: [p1, pX, p2], u: 2,5 üst olasılığı, b: KG var olasılığı, x: [xg ev, xg dep],
//   a: [kod, p] ana tahmin, g: [kod, p] gol tahmini, e: [kod, p] en güvenli, sk: "1-0" en olası skor, c: güven puanı,
//   s: [ev gol, dep gol] sonuç (bitince), st: 'pre' | 'in' | 'post' | 'ert' }

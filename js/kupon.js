// Kahin — kupon takibi (yalnızca bu cihazda saklanır; Kahin bahis oynatmaz, yalnızca takip eder).
import { getSummary } from './api.js';
import { tuttu } from './kayit.js';

const KEY = 'kahin:kupon:v1';
const bos = () => ({ aktif: [], gecmis: [], limit: 0 });

export function yukle() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && Array.isArray(v.aktif) ? { ...bos(), ...v } : bos(); } catch { return bos(); }
}
function kaydet(v) { localStorage.setItem(KEY, JSON.stringify(v)); dinleyiciler.forEach((f) => f(v)); }
const dinleyiciler = new Set();
export const dinle = (f) => { dinleyiciler.add(f); return () => dinleyiciler.delete(f); };

// Simülasyon sonucundan kod → olasılık
export function olasiliklar(sim) {
  return {
    MS1: sim.home.p, MSX: sim.draw.p, MS2: sim.away.p, '1X': sim.dc1X.p, X2: sim.dcX2.p, 12: sim.dc12.p,
    U15: sim.over[1.5].p, A15: sim.under[1.5].p, U25: sim.over[2.5].p, A25: sim.under[2.5].p, U35: sim.over[3.5].p, A35: sim.under[3.5].p,
    KGV: sim.bttsYes.p, KGY: sim.bttsNo.p,
  };
}
// iddaa (Maçkolik) oranı varsa koda karşılık gelen oran
export function iddaaOrani(iddaa, kod) {
  if (!iddaa) return null;
  const m = { MS1: iddaa.home, MSX: iddaa.draw, MS2: iddaa.away, U25: iddaa.ou && iddaa.ou.over, A25: iddaa.ou && iddaa.ou.under };
  return m[kod] || null;
}

export function secimVar(id) { const k = yukle().aktif.find((x) => x.id === String(id)); return k ? k.kod : null; }

// Aynı maçtan tek seçim (yenisi eskisinin yerine geçer)
export function ekle(sec) {
  const v = yukle();
  const i = v.aktif.findIndex((x) => x.id === String(sec.id));
  if (i >= 0 && v.aktif[i].kod === sec.kod) { v.aktif.splice(i, 1); kaydet(v); return false; }
  const s = { ...sec, id: String(sec.id) };
  if (i >= 0) v.aktif[i] = s; else v.aktif.push(s);
  kaydet(v); return true;
}
export function cikar(id) { const v = yukle(); v.aktif = v.aktif.filter((x) => x.id !== String(id)); kaydet(v); }
export function oranAyarla(id, oran) { const v = yukle(); const s = v.aktif.find((x) => x.id === String(id)); if (s) { s.oran = oran > 1 ? oran : null; kaydet(v); } }
export function limitAyarla(tl) { const v = yukle(); v.limit = Math.max(0, Math.round(+tl || 0)); kaydet(v); }

export function toplamOran(secimler) { return secimler.every((s) => s.oran > 1) && secimler.length ? secimler.reduce((a, s) => a * s.oran, 1) : null; }
// Kahin'e göre kuponun tutma olasılığı (maçlar birbirinden bağımsız varsayılır)
export const birlesikOlasilik = (secimler) => secimler.reduce((a, s) => a * (s.p || 0), 1);

export function buAyHarcanan(v = yukle()) {
  const ay = new Date().toISOString().slice(0, 7);
  return v.gecmis.filter((k) => (k.tarih || '').slice(0, 7) === ay).reduce((a, k) => a + (k.tutar || 0), 0);
}

export function kuponOlustur(tutar) {
  const v = yukle();
  if (!v.aktif.length) return null;
  const k = { no: Date.now().toString(36), tarih: new Date().toISOString(), tutar: Math.max(0, +tutar || 0), secimler: v.aktif.map((s) => ({ ...s, sonuc: null, skor: null })), durum: 'bekliyor' };
  k.oran = toplamOran(k.secimler);
  k.olas = birlesikOlasilik(k.secimler);
  v.gecmis.unshift(k); v.aktif = [];
  kaydet(v); return k;
}
export function kuponSil(no) { const v = yukle(); v.gecmis = v.gecmis.filter((k) => k.no !== no); kaydet(v); }

// Bekleyen kuponları gerçek sonuçlarla sonuçlandır
export async function sonuclandir() {
  const v = yukle();
  let degisti = false;
  for (const k of v.gecmis) {
    if (k.durum !== 'bekliyor') continue;
    for (const s of k.secimler) {
      if (s.sonuc != null || Date.parse(s.t) > Date.now() - 100 * 60e3) continue;
      try {
        const sum = await getSummary(s.slug, s.id, { force: true });
        const nm = sum.status.name || '';
        if (/POSTPONED|CANCELED|ABANDONED/.test(nm)) { s.sonuc = 'iptal'; degisti = true; continue; }
        if (sum.status.state === 'post' && sum.status.completed) {
          s.skor = [sum.home.score, sum.away.score];
          s.sonuc = tuttu(s.kod, sum.home.score, sum.away.score) ? 'tuttu' : 'yattı';
          degisti = true;
        }
      } catch { /* sonra tekrar */ }
    }
    if (k.secimler.some((s) => s.sonuc === 'yattı')) { k.durum = 'kaybetti'; degisti = true; }
    else if (k.secimler.every((s) => s.sonuc === 'tuttu' || s.sonuc === 'iptal')) {
      k.durum = 'kazandı';
      const aktif = k.secimler.filter((s) => s.sonuc === 'tuttu');
      k.kazanc = k.oran && aktif.every((s) => s.oran > 1) ? Math.round(k.tutar * aktif.reduce((a, s) => a * s.oran, 1) * 100) / 100 : null;
      degisti = true;
    }
  }
  if (degisti) kaydet(v);
  return v;
}

// Kahin — kişisel bildirim tercihleri: favori takımlar, takip edilen maçlar, ligler.
// Her telefon kendine özel, rastgele bir ntfy konusu üretir (hesap yok, kişisel bilgi yok).
// Tercihler, Kahin servisinin (GitHub Actions) okuduğu kayıt konusuna gönderilir; servis bildirimleri yalnızca bu konuya yollar.
import { NTFY_KAYIT } from './config.js';

const KEY = 'kahin:bildirim:v1';
const rastgele = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((x) => 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]).join(''); };

let P = null;
export function tercihler() {
  if (P) return P;
  try { P = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { P = null; }
  if (!P || !/^kahin-u-[a-z0-9]{12}$/.test(P.konu || '')) P = { konu: 'kahin-u-' + rastgele(12), ligler: [], takimlar: [], maclar: [], sabah: true, gonderim: 0 };
  P.ligler = P.ligler || []; P.takimlar = P.takimlar || []; P.maclar = P.maclar || [];
  return P;
}
const dinleyiciler = new Set();
export const dinle = (f) => { dinleyiciler.add(f); return () => dinleyiciler.delete(f); };

let zaman = null;
function kaydet() {
  localStorage.setItem(KEY, JSON.stringify(P));
  dinleyiciler.forEach((f) => f(P));
  clearTimeout(zaman);
  zaman = setTimeout(() => gonder().catch(() => {}), 1200);
}

// Geçmiş maçları temizle (başlamasından 1 gün sonra)
function temizle() { const s = Date.now() - 864e5; P.maclar = P.maclar.filter((m) => !m.t || Date.parse(m.t) > s); }

export async function gonder() {
  tercihler(); temizle();
  const govde = {
    v: 1, konu: P.konu, sabah: !!P.sabah,
    ligler: P.ligler.slice(0, 20),
    takimlar: P.takimlar.slice(0, 60).map((t) => t.id),
    maclar: P.maclar.slice(-80).map((m) => [m.s, m.l || '', m.id]),
  };
  const r = await fetch('https://ntfy.sh/' + NTFY_KAYIT, { method: 'POST', body: JSON.stringify(govde) });
  if (!r.ok) throw new Error('kayıt ' + r.status);
  P.gonderim = Date.now();
  localStorage.setItem(KEY, JSON.stringify(P));
}

// Uygulama açılışında: tercih varsa günde bir kez yeniden gönder (servis kaydı her zaman güncel kalsın)
export function gunlukYenile() {
  tercihler();
  const bos = !P.ligler.length && !P.takimlar.length && !P.maclar.length && !P.sabah;
  if (!bos && Date.now() - (P.gonderim || 0) > 20 * 3600e3) gonder().catch(() => {});
}

export const takimVar = (id) => tercihler().takimlar.some((t) => t.id === String(id));
export const macVar = (s, id) => tercihler().maclar.some((m) => m.s === s && m.id === String(id));
export const ligVar = (slug) => tercihler().ligler.includes(slug);

export function takimDegistir(t) {
  tercihler();
  const id = String(t.id);
  if (takimVar(id)) P.takimlar = P.takimlar.filter((x) => x.id !== id);
  else P.takimlar.push({ id, ad: t.name || t.ad || '', logo: t.logo || '' });
  kaydet(); return takimVar(id);
}
// m: { s: 'e' (ESPN) | 'mk' (Maçkolik), l: lig slug (ESPN), id, h, d, t }
export function macDegistir(m) {
  tercihler();
  const id = String(m.id);
  if (macVar(m.s, id)) P.maclar = P.maclar.filter((x) => !(x.s === m.s && x.id === id));
  else P.maclar.push({ s: m.s, l: m.l || '', id, h: m.h || '', d: m.d || '', t: m.t || '' });
  kaydet(); return macVar(m.s, id);
}
export function ligDegistir(slug) {
  tercihler();
  P.ligler = ligVar(slug) ? P.ligler.filter((x) => x !== slug) : [...P.ligler, slug];
  kaydet(); return ligVar(slug);
}
export function sabahDegistir() { tercihler(); P.sabah = !P.sabah; kaydet(); return P.sabah; }

// Kurulumu denemek için doğrudan bu telefonun konusuna deneme bildirimi
export async function denemeBildirimi() {
  const r = await fetch('https://ntfy.sh/', { method: 'POST', body: JSON.stringify({ topic: tercihler().konu, title: '✅ Kahin bildirimleri çalışıyor', message: 'Bu bir deneme bildirimidir. Favori takımlarının ve takip ettiğin maçların bildirimleri buraya gelecek.', tags: ['soccer'] }) });
  if (!r.ok) throw new Error('ntfy ' + r.status);
}

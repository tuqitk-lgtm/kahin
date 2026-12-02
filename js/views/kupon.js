// Kahin — Kupon: seçimleri topla, Kahin olasılığı ve iddaa oranıyla değerlendir, sonuçları otomatik işle, harcama sınırı.
import { KOD_AD } from '../kayit.js';
import { yukle, cikar, oranAyarla, limitAyarla, toplamOran, birlesikOlasilik, buAyHarcanan, kuponOlustur, kuponSil, sonuclandir, dinle } from '../kupon.js';
import { esc, pct, dec, fmtTime, fmtDate, toast } from '../ui.js';

let root, tutar = '';
const TL = (x) => (x == null ? '–' : Number(x).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' ₺');

export function mount(el) {
  root = el;
  root.innerHTML = `<div class="largetitle"><div><div class="sub">Takip · harcama sınırı</div><h1>Kupon</h1></div></div><div id="kp-body"></div>`;
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('input', (e) => { if (e.target.id === 'kp-tutar') { tutar = e.target.value; ozetGuncelle(); } });
  dinle(() => { if (root.offsetParent !== null) render(); });
  render();
  sonuclandir().then(render).catch(() => {});
}
export function onShow() { render(); sonuclandir().then(render).catch(() => {}); }

function onClick(e) {
  const x = e.target.closest('[data-cikar]');
  if (x) { cikar(x.dataset.cikar); return; }
  const m = e.target.closest('[data-kpm]');
  if (m && !e.target.closest('input')) { location.hash = `#/m/${encodeURIComponent(m.dataset.kps)}/${m.dataset.kpm}`; return; }
  if (e.target.closest('#kp-kaydet')) {
    const v = yukle();
    const t = Math.max(0, +String(tutar).replace(',', '.') || 0);
    if (v.limit && buAyHarcanan(v) + t > v.limit && !confirm(`Bu ay belirlediğin ${TL(v.limit)} sınırı aşılacak (bu ay: ${TL(buAyHarcanan(v))}). Yine de kaydedilsin mi?`)) return;
    const k = kuponOlustur(t);
    if (k) { tutar = ''; toast('Kupon kaydedildi; sonuçlar maçlar bitince otomatik işlenir'); }
    return;
  }
  const sil = e.target.closest('[data-ksil]');
  if (sil && confirm('Bu kupon geçmişten silinsin mi?')) { kuponSil(sil.dataset.ksil); return; }
}
function onChange(e) {
  const o = e.target.closest('[data-oran]');
  if (o) { oranAyarla(o.dataset.oran, +String(o.value).replace(',', '.')); return; }
  if (e.target.id === 'kp-limit') { limitAyarla(String(e.target.value).replace(',', '.')); toast('Aylık sınır kaydedildi'); }
}

function ozetGuncelle() {
  const v = yukle();
  const box = root.querySelector('#kp-ozet');
  if (box) box.innerHTML = ozetHTML(v);
}
function ozetHTML(v) {
  const o = toplamOran(v.aktif), p = birlesikOlasilik(v.aktif);
  const t = Math.max(0, +String(tutar).replace(',', '.') || 0);
  const ev = o ? p * o - 1 : null;
  return `<table class="tbl">
    <tr><td class="dim">Toplam oran</td><td>${o ? dec(o) : 'oranları gir'}</td></tr>
    <tr><td class="dim">Kahin’e göre tutma olasılığı</td><td><b>${pct(p, p < 0.1 ? 1 : 0)}</b></td></tr>
    ${o ? `<tr><td class="dim">Adil oran (Kahin)</td><td>${p > 0 ? dec(1 / p) : '–'}</td></tr>
    <tr><td class="dim">Beklenen değer</td><td style="color:${ev > 0 ? 'var(--a1)' : 'var(--red)'}">${ev > 0 ? '+' : ''}${pct(ev, 1)}</td></tr>` : ''}
    ${o && t ? `<tr><td class="dim">Olası kazanç</td><td>${TL(t * o)}</td></tr>` : ''}
  </table>
  ${o && ev < 0 ? `<div class="disc" style="font-size:11.5px;color:var(--muted);margin-top:6px">Beklenen değer negatif: Kahin’e göre bu oranlar kuponun gerçek riskini karşılamıyor.</div>` : ''}
  ${v.aktif.length >= 4 ? `<div class="warnrow" style="margin-top:8px">⚠️ Maç sayısı arttıkça tutma olasılığı hızla düşer (${v.aktif.length} maç: ${pct(p, 1)}).</div>` : ''}`;
}

function render() {
  if (!root) return;
  const v = yukle();
  const ay = buAyHarcanan(v);
  let out = '';
  // aktif kupon
  if (!v.aktif.length) {
    out += `<div class="card"><h3>Aktif kupon</h3><p class="p-txt" style="margin:0">Kupon boş. Bir maçın <b>Tahmin</b> sekmesindeki “Kupona ekle” bölümünden seçim ekleyebilirsin.</p></div>`;
  } else {
    out += `<div class="card"><h3>Aktif kupon <span class="hint">${v.aktif.length} maç</span></h3>
      ${v.aktif.map((s) => `<div class="kup-item" data-kpm="${esc(s.id)}" data-kps="${esc(s.slug)}">
        <div class="o">${esc(s.h)} – ${esc(s.d)}<small>${esc(fmtDate(s.t, { day: 'numeric', month: 'short' }))} ${esc(fmtTime(s.t))} · <b>${esc(KOD_AD[s.kod] || s.kod)}</b> · Kahin ${pct(s.p)}</small></div>
        <input inputmode="decimal" placeholder="oran" data-oran="${esc(s.id)}" value="${s.oran ? dec(s.oran) : ''}" aria-label="Oran">
        <button class="kup-x" data-cikar="${esc(s.id)}" aria-label="Çıkar">×</button></div>`).join('')}
      <div id="kp-ozet" style="margin-top:8px">${ozetHTML(v)}</div>
      <div style="display:flex;gap:8px;margin-top:10px"><input id="kp-tutar" class="kup-num" inputmode="decimal" placeholder="Tutar (₺)" value="${esc(tutar)}"></div>
      <button class="btn" id="kp-kaydet" style="margin-top:10px">Kuponu kaydet ve takip et</button></div>`;
  }
  // harcama sınırı
  const asim = v.limit && ay > v.limit;
  out += `<div class="card"><h3>Aylık harcama sınırı</h3>
    <div style="display:flex;gap:10px;align-items:center"><input id="kp-limit" class="kup-num" inputmode="numeric" placeholder="ör. 500" value="${v.limit || ''}"><span style="color:var(--muted);font-weight:700">₺</span></div>
    <p class="p-txt" style="margin:8px 0 0">Bu ay kaydedilen kuponlar: <b style="color:${asim ? 'var(--red)' : 'inherit'}">${TL(ay)}</b>${v.limit ? ` / ${TL(v.limit)}` : ''}.${asim ? ' Sınırı aştın — ara vermek iyi bir fikir olabilir.' : ''}</p>
    ${v.limit ? `<div class="bar" style="margin-top:8px"><i style="width:${Math.min(100, (ay / v.limit) * 100)}%;background:${asim ? 'var(--red)' : 'var(--a1)'}"></i></div>` : ''}</div>`;
  // geçmiş
  if (v.gecmis.length) {
    const biten = v.gecmis.filter((k) => k.durum !== 'bekliyor');
    const yatirilan = biten.reduce((a, k) => a + (k.tutar || 0), 0), donen = biten.reduce((a, k) => a + (k.kazanc || 0), 0);
    out += `<div class="card"><h3>Kuponlarım <span class="hint">${v.gecmis.length}</span></h3>
      ${biten.length ? `<p class="p-txt">Sonuçlanan ${biten.length} kupon: ${biten.filter((k) => k.durum === 'kazandı').length} kazandı · yatırılan ${TL(yatirilan)} · dönen ${TL(donen)} · net <b style="color:${donen - yatirilan >= 0 ? 'var(--a1)' : 'var(--red)'}">${TL(donen - yatirilan)}</b></p>` : ''}
      ${v.gecmis.slice(0, 30).map((k) => `<div style="border-top:1px solid var(--stroke);padding:10px 0">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b style="font-size:14px">${esc(fmtDate(k.tarih, { day: 'numeric', month: 'short' }))} · ${k.secimler.length} maç${k.oran ? ' · oran ' + dec(k.oran) : ''}${k.tutar ? ' · ' + TL(k.tutar) : ''}</b>
          <span><span class="kup-st ${k.durum === 'kazandı' ? 'w' : k.durum === 'kaybetti' ? 'l' : 'b'}">${k.durum === 'kazandı' ? 'Kazandı' + (k.kazanc ? ' ' + TL(k.kazanc) : '') : k.durum === 'kaybetti' ? 'Kaybetti' : 'Bekliyor'}</span> <button class="kup-x" data-ksil="${esc(k.no)}" aria-label="Sil">×</button></span></div>
        ${k.secimler.map((s) => `<div style="font-size:12.5px;color:var(--muted);font-weight:600;margin-top:4px">${s.sonuc === 'tuttu' ? '✅' : s.sonuc === 'yattı' ? '❌' : s.sonuc === 'iptal' ? '↩️' : '⏳'} ${esc(s.h)} – ${esc(s.d)} · ${esc(KOD_AD[s.kod] || s.kod)}${s.skor ? ` · ${s.skor[0]}-${s.skor[1]}` : ''}</div>`).join('')}
        <div style="font-size:11.5px;color:var(--muted);margin-top:4px">Kahin olasılığı ${pct(k.olas, k.olas < 0.1 ? 1 : 0)}</div></div>`).join('')}</div>`;
  }
  out += `<div class="card"><h3>Sorumlu oyun</h3><p class="p-txt" style="margin:0">Kahin bahis oynatmaz; kuponlar yalnızca bu telefonda saklanır. Tahminler olasılıktır, kesinlik değildir. Kaybetmeyi göze alamayacağın parayla oynama. Yardım için: Yeşilay Danışmanlık Merkezi <b>115</b>. 18 yaş altına uygun değildir.</p></div>`;
  root.querySelector('#kp-body').innerHTML = out;
}

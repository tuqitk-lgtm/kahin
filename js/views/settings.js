// Kahin — Ayarlar
import { LEAGUES, APP_VERSION, DEFAULT_SETTINGS } from '../config.js';
import { getStandings } from '../api.js';
import { tercihler, takimDegistir, macDegistir, ligDegistir, sabahDegistir, takimVar, ligVar, denemeBildirimi, gonder } from '../bildirim.js';
import { clearCache } from '../api.js';
import { clearRatings } from '../engine.js';
import { esc, settings, saveSettings, toast } from '../ui.js';

let root, trAcik = false, trTakimlar = null;
const SIMS = [5000, 10000, 25000, 50000];

export function mount(el) {
  root = el;
  render();
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
}

function render() {
  const mw = Math.round(settings.marketWeight * 100);
  root.innerHTML = `<div class="largetitle"><div><div class="sub">Kahin ${APP_VERSION}</div><h1>Ayarlar</h1></div></div>
  ${bildirimHTML()}
  <div class="list-h">Simülasyon</div>
  <div class="list">
    <div class="li"><div class="l"><b>Simülasyon sayısı</b><small>Maç başına kaç kez oynatılacak. Daha fazlası simülasyon hatasını azaltır.</small></div></div>
    <div class="li" style="border-top:0;padding-top:0"><div class="segc" style="width:100%">${SIMS.map((n) => `<button data-sims="${n}" class="${settings.sims === n ? 'on' : ''}">${n.toLocaleString('tr-TR')}</button>`).join('')}</div></div>
    <div class="li"><div class="l"><b>Piyasa ağırlığı: %${mw}</b><small>Oran varsa, nihai tahminde bahis piyasasının payı. %0 = yalnızca istatistik model. Az veri olan maçlarda otomatik artar.</small><input type="range" min="0" max="100" step="5" value="${mw}" id="s-mw" style="margin-top:12px"></div></div>
    <div class="li"><div class="l"><b>Form hafızası: ${settings.halfLifeDays} gün</b><small>Bir maçın etkisinin yarıya indiği süre. Kısa = güncel forma duyarlı, uzun = istikrarlı.</small><input type="range" min="45" max="365" step="15" value="${settings.halfLifeDays}" id="s-hl" style="margin-top:12px"></div></div>
  </div>
  <div class="list-h">Favori ligler</div>
  <div class="list">${LEAGUES.map((l) => `<div class="li" data-fav="${l.slug}" role="button"><div class="l"><b>${l.flag} ${esc(l.name)}</b><small>${esc(l.country)}</small></div><div class="tgl plain ${settings.favorites.includes(l.slug) ? 'on' : ''}"></div></div>`).join('')}</div>
  <div class="list-h">Veri</div>
  <div class="list"><div class="li"><div class="l"><b>Önbelleği temizle</b><small>Tüm maç ve lig verilerini yeniden indirir.</small></div></div>
    <div class="li" style="border-top:0;padding-top:0"><button class="btn ghost" id="s-clear">Önbelleği temizle</button></div>
    <div class="li"><div class="l"><b>Varsayılanlara dön</b></div><button class="btn ghost" id="s-reset" style="width:auto;padding:10px 16px">Sıfırla</button></div></div>
  <div class="list-h">iPhone’a kurulum</div>
  <div class="card"><p class="p-txt">Safari’de bu sayfayı açıkken alttaki <b>Paylaş</b> düğmesine dokun → <b>Ana Ekrana Ekle</b>. Kahin, ana ekranında kendi ikonuyla, tam ekran bir uygulama olarak açılır.</p></div>
  <div class="list-h">Sorumlu oyun</div>
  <div class="card"><p class="p-txt">Kahin bir analiz aracıdır; kesin sonuç vaat etmez ve hiçbir model geleceği bilemez. Bahis oynuyorsan yalnızca kaybetmeyi göze alabileceğin tutarla ve yasal sitelerde oyna. 18 yaş altı için uygun değildir.</p>
    <p class="p-txt">Kumar bağımlılığı için ücretsiz destek: <b>Yeşilay Danışmanlık Merkezi (YEDAM) — 115</b></p></div>
  <div class="foot">Kahin ${APP_VERSION} · Veri: ESPN açık futbol veri servisi<br>Model: zaman ağırlıklı Poisson + Dixon-Coles + Monte Carlo</div>`;
}

function onClick(e) {
  if (e.target.closest('#s-copy')) {
    const done = () => toast('Konu adı kopyalandı — ntfy uygulamasına yapıştır');
    if (navigator.clipboard) navigator.clipboard.writeText(tercihler().konu).then(done, () => toast('Kopyalanamadı; konu adını elle seç'));
    return;
  }
  if (e.target.closest('#s-test')) { denemeBildirimi().then(() => toast('Deneme bildirimi gönderildi — telefonuna geldi mi?'), () => toast('Gönderilemedi; internet bağlantını kontrol et')); return; }
  const bt = e.target.closest('[data-bteam]');
  if (bt) { takimDegistir({ id: bt.dataset.bteam, name: bt.dataset.bname, logo: bt.dataset.blogo }); render(); return; }
  const bm = e.target.closest('[data-bmac]');
  if (bm) { const [s0, id] = bm.dataset.bmac.split('|'); macDegistir({ s: s0, id }); render(); return; }
  const bl = e.target.closest('[data-blig]');
  if (bl) { ligDegistir(bl.dataset.blig); render(); return; }
  if (e.target.closest('#s-sabah')) { sabahDegistir(); render(); return; }
  if (e.target.closest('#s-trteams')) { trAcik = !trAcik; render(); if (trAcik && !trTakimlar) getStandings('tur.1').then((st) => { trTakimlar = st.groups.flatMap((g) => g.entries.map((x) => x.team)).sort((x, y) => x.name.localeCompare(y.name, 'tr')); render(); }).catch(() => toast('Takım listesi alınamadı')); return; }
  const s = e.target.closest('[data-sims]');
  if (s) { saveSettings({ sims: Number(s.dataset.sims) }); render(); toast(`Simülasyon sayısı: ${Number(s.dataset.sims).toLocaleString('tr-TR')}`); return; }
  const f = e.target.closest('[data-fav]');
  if (f) {
    const slug = f.dataset.fav;
    const favs = settings.favorites.includes(slug) ? settings.favorites.filter((x) => x !== slug) : [...settings.favorites, slug];
    saveSettings({ favorites: favs });
    f.querySelector('.tgl').classList.toggle('on');
    return;
  }
  if (e.target.closest('#s-clear')) { clearCache(); clearRatings(); toast('Önbellek temizlendi'); return; }
  if (e.target.closest('#s-reset')) { saveSettings({ ...DEFAULT_SETTINGS }); clearRatings(); render(); toast('Varsayılan ayarlar yüklendi'); }
}

function onInput(e) {
  if (e.target.id === 's-mw') { saveSettings({ marketWeight: Number(e.target.value) / 100 }); e.target.closest('.l').querySelector('b').textContent = `Piyasa ağırlığı: %${e.target.value}`; }
  if (e.target.id === 's-hl') { saveSettings({ halfLifeDays: Number(e.target.value) }); clearRatings(); e.target.closest('.l').querySelector('b').textContent = `Form hafızası: ${e.target.value} gün`; }
}

// ---------------- Kişisel bildirimler ----------------
function bildirimHTML() {
  const P = tercihler();
  const ligSec = ['tur.1', 'tur.2', 'uefa.champions', 'uefa.europa', 'uefa.europa.conf'];
  const L = (slug) => LEAGUES.find((l) => l.slug === slug) || { flag: '⚽', name: slug };
  const gelecek = P.maclar.filter((m) => !m.t || Date.parse(m.t) > Date.now() - 3 * 3600e3);
  return `<div class="list-h">Bildirimlerim</div>
  <div class="card"><p class="p-txt"><b>Favori takımlarının</b> ve <b>takip ettiğin maçların</b> bildirimleri telefonuna gelir: ilk 11'ler (maçtan ~1 saat önce), başlama, goller, kırmızı kart, devre (güncel Kahin tahminiyle) ve maç sonu (tahmin tuttu mu?). Bilgisayar kapalıyken de çalışır; ücretsizdir, hesap gerekmez.</p>
    <p class="p-txt" style="margin-bottom:6px"><b>Kurulum (bir kez):</b></p>
    <p class="p-txt" style="margin:0 0 4px">1) App Store'dan ücretsiz <b>ntfy</b> uygulamasını indir.</p>
    <p class="p-txt" style="margin:0 0 4px">2) ntfy'yi aç, sağ üstteki <b>+</b> düğmesine dokun.</p>
    <p class="p-txt" style="margin:0 0 4px">3) “Topic” kutusuna <b>sana özel</b> aşağıdaki konu adını yapıştır, <b>Subscribe</b>'a dokun.</p>
    <p class="p-txt">4) Bildirim izni sorulursa <b>İzin Ver</b>, sonra aşağıdan <b>Deneme gönder</b>'e dokun.</p>
    <div style="display:flex;gap:8px;align-items:center"><code style="flex:1;background:var(--card2);border:1px solid var(--stroke);border-radius:12px;padding:11px 12px;font-size:14px;font-weight:750;user-select:all;overflow:hidden;text-overflow:ellipsis">${esc(P.konu)}</code><button class="btn" id="s-copy" style="width:auto;padding:11px 14px;font-size:14px">Kopyala</button></div>
    <button class="btn ghost" id="s-test" style="margin-top:10px">Deneme gönder</button>
    <p class="p-txt" style="margin:10px 0 0;font-size:12.5px">Konu adı rastgeledir ve bu telefona özeldir; kişisel bilgi içermez. Takım eklemek için herhangi bir maçın sayfasında takımın yanındaki <b>☆</b> işaretine, maçı takip etmek için <b>🔔</b> düğmesine dokun.</p></div>
  <div class="list">
    <div class="li" id="s-sabah" role="button"><div class="l"><b>🌟 Sabah özeti</b><small>Her sabah 10:00'da günün öne çıkan 5 tahmini</small></div><div class="tgl plain ${P.sabah ? 'on' : ''}"></div></div>
    ${ligSec.map((slug) => `<div class="li" data-blig="${slug}" role="button"><div class="l"><b>${L(slug).flag} ${esc(L(slug).name)} — tüm maçlar</b><small>Bu ligin her maçı için bildirim</small></div><div class="tgl plain ${ligVar(slug) ? 'on' : ''}"></div></div>`).join('')}
  </div>
  <div class="list-h">Favori takımlarım (${P.takimlar.length})</div>
  <div class="list">${P.takimlar.length ? P.takimlar.map((t) => `<div class="li"><div class="l"><b>★ ${esc(t.ad || t.id)}</b><small>Tüm maçları bildirilir</small></div><button class="kup-x" data-bteam="${esc(t.id)}" data-bname="${esc(t.ad)}" aria-label="Çıkar">×</button></div>`).join('') : `<div class="li"><div class="l"><small>Henüz favori takım yok. Aşağıdan Süper Lig takımlarını seçebilir ya da herhangi bir maç sayfasından ☆ ile ekleyebilirsin.</small></div></div>`}
    <div class="li" id="s-trteams" role="button"><div class="l"><b>🇹🇷 Süper Lig takımlarından seç</b></div><span style="color:var(--muted)">${trAcik ? '▲' : '▼'}</span></div>
    ${trAcik ? (trTakimlar ? trTakimlar.map((t) => `<div class="li" data-bteam="${esc(t.id)}" data-bname="${esc(t.name)}" role="button"><div class="l"><b>${esc(t.name)}</b></div><div class="tgl plain ${takimVar(t.id) ? 'on' : ''}"></div></div>`).join('') : `<div class="li"><div class="l"><small>Yükleniyor…</small></div></div>`) : ''}
  </div>
  <div class="list-h">Takip ettiğim maçlar (${gelecek.length})</div>
  <div class="list">${gelecek.length ? gelecek.map((m) => `<div class="li"><div class="l"><b>🔔 ${esc(m.h)} – ${esc(m.d)}</b><small>${m.t ? esc(new Date(m.t).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : ''}${m.s === 'mk' ? ' · Maçkolik (ilk 11 bilgisi yok)' : ''}</small></div><button class="kup-x" data-bmac="${esc(m.s)}|${esc(m.id)}" aria-label="Çıkar">×</button></div>`).join('') : `<div class="li"><div class="l"><small>Bir maçın sayfasındaki 🔔 düğmesiyle tek tek maç takip edebilirsin (Tüm Dünya listesindeki maçlar dahil).</small></div></div>`}</div>`;
}

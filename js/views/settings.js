// Kahin — Ayarlar
import { LEAGUES, APP_VERSION, DEFAULT_SETTINGS, NTFY_TOPIC } from '../config.js';
import { clearCache } from '../api.js';
import { clearRatings } from '../engine.js';
import { esc, settings, saveSettings, toast } from '../ui.js';

let root;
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
  <div class="list-h">Telefon bildirimleri</div>
  <div class="card"><p class="p-txt">Kahin şunları telefonuna bildirim olarak gönderir: <b>ilk 11'ler açıklanınca</b> (maçtan ~1 saat önce), maç başlarken, <b>gollerde</b>, kırmızı kartta, devrede, maç sonunda (Kahin'in tahmini tuttu mu?) ve her sabah <b>günün öne çıkanları</b>. Kapsam: Süper Lig'in tüm maçları + Türk takımlarının Avrupa maçları ve milli maçlar. Bilgisayarın kapalı olsa da çalışır; ücretsizdir, hesap gerekmez.</p>
    <p class="p-txt" style="margin-bottom:6px"><b>Kurulum (bir kez, 1 dakika):</b></p>
    <p class="p-txt" style="margin:0 0 4px">1) App Store'dan ücretsiz <b>ntfy</b> uygulamasını indir.</p>
    <p class="p-txt" style="margin:0 0 4px">2) ntfy'yi aç, sağ üstteki <b>+</b> düğmesine dokun.</p>
    <p class="p-txt" style="margin:0 0 4px">3) “Topic” kutusuna aşağıdaki konu adını yapıştır, <b>Subscribe</b>'a dokun.</p>
    <p class="p-txt">4) Bildirim izni sorulursa <b>İzin Ver</b>.</p>
    <div style="display:flex;gap:8px;align-items:center"><code style="flex:1;background:var(--card2);border:1px solid var(--stroke);border-radius:12px;padding:11px 12px;font-size:15px;font-weight:750;user-select:all">${esc(NTFY_TOPIC)}</code><button class="btn" id="s-copy" style="width:auto;padding:11px 16px;font-size:14px">Kopyala</button></div>
    <p class="p-txt" style="margin:10px 0 0;font-size:12.5px">Bu konu adı yalnızca sende; bildirimlerde kişisel bilgi yoktur. İstemezsen ntfy'den aboneliği silmen yeterli.</p></div>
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
    if (navigator.clipboard) navigator.clipboard.writeText(NTFY_TOPIC).then(done, () => toast('Kopyalanamadı; konu adını elle seç'));
    return;
  }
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

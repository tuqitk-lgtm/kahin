// Kahin — Karne: (1) Canlı Karne = Kahin'in maç başlamadan ÖNCE kaydettiği tahminlerin gerçek sonuçlarla isabeti,
// (2) Geçmiş testi = modelin geçmiş maçlarda walk-forward testi.
import { LEAGUES, leagueBySlug } from '../config.js';
import { getRatings } from '../engine.js';
import { backtest } from '../backtest.js';
import { getKarne } from '../karneveri.js';
import { KOD_AD, tuttu } from '../kayit.js';
import { esc, pct, dec, settings, fmtDate, fmtTime } from '../ui.js';

let root, slug = 'tur.1', token = 0, mode = 'canli', canliLig = 'all';
const results = new Map();

export function mount(el) {
  root = el;
  root.innerHTML = `<div class="largetitle"><div><div class="sub">Dürüst ölçüm</div><h1>Karne</h1></div></div>
    <div class="segc" style="width:100%;margin-top:6px" id="k-mode"><button data-mode="canli">Canlı Karne</button><button data-mode="test">Geçmiş testi</button></div>
    <div id="k-intro"></div><div class="chips" id="k-chips"></div><div id="k-body"></div>`;
  root.addEventListener('click', (e) => {
    const md = e.target.closest('[data-mode]');
    if (md) { mode = md.dataset.mode; token++; root.querySelector('#k-body').innerHTML = ''; render(); return; }
    const cl = e.target.closest('[data-cl]');
    if (cl) { canliLig = cl.dataset.cl; render(); return; }
    const c = e.target.closest('[data-league]');
    if (c) { slug = c.dataset.league; render(); return; }
    const m = e.target.closest('[data-kmatch]');
    if (m) { location.hash = `#/m/${encodeURIComponent(m.dataset.kslug)}/${m.dataset.kmatch}`; return; }
    if (e.target.closest('#k-run')) run();
    if (e.target.closest('#k-reload')) { e.preventDefault(); renderCanli(true); }
  });
  render();
}

export function onShow() { if (mode === 'canli') renderCanli(); }

function render() {
  [...root.querySelectorAll('#k-mode button')].forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  if (mode === 'canli') { renderCanli(); return; }
  root.querySelector('#k-intro').innerHTML = `<div class="card"><p class="p-txt" style="margin:0">Kahin, seçtiğin ligde son ~200 günde oynanan her maçı <b>yalnızca o maçtan önceki verilerle</b> yeniden tahmin eder ve gerçek sonuçla karşılaştırır. Hiçbir şey saklanmaz: isabet, olasılık kalitesi ve kalibrasyon burada.</p></div>`;
  const leagues = LEAGUES.filter((l) => !l.cup);
  root.querySelector('#k-chips').innerHTML = leagues.map((l) => `<button class="chip ${l.slug === slug ? 'on' : ''}" data-league="${l.slug}">${l.flag} ${esc(l.name)}</button>`).join('');
  const r = results.get(slug);
  const body = root.querySelector('#k-body');
  if (r) body.innerHTML = report(r);
  else body.innerHTML = `<div style="margin-top:14px"><button class="btn" id="k-run">${esc(leagueBySlug(slug).name)} için testi başlat</button></div>`;
}

// ---------------- CANLI KARNE ----------------
const oran = (a) => (a && a[1] ? pct(a[0] / a[1], 1) : '–');
const kesir = (a) => (a && a[1] ? `${a[0]}/${a[1]}` : '0/0');
const iyi = (a, esik) => !!(a && a[1] && a[0] / a[1] > esik);

async function renderCanli(force = false) {
  const t = ++token;
  root.querySelector('#k-intro').innerHTML = `<div class="card"><p class="p-txt" style="margin:0">Kahin her maçı <b>başlamadan önce</b> kendi modeliyle (5000 simülasyon) tahmin edip kaydeder; kayıt maç başladığı an dondurulur, sonradan değiştirilemez. Maç bitince gerçek sonuçla karşılaştırılır. Bu ekran Kahin'in gerçek dünyadaki isabetini <b>hiçbir şey saklamadan</b> gösterir.</p></div>`;
  const body = root.querySelector('#k-body');
  if (!body.innerHTML || force) body.innerHTML = `<div class="card"><p class="p-txt">Kayıtlar yükleniyor…</p></div>`;
  let K;
  try { K = await getKarne({ force }); } catch (e) {
    if (t === token && mode === 'canli') { root.querySelector('#k-chips').innerHTML = ''; body.innerHTML = /404/.test(e.message) ? `<div class="card"><p class="p-txt" style="margin:0">Kahin servisi ilk kayıtlarını hazırlıyor; birkaç dakika içinde burada görünecek.</p><button class="btn ghost" id="k-reload" style="margin-top:10px">Yenile</button></div>` : `<div class="err">Kayıtlar alınamadı: ${esc(e.message)}<br><button class="btn" id="k-reload" style="margin-top:10px">Tekrar dene</button></div>`; }
    return;
  }
  if (t !== token || mode !== 'canli') return;
  const ligler = Object.keys(K.ligler || {}).sort((a, b) => K.ligler[b].n - K.ligler[a].n);
  root.querySelector('#k-chips').innerHTML = [`<button class="chip ${canliLig === 'all' ? 'on' : ''}" data-cl="all">Tüm ligler</button>`,
    ...ligler.map((l) => { const L = leagueBySlug(l); return `<button class="chip ${canliLig === l ? 'on' : ''}" data-cl="${esc(l)}">${L.flag} ${esc(L.name)} · ${K.ligler[l].n}</button>`; })].join('');
  const z30 = canliLig === 'all' ? K.gun30 : (K.ligler || {})[canliLig];
  const z7 = K.gun7;
  const tileK = (k, v, s, good) => `<div class="tile"><div class="k">${k}</div><div class="v ${good ? 'good' : ''}">${v}</div><div class="s">${s}</div></div>`;
  let out = '';
  if (!z30 || !z30.n) {
    out += `<div class="card"><p class="p-txt" style="margin:0">Henüz sonuçlanmış kayıt yok. Kayıt ${K.ilk ? esc(fmtDate(K.ilk)) : 'yeni'} tarihinde başladı; maçlar bittikçe karne dolacak.</p></div>`;
  } else {
    out += `<div class="kpi" style="margin-top:12px">
      ${tileK('Ana tahmin', oran(z30.ana), `${kesir(z30.ana)} tuttu · 30 gün`, iyi(z30.ana, 0.55))}
      ${tileK('En güvenli seçim', oran(z30.guv), `${kesir(z30.guv)} tuttu`, iyi(z30.guv, 0.7))}
      ${tileK('Gol tahmini', oran(z30.gol), `${kesir(z30.gol)} tuttu`, iyi(z30.gol, 0.55))}
      ${tileK('1X2 favori', oran(z30.fav), `${kesir(z30.fav)} · tek sonuç`, iyi(z30.fav, 0.5))}
      ${tileK('Yüksek güven (≥%60)', oran(z30.yuksek), `${kesir(z30.yuksek)} maçta`, iyi(z30.yuksek, 0.6))}
      ${tileK('Brier skoru', dec(z30.brier, 3), 'düşük iyi · naif ≈ 0,667', z30.brier != null && z30.brier < 0.6)}
    </div>`;
    if (canliLig === 'all' && z7 && z7.n) out += `<div class="card"><h3>Son 7 gün <span class="hint">${z7.n} maç</span></h3><p class="p-txt" style="margin:0">Ana tahmin <b>${oran(z7.ana)}</b> (${kesir(z7.ana)}) · En güvenli <b>${oran(z7.guv)}</b> (${kesir(z7.guv)}) · Gol <b>${oran(z7.gol)}</b> (${kesir(z7.gol)})</p></div>`;
  }
  const list = (K.kayitlar || []).filter((k) => canliLig === 'all' || k.l === canliLig);
  const bitti = list.filter((k) => k.st === 'post' && k.s).sort((a, b) => b.t.localeCompare(a.t)).slice(0, 40);
  const bekleyen = list.filter((k) => k.st === 'pre' && Date.parse(k.t) > Date.now()).sort((a, b) => a.t.localeCompare(b.t)).slice(0, 15);
  const mark = (kod, s) => { const ok = tuttu(kod, s[0], s[1]); return `<i class="pill ${ok ? 'w' : 'l'}">${ok ? '✓' : '✗'}</i>`; };
  if (bitti.length) out += `<div class="card"><h3>Sonuçlanan tahminler <span class="hint">maç öncesi kayıt</span></h3>${bitti.map((k) => `
    <div class="lrow" style="grid-template-columns:1fr auto auto" data-kmatch="${esc(k.id)}" data-kslug="${esc(k.l)}"><div class="o">${esc(k.h)} – ${esc(k.d)}<small>${esc(fmtDate(k.t, { day: 'numeric', month: 'short' }))} · ${esc(KOD_AD[k.a[0]] || '')} ${pct(k.a[1])} · ${esc(KOD_AD[k.g[0]] || '')} · güvenli: ${esc(KOD_AD[k.e[0]] || '')}</small></div><div class="s">${k.s[0]}-${k.s[1]}</div><span>${mark(k.a[0], k.s)}${k.g && k.g[0] ? ' ' + mark(k.g[0], k.s) : ''}</span></div>`).join('')}
    <div class="disc" style="font-size:11.5px;color:var(--muted);margin-top:6px">İlk işaret ana tahmin, ikincisi gol tahmini. Liste son 4 günü, özet 30 günü kapsar.</div></div>`;
  if (bekleyen.length) out += `<div class="card"><h3>Kaydedildi, oynanacak <span class="hint">sonuç bekleniyor</span></h3>${bekleyen.map((k) => `
    <div class="lrow" style="grid-template-columns:1fr auto" data-kmatch="${esc(k.id)}" data-kslug="${esc(k.l)}"><div class="o">${esc(k.h)} – ${esc(k.d)}<small>${esc(fmtTime(k.t))} · kayıt ${esc(fmtTime(k.k))}${k.r ? ' · resmi 11 ile' : ''}</small></div><div class="s">${esc(KOD_AD[k.a[0]] || '')} ${pct(k.a[1])}</div></div>`).join('')}</div>`;
  out += `<div class="card"><h3>Nasıl okunmalı?</h3><p class="p-txt">Futbolda en iyi modeller ve bahis şirketleri bile 1X2’de genellikle <b>%50–55</b> civarında isabet eder. Favori %50’yi geçmiyorsa ana tahmin çifte şans olabilir; tek sonuç isabeti ayrıca “1X2 favori” olarak gösterilir. %100 isabet eden model yoktur.</p>
    <p class="p-txt" style="margin:0">Son güncelleme: ${esc(K.guncel ? fmtDate(K.guncel, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–')} · <a href="#/karne" id="k-reload">Yenile</a></p></div>`;
  body.innerHTML = out;
}

async function run() {
  const t = ++token;
  const body = root.querySelector('#k-body');
  body.innerHTML = `<div class="card"><p class="p-txt"><span id="k-st">Maç verileri toplanıyor…</span> <b id="k-p">0%</b></p><div class="bar"><i id="k-bar" style="width:0%"></i></div></div>`;
  const set = (txt, p) => { const s = root.querySelector('#k-st'), b = root.querySelector('#k-bar'), q = root.querySelector('#k-p'); if (s) s.textContent = txt; if (b) b.style.width = p * 100 + '%'; if (q) q.textContent = '%' + Math.round(p * 100); };
  try {
    const r = await getRatings(slug, (p) => t === token && set('Maç verileri toplanıyor…', p * 0.5));
    const bt = await backtest(r.matches, { halfLife: settings.halfLifeDays, onProgress: (p) => t === token && set('Her maç geçmişe dönük tahmin ediliyor…', 0.5 + p * 0.5) });
    if (t !== token) return;
    results.set(slug, bt);
    render();
  } catch (e) {
    if (t === token) body.innerHTML = `<div class="err">Test yapılamadı: ${esc(e.message)}</div>`;
  }
}

function report(r) {
  if (!r.n) return `<div class="card"><p class="p-txt">Test için yeterli maç yok (sezon yeni başlamış olabilir).</p></div>`;
  const better = (a, b, lower) => (lower ? a < b : a > b);
  const tileK = (k, v, s, good) => `<div class="tile"><div class="k">${k}</div><div class="v ${good ? 'good' : ''}">${v}</div><div class="s">${s}</div></div>`;
  let out = `<div class="kpi" style="margin-top:12px">
    ${tileK('1X2 isabet', pct(r.acc, 1), `naif tahmin: ${pct(r.baseAcc, 1)}`, better(r.acc, r.baseAcc))}
    ${tileK('Yüksek güven (≥%60)', r.hiAcc == null ? '–' : pct(r.hiAcc, 1), `${r.hiN} maçta`, r.hiAcc != null && r.hiAcc > 0.6)}
    ${tileK('2,5 Alt/Üst isabet', pct(r.ouAcc, 1), 'olasılığı yüksek taraf', r.ouAcc > 0.5)}
    ${tileK('KG Var/Yok isabet', pct(r.bttsAcc, 1), 'olasılığı yüksek taraf', r.bttsAcc > 0.5)}
    ${tileK('Brier skoru', dec(r.brier, 3), `naif: ${dec(r.baseBrier, 3)} (düşük iyi)`, better(r.brier, r.baseBrier, true))}
    ${tileK('Log-kayıp', dec(r.logloss, 3), `naif: ${dec(r.baseLogloss, 3)} (düşük iyi)`, better(r.logloss, r.baseLogloss, true))}
  </div>
  <div class="card"><h3>Kalibrasyon <span class="hint">${r.n} maç</span></h3>${calib(r.calib)}
    <div class="legend"><span><i style="background:var(--a2)"></i>Gerçekleşme oranı</span><span><i style="background:rgba(255,255,255,.3)"></i>Mükemmel kalibrasyon</span></div>
    <p class="p-txt">Noktalar çizgiye ne kadar yakınsa, model “%60” dediğinde o olay gerçekten ~%60 sıklıkla gerçekleşiyor demektir. Bu, olasılıkların dürüst olduğunu gösterir.</p></div>
  <div class="card"><h3>Son test edilen maçlar</h3>${r.recent.map((x) => {
    const keys = ['home', 'draw', 'away'];
    const pick = keys.reduce((a, b) => (x.p[b] > x.p[a] ? b : a));
    const ok = pick === x.actual;
    const lab = { home: '1', draw: 'X', away: '2' };
    return `<div class="lrow" style="grid-template-columns:1fr auto auto"><div class="o">${esc(x.m.homeName)} – ${esc(x.m.awayName)}<small>${esc(fmtDate(x.m.date))} · tahmin ${lab[pick]} (${pct(x.p[pick])})</small></div><div class="s">${x.m.hg}-${x.m.ag}</div><i class="pill ${ok ? 'w' : 'l'}">${ok ? '✓' : '✗'}</i></div>`;
  }).join('')}</div>
  <div class="card"><h3>Nasıl okunmalı?</h3>
    <p class="p-txt">Futbolda beraberlik ve sürprizler sık olduğu için en iyi modeller bile 1X2’de genellikle <b>%50–55</b> civarında isabet eder; bahis şirketlerinin oranları da bu seviyededir. %100 isabet eden bir model yoktur — böyle iddia eden her kaynak yanıltıcıdır.</p>
    <p class="p-txt">Bu test yalnızca istatistik modeli ölçer (geçmiş oranlar kaynakta olmadığı için piyasa harmanı dahil değildir). Uygulamadaki nihai tahminler ayrıca piyasa bilgisini de kullanır.</p></div>`;
  return out;
}

function calib(bins) {
  const W = 300, H = 200, p = 26;
  const x = (v) => p + v * (W - p - 8), y = (v) => H - p - v * (H - p - 8);
  const pts = bins.filter((b) => b.n >= 5);
  return `<div class="calib"><svg viewBox="0 0 ${W} ${H}">
    ${[0, 0.25, 0.5, 0.75, 1].map((v) => `<line x1="${x(0)}" y1="${y(v)}" x2="${x(1)}" y2="${y(v)}" stroke="rgba(255,255,255,.06)"/><text x="${p - 4}" y="${y(v) + 3}" fill="var(--muted)" font-size="9" text-anchor="end">${v * 100}</text><text x="${x(v)}" y="${H - p + 13}" fill="var(--muted)" font-size="9" text-anchor="middle">${v * 100}</text>`).join('')}
    <line x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(1)}" stroke="rgba(255,255,255,.3)" stroke-dasharray="4 4"/>
    <polyline fill="none" stroke="var(--a2)" stroke-width="2" points="${pts.map((b) => `${x(b.pred)},${y(b.real)}`).join(' ')}"/>
    ${pts.map((b) => `<circle cx="${x(b.pred)}" cy="${y(b.real)}" r="${Math.min(8, 2.5 + Math.sqrt(b.n) / 3)}" fill="var(--a2)" fill-opacity=".85" stroke="#05070d"/>`).join('')}
    <text x="${W - 8}" y="${H - p - 6}" fill="var(--muted)" font-size="9.5" text-anchor="end" font-weight="700">tahmin %</text>
    <text x="${p + 4}" y="12" fill="var(--muted)" font-size="9.5" font-weight="700">gerçek %</text></svg></div>`;
}

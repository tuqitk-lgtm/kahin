// Kahin — Model Karnesi: modelin geçmiş maçlardaki gerçek isabeti (walk-forward test)
import { LEAGUES, leagueBySlug } from '../config.js';
import { getRatings } from '../engine.js';
import { backtest } from '../backtest.js';
import { esc, pct, dec, settings, fmtDate } from '../ui.js';

let root, slug = 'tur.1', token = 0;
const results = new Map();

export function mount(el) {
  root = el;
  root.innerHTML = `<div class="largetitle"><div><div class="sub">Dürüst ölçüm</div><h1>Model Karnesi</h1></div></div>
    <div class="card"><p class="p-txt" style="margin:0">Kahin, seçtiğin ligde son ~200 günde oynanan her maçı <b>yalnızca o maçtan önceki verilerle</b> yeniden tahmin eder ve gerçek sonuçla karşılaştırır. Hiçbir şey saklanmaz: isabet, olasılık kalitesi ve kalibrasyon burada.</p></div>
    <div class="chips" id="k-chips"></div><div id="k-body"></div>`;
  root.addEventListener('click', (e) => {
    const c = e.target.closest('[data-league]');
    if (c) { slug = c.dataset.league; render(); return; }
    if (e.target.closest('#k-run')) run();
  });
  render();
}

function render() {
  const leagues = LEAGUES.filter((l) => !l.cup);
  root.querySelector('#k-chips').innerHTML = leagues.map((l) => `<button class="chip ${l.slug === slug ? 'on' : ''}" data-league="${l.slug}">${l.flag} ${esc(l.name)}</button>`).join('');
  const r = results.get(slug);
  const body = root.querySelector('#k-body');
  if (r) body.innerHTML = report(r);
  else body.innerHTML = `<div style="margin-top:14px"><button class="btn" id="k-run">${esc(leagueBySlug(slug).name)} için testi başlat</button></div>`;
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

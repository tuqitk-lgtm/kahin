// Kahin — maç detay ekranı
import { leagueBySlug, sourcesFor } from '../config.js';
import { fetchLog } from '../api.js';
import { loadMatchContext, predictAndSimulate } from '../engine.js';
import { verdict, narrative, selfCritique, confidenceScore, teamSeasonStats } from '../analysis.js';
import { esc, pct, dec, fairOdds, fmtTime, fmtDate, fmtDay, icon, logoImg, formPills, ring, toast, settings } from '../ui.js';
import { createLive } from './livepane.js';
import { kayitBul } from '../karneveri.js';
import { KOD_AD, kodla, tuttu } from '../kayit.js';
import { olasiliklar, iddaaOrani, ekle as kuponEkle, secimVar } from '../kupon.js';
import { takimVar, macVar, takimDegistir, macDegistir } from '../bildirim.js';

let el, params, ctx, res, tab = 'tahmin', lineupSide = 'h', alive = false, simAnim = null, live = null, firstBody = true, kickTimer = null;
const STEPS = [
  ['sum', 'Maç verisi, oranlar ve H2H'],
  ['lig', 'Lig geçmişi (bu + geçen sezon)'],
  ['kadro', 'Kadrolar, ilk 11 ve oyuncu istatistikleri'],
  ['model', 'Takım güçleri ve gol beklentisi'],
  ['sim', 'Monte Carlo simülasyonu'],
];

export function mount(element, p) {
  el = element; params = p; ctx = null; res = null; tab = 'tahmin'; lineupSide = 'h'; alive = true; firstBody = true;
  if (live) { live.destroy(); live = null; }
  const L = leagueBySlug(p.slug);
  el.innerHTML = `
    <div class="navbar"><button class="iconbtn" id="d-back" aria-label="Geri">${icon.back}</button><div class="t" id="d-title">${L.flag} ${esc(L.name)}<small>${esc(L.country)}</small></div><button class="iconbtn" id="d-refresh" aria-label="Yenile">${icon.refresh}</button></div>
    <div id="d-hero"><div class="hero" style="min-height:170px"></div></div>
    <div id="d-body"></div>`;
  el.querySelector('#d-back').addEventListener('click', () => window.kahinBack());
  el.querySelector('#d-refresh').addEventListener('click', () => run(true));
  el.addEventListener('click', onClick);
  el.addEventListener('input', (e) => { if (live && tab === 'canli') live.onInput(e); });
  run(false);
}

export function destroy() { alive = false; cancelAnimationFrame(simAnim); clearInterval(kickTimer); if (live) { live.destroy(); live = null; } }

async function run(force) {
  const body = el.querySelector('#d-body');
  const btn = el.querySelector('#d-refresh');
  btn.classList.add('spin');
  body.innerHTML = loaderHTML();
  const stepUI = (k, state, extra) => {
    if (!alive) return;
    const s = body.querySelector(`[data-step="${k}"]`);
    if (!s) return;
    s.className = 'step ' + state;
    if (extra) s.querySelector('.x').textContent = extra;
  };
  try {
    ctx = await loadMatchContext(params.slug, params.id, { onStep: stepUI, force });
    if (!alive) return;
    const c0 = ctx;
    kayitBul(params.id).then((k) => { if (k && alive && ctx === c0) { ctx.kayit = k; if (tab === 'tahmin' && res) renderPane(); } });
    renderHero();
    await simulate(stepUI);
  } catch (e) {
    console.error(e);
    if (!alive) return;
    body.innerHTML = `<div class="err">Analiz tamamlanamadı: ${esc(e.message || e)}.<br>İnternet bağlantını kontrol edip sağ üstten yenile.</div>`;
  } finally { btn.classList.remove('spin'); }
}

async function simulate(stepUI) {
  const body = el.querySelector('#d-body');
  if (!body.querySelector('.simload')) body.innerHTML = loaderHTML(true);
  const fg = body.querySelector('.simload .ring-fg');
  const cnt = body.querySelector('#sim-count');
  const C = fg ? parseFloat(fg.getAttribute('stroke-dasharray')) : 0;
  const n = settings.sims;
  // Görsel ilerleme: gerçek işçi ilerlemesini izler, en az ~1,1 sn akıcı animasyon
  let target = 0, shown = 0; const t0 = performance.now();
  const tick = () => {
    const minT = Math.min(1, (performance.now() - t0) / 1100);
    shown += (Math.min(target, minT) - shown) * 0.25;
    if (fg) fg.setAttribute('stroke-dashoffset', C * (1 - shown));
    if (cnt) cnt.textContent = Math.round(shown * n).toLocaleString('tr-TR');
    if (shown < 0.995 && alive) simAnim = requestAnimationFrame(tick);
  };
  simAnim = requestAnimationFrame(tick);
  res = await predictAndSimulate(ctx, { onStep: stepUI, onProgress: (p) => { target = p; } });
  target = 1;
  await new Promise((r) => setTimeout(r, Math.max(0, 1150 - (performance.now() - t0))));
  cancelAnimationFrame(simAnim);
  if (!alive) return;
  renderBody();
}

function loaderHTML(simOnly = false) {
  const n = settings.sims;
  return `<div class="card simload">
    <div class="big">${ring(0, 150, 10)}<div class="c"><b id="sim-count">0</b><small>/ ${n.toLocaleString('tr-TR')} simülasyon</small></div></div>
    <div class="steps">${STEPS.map(([k, t]) => `<div class="step ${simOnly && k !== 'model' && k !== 'sim' ? 'ok' : ''}" data-step="${k}"><i></i>${t}<span class="x"></span></div>`).join('')}</div>
  </div>`;
}

// ---------------- HERO ----------------
function renderHero() {
  const s = ctx.sum;
  const hc = s.home.color && s.home.color !== '#000000' && s.home.color !== '#ffffff' ? hexA(s.home.color, 0.32) : null;
  const ac = s.away.color && s.away.color !== '#000000' && s.away.color !== '#ffffff' ? hexA(s.away.color, 0.32) : null;
  const st = s.status;
  let mid;
  if (st.state === 'pre') mid = `<div class="kick">${fmtTime(s.date)}</div><div class="st">${/postpon/i.test(st.name) ? 'ERTELENDİ' : esc(fmtDate(s.date, { day: 'numeric', month: 'short' }))}</div>`;
  else mid = `<div class="score">${s.home.score ?? 0}<span style="opacity:.4;margin:0 6px">:</span>${s.away.score ?? 0}</div><div class="st ${st.state === 'in' ? 'live' : ''}">${st.state === 'in' ? '<span class="livedot"></span>' + esc(st.clock || 'Canlı') : 'Maç Sonu'}</div>`;
  el.querySelector('#d-hero').innerHTML = `<div class="hero" style="${hc ? '--hc:' + hc + ';' : ''}${ac ? '--ac:' + ac : ''}">
    <div class="meta"><b>${esc(fmtDay(s.date))}</b>${s.venue ? ' · ' + esc(s.venue.name || '') : ''}</div>
    <div class="row">
      <div class="tm" data-teampage="${esc(s.home.id)}" style="cursor:pointer">${logoImg(s.home.logo, 'logo', s.home.name, 160)}<div class="n">${esc(s.home.name)}</div><div class="rec">${formPills(s.home.form)}</div></div>
      <div class="mid">${mid}</div>
      <div class="tm" data-teampage="${esc(s.away.id)}" style="cursor:pointer">${logoImg(s.away.logo, 'logo', s.away.name, 160)}<div class="n">${esc(s.away.name)}</div><div class="rec">${formPills(s.away.form)}</div></div>
    </div>${favRow()}</div>`;
  el.querySelector('#d-title').innerHTML = `${esc(s.home.short)} – ${esc(s.away.short)}<small>${ctx.league.flag} ${esc(ctx.league.name)}</small>`;
}
function favRow() {
  const s = ctx.sum;
  const star = (t) => `<button class="favb ${takimVar(t.id) ? 'on' : ''}" data-favteam="${esc(t.id)}">${takimVar(t.id) ? '★' : '☆'} ${esc(t.short || t.name)}</button>`;
  const done = s.status.state === 'post';
  return `<div class="favrow">${star(s.home)}${done ? '' : `<button class="favb ${macVar('e', s.id) ? 'on' : ''}" data-favmatch="1">🔔 ${macVar('e', s.id) ? 'Takipte' : 'Maçı takip et'}</button>`}${star(s.away)}</div>`;
}
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };

// ---------------- GÖVDE ----------------
const TABS = [['tahmin', 'Tahmin'], ['analiz', 'Analiz'], ['kadro', 'Kadro'], ['form', 'Form'], ['h2h', 'H2H'], ['kaynak', 'Kaynak']];
function tabsFor() {
  const st = ctx.sum.status.state;
  return st === 'pre' ? TABS : [['canli', st === 'in' ? '● Canlı' : 'Tekrar'], ...TABS];
}
function renderBody() {
  const body = el.querySelector('#d-body');
  const st = ctx.sum.status.state;
  if (st !== 'pre' && !live) live = createLive({ ctx, getRes: () => res, onScore: updateHeroScore });
  if (firstBody) { firstBody = false; if (st === 'in') tab = 'canli'; }
  watchKickoff(st);
  body.innerHTML = `<div class="seg" id="d-seg">${tabsFor().map(([k, t]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${t}</button>`).join('')}</div><div id="d-pane" class="tabpane"></div>`;
  renderPane();
}
function renderPane() {
  const pane = el.querySelector('#d-pane');
  if (!pane) return;
  if (live) live.unmount();
  pane.classList.remove('tabpane'); void pane.offsetWidth; pane.classList.add('tabpane');
  if (tab === 'canli' && live) { pane.innerHTML = live.html(); live.mount(pane); return; }
  const f = { tahmin: paneTahmin, analiz: paneAnaliz, kadro: paneKadro, form: paneForm, h2h: paneH2H, kaynak: paneKaynak }[tab] || paneTahmin;
  pane.innerHTML = f();
}

// Maç öncesi açık bırakılan ekran: başlama saatine 20 dk kala dakikada bir kontrol et, maç başlayınca canlıya geç
function watchKickoff(st) {
  clearInterval(kickTimer);
  if (st !== 'pre') return;
  kickTimer = setInterval(async () => {
    if (!alive || !ctx) return clearInterval(kickTimer);
    if (Date.parse(ctx.sum.date) - Date.now() > 20 * 60e3) return;
    try {
      const r = await fetch(`https://site.web.api.espn.com/apis/site/v2/sports/soccer/${ctx.slug}/scoreboard`, { cache: 'no-cache' });
      const j = await r.json();
      const ev = (j.events || []).find((e) => String(e.id) === String(ctx.id));
      if (ev && ev.status && ev.status.type && ev.status.type.state !== 'pre') {
        clearInterval(kickTimer);
        if (live) { live.destroy(); live = null; }
        firstBody = true;
        toast('Maç başladı — canlı saha açılıyor');
        run(true);
      }
    } catch { /* bir sonraki dakikada tekrar dene */ }
  }, 60000);
}

function updateHeroScore(score, minute) {
  const sc = el && el.querySelector('.hero .score');
  if (sc) sc.innerHTML = `${score.h}<span style="opacity:.4;margin:0 6px">:</span>${score.a}`;
  const st = el && el.querySelector('.hero .mid .st.live');
  if (st && minute) st.innerHTML = `<span class="livedot"></span>${minute}'`;
}

function onClick(e) {
  if (live && tab === 'canli' && live.onClick(e)) return;
  const tp = e.target.closest('[data-teampage]');
  if (tp && !e.target.closest('[data-favteam]')) { location.hash = `#/t/${encodeURIComponent(ctx.slug)}/${tp.dataset.teampage}`; return; }
  const ft = e.target.closest('[data-favteam]');
  if (ft) {
    const t = [ctx.sum.home, ctx.sum.away].find((x) => x.id === ft.dataset.favteam);
    const on = takimDegistir({ id: t.id, name: t.name, logo: t.logo });
    toast(on ? `★ ${t.name} favorilere eklendi — tüm maçları bildirilecek` : `${t.name} favorilerden çıkarıldı`);
    renderHero(); return;
  }
  if (e.target.closest('[data-favmatch]')) {
    const s = ctx.sum;
    const on = macDegistir({ s: 'e', l: ctx.slug, id: s.id, h: s.home.name, d: s.away.name, t: s.date });
    toast(on ? '🔔 Maç takipte: ilk 11, goller ve sonuç bildirilecek' : 'Maç takibi kapatıldı');
    renderHero(); return;
  }
  const kb = e.target.closest('[data-kup]');
  if (kb && res) {
    const kod = kb.dataset.kup, s = ctx.sum;
    const added = kuponEkle({ id: s.id, slug: ctx.slug, h: s.home.name, d: s.away.name, t: s.date, kod, p: olasiliklar(res.sim)[kod], oran: iddaaOrani(s.iddaa, kod) });
    toast(added ? `Kupona eklendi: ${KOD_AD[kod]} · Kupon sekmesinden düzenleyebilirsin` : 'Kupondan çıkarıldı');
    el.querySelectorAll('[data-kup]').forEach((b) => b.classList.toggle('on', b.dataset.kup === (added ? kod : '')));
    return;
  }
  const t = e.target.closest('#d-seg [data-tab]');
  if (t) {
    tab = t.dataset.tab;
    el.querySelectorAll('#d-seg button').forEach((b) => b.classList.toggle('on', b === t));
    t.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    renderPane();
    const seg = el.querySelector('#d-seg');
    if (seg && el.scrollTop > seg.offsetTop) el.scrollTo({ top: seg.offsetTop - 50, behavior: 'smooth' });
    return;
  }
  const side = e.target.closest('[data-side]');
  if (side) { lineupSide = side.dataset.side; renderPane(); return; }
  const pl = e.target.closest('[data-player]');
  if (pl) { togglePlayer(pl.dataset.team, pl.dataset.player); return; }
}

let resimTimer = null;
function togglePlayer(team, pid) {
  const set = team === 'h' ? ctx.absentH : ctx.absentA;
  if (set.has(pid)) set.delete(pid); else set.add(pid);
  renderPane();
  clearTimeout(resimTimer);
  resimTimer = setTimeout(async () => {
    res = await predictAndSimulate(ctx, {});
    if (!alive) return;
    toast(`Yeniden simüle edildi · ${ctx.sum.home.short} %${Math.round(res.sim.home.p * 100)} · X %${Math.round(res.sim.draw.p * 100)} · ${ctx.sum.away.short} %${Math.round(res.sim.away.p * 100)}`);
    renderPane();
  }, 450);
}

// ---------------- TAHMİN ----------------
function paneTahmin() {
  const { sim, pred } = res, s = ctx.sum;
  const v = verdict({ sim, pred, home: s.home, away: s.away, odds: s.odds });
  const conf = confidenceScore({ pred, sim, lineupKnown: !!(ctx.lineupH && ctx.lineupH.official) });
  const cls = conf.score >= 70 ? 'hi' : conf.score >= 50 ? 'mid' : 'lo';
  const finished = s.status.state === 'post';
  let out = '';

  out += `<div class="verdict">
    <div class="lbl">${icon.spark} KAHİN TAHMİNİ ${finished ? '· MAÇ BİTTİ' : ''}</div>
    <div class="pick"><div class="t">${esc(v.main.label)}</div><div class="p">${pct(v.main.p)}</div></div>
    <div class="badges">
      <span class="badge">Gol: <b>${esc(v.goals.label)}</b> ${pct(v.goals.p)}</span>
      <span class="badge">Skor: <b>${v.score.h}-${v.score.a}</b> ${pct(v.score.p, 1)}</span>
      <span class="badge">En güvenli: <b>${esc(v.safest.short || v.safest.label)}</b> ${pct(v.safest.p)}</span>
    </div>
    ${v.risky ? `<div class="warnrow">⚠️ Dengeli maç: hiçbir sonuç %45’i geçmiyor. Tek maç tahmini için riskli.</div>` : ''}
    ${finished ? `<div class="warnrow" style="background:rgba(25,182,255,.07);border-color:rgba(25,182,255,.3);color:#cfeaff">Maç ${s.home.score}-${s.away.score} bitti. Tahmin, maç öncesi verilerle yeniden kurulmuştur (oranlar kapanış oranlarıdır).</div>` : ''}
    <div class="conf"><div class="ringwrap">${ring(conf.score / 100, 54, 6)}<span>${conf.score}</span></div>
      <div class="txt"><b>Güven: ${conf.label}</b><br>Veri yeterliliği %${Math.round(conf.parts.dataQ * 100)} · Model–piyasa uyumu %${Math.round(conf.parts.agree * 100)} · Sonuç netliği %${Math.round(conf.parts.clarity * 100)}</div></div>
    <div class="disc">${sim.n.toLocaleString('tr-TR')} simülasyonun sonucudur. Olasılıktır, kesinlik değildir.</div>
  </div>`;

  // Sunucuda maç başlamadan önce dondurulmuş kayıt (Canlı Karne)
  const K = ctx.kayit;
  if (K && K.a) {
    const done = K.s && K.st === 'post';
    const ok = done ? tuttu(K.a[0], K.s[0], K.s[1]) : null;
    out += `<div class="card"><h3>Maç öncesi kayıt <span class="hint">${esc(fmtDate(K.k, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}${K.r ? ' · resmi 11 ile' : ''}</span></h3>
      <p class="p-txt" style="margin:0">Kahin bu maçı başlamadan önce <b>${esc(KOD_AD[K.a[0]] || '')} ${pct(K.a[1])}</b> · ${esc(KOD_AD[K.g[0]] || '')} ${pct(K.g[1])} · skor ${esc(K.sk)} olarak kaydetti.${done ? ` Sonuç ${K.s[0]}-${K.s[1]}: ana tahmin <b style="color:${ok ? 'var(--a1)' : 'var(--red)'}">${ok ? 'tuttu ✓' : 'tutmadı ✗'}</b>.` : ' Kayıt maç başlayınca dondurulur ve Karne’de gerçek sonuçla karşılaştırılır.'}</p></div>`;
  }

  // 1X2
  const imp = pred.implied, mp = pred.modelProbs;
  out += `<div class="card"><h3>Maç Sonucu <span class="hint">1 · X · 2</span></h3>
    <div class="tri"><div class="h" style="flex-grow:${sim.home.p}">${Math.round(sim.home.p * 100)}</div><div class="d" style="flex-grow:${sim.draw.p}">${Math.round(sim.draw.p * 100)}</div><div class="a" style="flex-grow:${sim.away.p}">${Math.round(sim.away.p * 100)}</div></div>
    <div class="tri-l"><span>${esc(s.home.short)}</span><span>Beraberlik</span><span>${esc(s.away.short)}</span></div>
    <table class="tbl"><tr><th></th><th>1</th><th>X</th><th>2</th></tr>
      <tr><td class="dim">İstatistik model</td><td>${pct(mp.home, 1)}</td><td>${pct(mp.draw, 1)}</td><td>${pct(mp.away, 1)}</td></tr>
      ${imp ? `<tr><td class="dim">Piyasa (marjsız)</td><td>${pct(imp.home, 1)}</td><td>${pct(imp.draw, 1)}</td><td>${pct(imp.away, 1)}</td></tr>` : ''}
      <tr class="kahin"><td>Kahin (sim.)</td><td>${pct(sim.home.p, 1)}</td><td>${pct(sim.draw.p, 1)}</td><td>${pct(sim.away.p, 1)}</td></tr>
      <tr><td class="dim">Adil oran</td><td>${fairOdds(sim.home.p)}</td><td>${fairOdds(sim.draw.p)}</td><td>${fairOdds(sim.away.p)}</td></tr>
      ${s.espnOdds ? `<tr><td class="dim">${esc(s.espnOdds.provider || 'Piyasa')} oranı</td><td>${dec(s.espnOdds.home)}</td><td>${dec(s.espnOdds.draw)}</td><td>${dec(s.espnOdds.away)}</td></tr>` : ''}
      ${s.iddaa ? `<tr><td class="dim">iddaa oranı</td><td>${dec(s.iddaa.home)}</td><td>${dec(s.iddaa.draw)}</td><td>${dec(s.iddaa.away)}</td></tr>` : ''}
    </table>
    ${s.odds ? `<div class="disc" style="font-size:11.5px;color:var(--muted);margin-top:6px">Modelde kullanılan oran: <b>${esc(s.odds.provider)}</b>${s.iddaa && s.odds === s.iddaa ? ' (Türkiye’nin resmi bahis oranları, Maçkolik üzerinden)' : ''}.</div>` : ''}
    ${v.values.length ? v.values.map((x) => `<div class="valrow"><span>💎 Değer: ${esc(x.label)} @ ${dec(x.odds)}</span><b>+%${(x.edge * 100).toFixed(1).replace('.', ',')}</b></div>`).join('') + `<div class="disc" style="font-size:11.5px;color:var(--muted);margin-top:6px">Değer, yalnızca istatistik modelin olasılığı piyasa oranından yüksekse gösterilir. Model ile piyasa ayrıştığında piyasa çoğu zaman haklıdır.</div>` : ''}
  </div>`;

  // Kupona ekle
  if (!finished) {
    const P = olasiliklar(sim);
    const secili = secimVar(s.id);
    const oneri = [...new Set([kodla(v.main), kodla(v.goals), kodla(v.safest)].filter(Boolean))];
    const hepsi = ['MS1', 'MSX', 'MS2', '1X', 'X2', 'U25', 'A25', 'KGV', 'KGY', 'U15', 'A35'].filter((k) => !oneri.includes(k));
    const btn = (k) => { const o = iddaaOrani(s.iddaa, k); return `<button data-kup="${k}" class="${secili === k ? 'on' : ''}">${esc(KOD_AD[k])} · ${pct(P[k])}${o ? ` · ${dec(o)}` : ''}</button>`; };
    out += `<div class="card"><h3>Kupona ekle <span class="hint">maç başına bir seçim</span></h3>
      <div class="kup-add">${oneri.map(btn).join('')}</div>
      <div class="kup-add" style="opacity:.85">${hepsi.map(btn).join('')}</div>
      <div class="disc" style="font-size:11.5px;color:var(--muted);margin-top:8px">İlk satır Kahin’in önerileri. Yüzde Kahin olasılığı${s.iddaa ? ', sondaki sayı iddaa oranı' : ''}. Kahin bahis oynatmaz; kuponu yalnızca takip eder.</div></div>`;
  }

  // xG
  out += `<div class="card"><h3>Beklenen Gol <span class="hint">simülasyon ortalaması</span></h3>
    <div class="grid2">
      <div class="tile"><div class="k">${esc(s.home.short)}</div><div class="v">${dec(sim.xh)}</div><div class="bar"><i style="width:${Math.min(100, sim.xh / 3.5 * 100)}%;background:var(--home)"></i></div></div>
      <div class="tile"><div class="k">${esc(s.away.short)}</div><div class="v">${dec(sim.xa)}</div><div class="bar"><i style="width:${Math.min(100, sim.xa / 3.5 * 100)}%;background:var(--away)"></i></div></div>
    </div></div>`;

  // Skor matrisi
  out += `<div class="card"><h3>Skor Olasılıkları <span class="hint">satır: ${esc(s.home.abbr || 'Ev')} · sütun: ${esc(s.away.abbr || 'Dep')}</span></h3>${heatmap(sim)}
    <div class="scorelist">${sim.scores.slice(0, 6).map((x) => `<div><b>${x.h}-${x.a}</b><span>${pct(x.p, 1)}</span></div>`).join('')}</div></div>`;

  // Goller
  const lines = [0.5, 1.5, 2.5, 3.5, 4.5];
  out += `<div class="card"><h3>Alt / Üst <span class="hint">toplam gol</span></h3>
    <div class="ourow" style="color:var(--muted);font-size:11.5px;font-weight:750"><span></span><span>ALT</span><span>ÜST</span></div>
    ${lines.map((l) => { const u = sim.under[l].p, o = sim.over[l].p; return `<div class="ourow"><span class="ln">${String(l).replace('.', ',')}</span>
      <div class="cell ${u > o ? 'win' : ''}"><div class="bar"><i style="width:${u * 100}%"></i></div><b>${pct(u)}</b></div>
      <div class="cell ${o > u ? 'win' : ''}"><div class="bar"><i style="width:${o * 100}%"></i></div><b>${pct(o)}</b></div></div>`; }).join('')}
    ${s.odds && s.odds.ou ? `<div class="disc" style="font-size:12px;color:var(--muted);margin-top:8px">Piyasa çizgisi ${String(s.odds.ou.line).replace('.', ',')} · Üst ${dec(s.odds.ou.over)} / Alt ${dec(s.odds.ou.under)}</div>` : ''}
  </div>`;

  out += `<div class="card"><h3>Gol Pazarları</h3><div class="grid2">
    ${tile('KG Var', sim.bttsYes.p, sim.bttsYes.p > 0.5)}${tile('KG Yok', sim.bttsNo.p, sim.bttsNo.p > 0.5)}
    ${tile(esc(s.home.short) + ' gol atar', sim.homeOver05.p)}${tile(esc(s.away.short) + ' gol atar', sim.awayOver05.p)}
    ${tile(esc(s.home.short) + ' 1,5 Üst', sim.homeOver15.p)}${tile(esc(s.away.short) + ' 1,5 Üst', sim.awayOver15.p)}
    ${tile(esc(s.home.short) + ' gol yemez', sim.homeCS.p)}${tile(esc(s.away.short) + ' gol yemez', sim.awayCS.p)}
  </div>
  <h3 style="margin-top:18px">Toplam Gol Dağılımı</h3>${histogram(sim)}</div>`;

  out += `<div class="card"><h3>Çifte Şans & Handikap</h3><div class="grid3">
    ${tile('1X', sim.dc1X.p, v.dc[0].key === '1X')}${tile('X2', sim.dcX2.p, v.dc[0].key === 'X2')}${tile('12', sim.dc12.p, v.dc[0].key === '12')}
  </div><div class="grid2" style="margin-top:8px">${tile(esc(s.home.short) + ' (-1,5)', sim.homeHcp1.p)}${tile(esc(s.away.short) + ' (-1,5)', sim.awayHcp1.p)}</div></div>`;

  // İY/MS
  const best = Math.max(...sim.htft.map((x) => x.p));
  out += `<div class="card"><h3>İlk Yarı / Maç Sonu</h3><div class="grid3">${sim.htft.map((x) => tile(x.label, x.p, x.p === best)).join('')}</div></div>`;

  // Simülasyon detayı
  out += `<div class="card"><h3>Simülasyon Detayı</h3>${scatter(sim, pred)}
    <p class="p-txt">Her simülasyonda gol beklentileri model belirsizliğiyle yeniden örneklendi (σ ev ${pct(pred.unc.cvH)}, dep ${pct(pred.unc.cvA)}), goller iki yarı için ayrı ayrı Poisson dağılımından çekildi ve düşük skorlu maçlar için Dixon-Coles düzeltmesi uygulandı.</p>
    <table class="tbl"><tr><td class="dim">Simülasyon sayısı</td><td>${sim.n.toLocaleString('tr-TR')}</td></tr>
      <tr><td class="dim">Gol beklentisi (λ)</td><td>${dec(pred.lh)} – ${dec(pred.la)}</td></tr>
      <tr><td class="dim">İstatistik model λ</td><td>${dec(pred.model.lh)} – ${dec(pred.model.la)}</td></tr>
      ${pred.market ? `<tr><td class="dim">Piyasadan çözülen λ</td><td>${dec(pred.market.lh)} – ${dec(pred.market.la)}</td></tr><tr><td class="dim">Piyasa ağırlığı</td><td>%${Math.round(pred.marketWeightUsed * 100)}</td></tr>` : ''}
      <tr><td class="dim">MS 1 %95 aralığı</td><td>${pct(sim.home.ci[0], 1)} – ${pct(sim.home.ci[1], 1)}</td></tr>
      <tr><td class="dim">Tohum (tekrarlanabilirlik)</td><td>${sim.seed}</td></tr></table></div>`;
  return out;
}

const tile = (k, p, best) => `<div class="tile ${best ? 'best' : ''}"><div class="k">${k}</div><div class="v">${pct(p)}</div><div class="s">adil oran ${fairOdds(p)}</div></div>`;

function heatmap(sim) {
  const N = 6; // 0..5
  let max = 0; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) max = Math.max(max, sim.S(i, j));
  const top = sim.scores[0];
  let h = `<div class="heat" style="grid-template-columns:18px repeat(${N},1fr)"><div></div>`;
  for (let j = 0; j < N; j++) h += `<div class="hd">${j}</div>`;
  for (let i = 0; i < N; i++) {
    h += `<div class="hd">${i}</div>`;
    for (let j = 0; j < N; j++) {
      const p = sim.S(i, j), t = Math.sqrt(p / max);
      const col = i > j ? '34,225,161' : i === j ? '163,172,192' : '25,182,255';
      h += `<div class="c ${top.h === i && top.a === j ? 'top' : ''}" style="background:rgba(${col},${(0.06 + t * 0.75).toFixed(3)})">${p >= 0.005 ? (p * 100).toFixed(p >= 0.1 ? 0 : 1).replace('.', ',') : ''}</div>`;
    }
  }
  return h + '</div>';
}

function histogram(sim) {
  const arr = sim.totals.slice(0, 7);
  const rest = sim.totals.slice(7).reduce((a, b) => a + b, 0);
  arr[6] += rest;
  const mx = Math.max(...arr);
  return `<div class="hist">${arr.map((p, i) => `<div><small>%${Math.round(p * 100)}</small><i style="height:${(p / mx) * 78}%"></i><span>${i === 6 ? '6+' : i}</span></div>`).join('')}</div>`;
}

function scatter(sim, pred) {
  const pts = sim.lamSamples || [];
  if (!pts.length) return '';
  const mx = Math.max(3, ...pts.map((p) => Math.max(p[0], p[1]))) * 1.05;
  const W = 300, H = 150, pad = 22;
  const x = (v) => pad + (v / mx) * (W - pad - 6), y = (v) => H - pad - (v / mx) * (H - pad - 6);
  return `<div class="scatter"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <line x1="${pad}" y1="${H - pad}" x2="${W}" y2="${H - pad}" stroke="var(--stroke2)"/><line x1="${pad}" y1="0" x2="${pad}" y2="${H - pad}" stroke="var(--stroke2)"/>
    <line x1="${x(0)}" y1="${y(0)}" x2="${x(mx)}" y2="${y(mx)}" stroke="rgba(255,255,255,.12)" stroke-dasharray="3 4"/>
    ${pts.map((p) => `<circle cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="2" fill="${p[0] > p[1] ? 'rgba(34,225,161,.55)' : 'rgba(25,182,255,.55)'}"/>`).join('')}
    <circle cx="${x(pred.lh)}" cy="${y(pred.la)}" r="5" fill="var(--gold)" stroke="#000" stroke-width="1.5"/>
    <text x="${W - 4}" y="${H - 6}" text-anchor="end" fill="var(--muted)" font-size="10" font-weight="700">ev λ →</text>
    <text x="${pad + 4}" y="11" fill="var(--muted)" font-size="10" font-weight="700">↑ dep λ</text></svg></div>
    <div class="legend"><span><i style="background:var(--gold)"></i>Merkez tahmin</span><span><i style="background:var(--a1)"></i>Ev üstün</span><span><i style="background:var(--a2)"></i>Dep üstün</span></div>`;
}

// ---------------- ANALİZ ----------------
function paneAnaliz() {
  const { sim, pred, absH, absA } = res, s = ctx.sum;
  const all = ctx.ratings.matches || [];
  const seasonStart = seasonStartIso(all, s.date);
  const statsH = teamSeasonStats(all.filter((m) => m.date < s.date), s.home.id, seasonStart);
  const statsA = teamSeasonStats(all.filter((m) => m.date < s.date), s.away.id, seasonStart);
  const items = narrative({ pred, sim, home: s.home, away: s.away, statsH, statsA, h2h: s.h2h, lastFive: s.lastFive, absH, absA, league: ctx.league });
  const crit = selfCritique({ pred, sim, lineupInfo: ctx.lineupH, league: ctx.league });
  const rH = pred.ratings.home, rA = pred.ratings.away;
  const per = (st, k) => (st.p ? st[k] / st.p : 0);
  const row = (label, a, b, higherBetter = true, f = (x) => dec(x)) => {
    const mx = Math.max(a, b, 0.0001);
    const aB = higherBetter ? a > b : a < b, bB = higherBetter ? b > a : b < a;
    return `<div class="cmp"><div class="side l"><b class="${aB ? 'better' : ''}">${f(a)}</b><div class="bar"><i style="width:${(a / mx) * 100}%"></i></div></div><div class="lbl">${label}</div><div class="side r"><div class="bar"><i style="width:${(b / mx) * 100}%"></i></div><b class="${bB ? 'better' : ''}">${f(b)}</b></div></div>`;
  };
  let out = `<div class="card"><h3>Güç Karşılaştırması <span class="hint">${esc(s.home.short)} · ${esc(s.away.short)}</span></h3>
    ${row('Hücum endeksi', rH.att, rA.att)}
    ${row('Savunma endeksi', rH.def, rA.def, false)}
    ${row('Maç başı gol', per(statsH, 'gf'), per(statsA, 'gf'))}
    ${row('Maç başı yenen', per(statsH, 'ga'), per(statsA, 'ga'), false)}
    ${row('Galibiyet %', per(statsH, 'w'), per(statsA, 'w'), true, (x) => pct(x))}
    ${row('Gol yememe %', per(statsH, 'cs'), per(statsA, 'cs'), true, (x) => pct(x))}
    ${row('KG Var %', per(statsH, 'btts'), per(statsA, 'btts'), true, (x) => pct(x))}
    ${row('2,5 Üst %', per(statsH, 'o25'), per(statsA, 'o25'), true, (x) => pct(x))}
    <div class="disc" style="font-size:11.5px;color:var(--muted);margin-top:8px">Endeks 1,00 = lig ortalaması. Hücumda yüksek, savunmada düşük olan iyidir. Sezon istatistikleri bu ligin bu sezonki maçlarından (${statsH.p} / ${statsA.p} maç) hesaplandı.</div>
  </div>`;
  out += `<div class="card"><h3>Kahin’in Gerekçesi</h3><div class="bullets">${items.map((b) => `<div class="b"><div class="e">${b.icon}</div><div><div class="tt">${esc(b.title)}</div><div class="tx">${esc(b.text)}</div></div></div>`).join('')}</div></div>`;
  out += `<div class="card"><h3>Kendini Sorgulama <span class="hint">bu tahminin zayıf noktaları</span></h3><ul class="critique">${crit.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>`;
  if (pred.notes.length) out += `<div class="warnrow">${pred.notes.map(esc).join('<br>')}</div>`;
  return out;
}

function seasonStartIso(matches, beforeIso) {
  // Sezon başlangıcı: maçlar arasında 35 günden uzun ilk boşluktan sonrası
  const ds = matches.filter((m) => m.date < beforeIso).map((m) => Date.parse(m.date)).sort((a, b) => a - b);
  let start = ds[0] || 0;
  for (let i = 1; i < ds.length; i++) if (ds[i] - ds[i - 1] > 35 * 864e5) start = ds[i];
  return new Date(start).toISOString();
}

// ---------------- KADRO ----------------
function paneKadro() {
  const s = ctx.sum;
  const isH = lineupSide === 'h';
  const team = isH ? s.home : s.away;
  const lineup = isH ? ctx.lineupH : ctx.lineupA;
  const roster = isH ? ctx.rosterH : ctx.rosterA;
  const absent = isH ? ctx.absentH : ctx.absentA;
  const abs = isH ? res.absH : res.absA;
  const tkey = isH ? 'h' : 'a';
  let out = `<div class="teamtoggle"><button data-side="h" class="${isH ? 'on' : ''}">${logoImg(s.home.logo, 'logo', s.home.name)}${esc(s.home.short)}</button><button data-side="a" class="${!isH ? 'on' : ''}">${logoImg(s.away.logo, 'logo', s.away.name)}${esc(s.away.short)}</button></div>`;
  if (lineup) {
    const src = lineup.official
      ? `<div class="lineup-note ok">✅ <b>Resmi ilk 11</b> açıklandı (${esc(lineup.formation || '')}). İlk 11’de olmayan düzenli oyuncular otomatik olarak eksik sayıldı.</div>`
      : `<div class="lineup-note">🔮 <b>Muhtemel 11</b> — ${esc(team.short)}’ın son lig maçındaki ilk 11’i baz alındı${lineup.fromEvent ? ` (${esc(fmtDate(lineup.fromEvent.date, { day: 'numeric', month: 'short' }))}, ${esc(lineup.fromEvent.homeName)} ${lineup.fromEvent.hg}-${lineup.fromEvent.ag} ${esc(lineup.fromEvent.awayName)})` : ''}. Resmi kadro maçtan yaklaşık 1 saat önce açıklanır; uygulama yenilendiğinde otomatik güncellenir.</div>`;
    out += src + pitch(lineup, roster, absent, tkey);
  } else out += `<div class="lineup-note">Bu takım için ilk 11 verisi bulunamadı. Aşağıdaki kadro listesinden eksik oyuncuları işaretleyebilirsin.</div>`;
  out += `<div class="card"><h3>Eksik Oyuncu Etkisi</h3><p class="p-txt">Oyuncuya dokunarak “oynamayacak” olarak işaretle; model hücum/savunma gücünü oyuncunun bu sezonki gol katkısı ve ilk 11 sürekliliğine göre düzeltip yeniden simüle eder.</p>
    <table class="tbl"><tr><td class="dim">Hücum çarpanı</td><td>×${dec(abs.attack)}</td></tr><tr><td class="dim">Savunma çarpanı (yenen gol)</td><td>×${dec(abs.defense)}</td></tr><tr><td class="dim">İşaretli eksik</td><td>${absent.size}</td></tr></table></div>`;
  if (roster && roster.length) {
    const order = { G: 0, D: 1, M: 2, F: 3 };
    const list = [...roster].sort((a, b) => (order[a.pos] ?? 4) - (order[b.pos] ?? 4) || b.starts - a.starts);
    out += `<div class="card"><h3>Kadro <span class="hint">M · İ11 · G · A</span></h3><div class="plist">${list.map((p) => {
      const out_ = absent.has(p.id);
      return `<div class="p ${out_ ? 'out' : ''}" data-player="${p.id}" data-team="${tkey}" role="button"><div class="j">${esc(p.jersey || p.pos)}</div><div class="n">${esc(p.full || p.name)}<small>${esc(posTR(p.pos))}${p.injured ? ' · 🚑 ' + esc(p.injury) : ''}</small></div><div class="st">${p.apps} · ${p.starts} · ${p.goals} · ${p.assists}</div><div class="tgl ${out_ ? 'off' : ''}"></div></div>`;
    }).join('')}</div></div>`;
  }
  return out;
}
const posTR = (p) => ({ G: 'Kaleci', D: 'Defans', M: 'Orta saha', F: 'Forvet' }[p] || p);

function depth(pos) {
  const p = (pos || '').toUpperCase();
  if (p === 'G' || p === 'GK') return 0;
  if (/WB/.test(p)) return 1.5;
  if (/^(CD|CB|LB|RB|D|SW)/.test(p)) return 1;
  if (/^DM/.test(p)) return 2;
  if (/^(CM|M)(-|$)/.test(p) || p === 'M') return 2.5;
  if (/^(LM|RM)/.test(p)) return 2.7;
  if (/^(AM|CAM)/.test(p)) return 3.2;
  if (/^(LW|RW)/.test(p)) return 3.5;
  if (/^(F|CF|ST|SS)/.test(p)) return 4;
  return 2.5;
}
function lateral(pos) {
  const p = (pos || '').toUpperCase();
  if (/-L$|^L/.test(p)) return -1;
  if (/-R$|^R/.test(p)) return 1;
  return 0;
}

function pitch(lineup, roster, absent, tkey) {
  const starters = [...lineup.starters].sort((a, b) => depth(a.pos) - depth(b.pos) || lateral(a.pos) - lateral(b.pos));
  let rows = (lineup.formation || '').split('-').map(Number).filter((n) => n > 0);
  if (rows.reduce((a, b) => a + b, 0) !== starters.length - 1) {
    // formasyon yoksa derinliğe göre grupla
    const g = {}; starters.slice(1).forEach((p) => { const d = Math.round(depth(p.pos)); g[d] = (g[d] || 0) + 1; });
    rows = Object.keys(g).sort().map((k) => g[k]);
  }
  rows = [1, ...rows];
  const rmap = new Map((roster || []).map((p) => [p.id, p]));
  let idx = 0, html = '';
  rows.forEach((cnt, ri) => {
    const line = starters.slice(idx, idx + cnt).sort((a, b) => lateral(a.pos) - lateral(b.pos));
    idx += cnt;
    const y = 90 - (ri / (rows.length - 1)) * 78;
    line.forEach((p, k) => {
      const x = ((k + 1) / (cnt + 1)) * 100;
      const r = rmap.get(p.id);
      const out_ = absent.has(p.id);
      html += `<div class="pl ${ri === 0 ? 'gk' : ''} ${out_ ? 'out' : ''}" style="left:${x}%;top:${y}%" data-player="${p.id}" data-team="${tkey}" role="button">
        <div class="sh">${esc(p.jersey || '')}</div>${r && r.goals ? `<span class="g">${r.goals}⚽</span>` : ''}<div class="nm">${esc(p.name)}</div></div>`;
    });
  });
  return `<div class="pitch"><svg class="lines" viewBox="0 0 100 139" preserveAspectRatio="none" fill="none" stroke="rgba(255,255,255,.22)" stroke-width=".5">
    <rect x="4" y="4" width="92" height="131" rx="1"/><line x1="4" y1="69.5" x2="96" y2="69.5"/><circle cx="50" cy="69.5" r="11"/>
    <rect x="24" y="4" width="52" height="20"/><rect x="38" y="4" width="24" height="7"/><rect x="24" y="115" width="52" height="20"/><rect x="38" y="128" width="24" height="7"/></svg>
    ${html}</div>`;
}

// ---------------- FORM ----------------
function paneForm() {
  const s = ctx.sum;
  const block = (team, list) => {
    if (!list || !list.length) return `<div class="card"><h3>${esc(team.name)}</h3><p class="p-txt">Form verisi yok.</p></div>`;
    const pts = list.reduce((a, m) => a + (m.result === 'W' ? 3 : m.result === 'D' ? 1 : 0), 0);
    return `<div class="card"><h3>${esc(team.name)} <span class="hint">son ${list.length}: ${pts} puan</span></h3>${[...list].sort((a, b) => b.date.localeCompare(a.date)).map((m) => {
      const r = m.result === 'W' ? 'w' : m.result === 'D' ? 'd' : 'l';
      return `<div class="lrow">${logoImg(m.opp.logo, 'logo', m.opp.name)}<div class="o">${m.home ? '' : '@ '}${esc(m.opp.name)}<small>${esc(fmtDate(m.date))} · ${esc(m.comp)}</small></div><div class="s">${m.gf}-${m.ga}</div><i class="pill ${r}">${{ w: 'G', d: 'B', l: 'M' }[r]}</i></div>`;
    }).join('')}</div>`;
  };
  const all = (ctx.ratings.matches || []).filter((m) => m.date < s.date);
  const start = seasonStartIso(all, s.date);
  const sh = teamSeasonStats(all, s.home.id, start), sa = teamSeasonStats(all, s.away.id, start);
  const line = (x) => `${x.p} maç · ${x.w}G ${x.d}B ${x.l}M · ${x.gf}-${x.ga}`;
  return block(s.home, s.lastFive[s.home.id]) + block(s.away, s.lastFive[s.away.id]) +
    `<div class="card"><h3>Sezon (bu lig)</h3><table class="tbl">
      <tr><th></th><th>${esc(s.home.abbr || s.home.short)}</th><th>${esc(s.away.abbr || s.away.short)}</th></tr>
      <tr><td class="dim">Genel</td><td>${sh.w}-${sh.d}-${sh.l}</td><td>${sa.w}-${sa.d}-${sa.l}</td></tr>
      <tr><td class="dim">İç saha</td><td>${sh.home.w}-${sh.home.d}-${sh.home.l} (${sh.home.gf}:${sh.home.ga})</td><td>${sa.home.w}-${sa.home.d}-${sa.home.l} (${sa.home.gf}:${sa.home.ga})</td></tr>
      <tr><td class="dim">Deplasman</td><td>${sh.away.w}-${sh.away.d}-${sh.away.l} (${sh.away.gf}:${sh.away.ga})</td><td>${sa.away.w}-${sa.away.d}-${sa.away.l} (${sa.away.gf}:${sa.away.ga})</td></tr>
      <tr><td class="dim">Gol atamadığı</td><td>${sh.fts}</td><td>${sa.fts}</td></tr>
      <tr><td class="dim">Gol yemediği</td><td>${sh.cs}</td><td>${sa.cs}</td></tr></table>
      <div class="disc" style="font-size:11.5px;color:var(--muted);margin-top:8px">${esc(s.home.short)}: ${line(sh)} · ${esc(s.away.short)}: ${line(sa)}</div></div>`;
}

// ---------------- H2H ----------------
function paneH2H() {
  const s = ctx.sum, list = s.h2h || [];
  if (!list.length) return `<div class="card"><h3>Aralarındaki Maçlar</h3><p class="p-txt">Kaynakta bu iki takımın geçmiş karşılaşması bulunamadı.</p></div>`;
  let w = 0, d = 0, l = 0, g = 0;
  list.forEach((m) => { const hg = m.homeId === s.home.id ? m.hg : m.ag, ag = m.homeId === s.home.id ? m.ag : m.hg; g += m.hg + m.ag; if (hg > ag) w++; else if (hg === ag) d++; else l++; });
  return `<div class="card"><h3>Aralarındaki Maçlar <span class="hint">${list.length} maç · ort. ${dec(g / list.length, 1)} gol</span></h3>
    <div class="tally"><div><b style="color:var(--home)">${w}</b><span>${esc(s.home.short)}</span></div><div><b>${d}</b><span>Beraberlik</span></div><div><b style="color:var(--away)">${l}</b><span>${esc(s.away.short)}</span></div></div></div>
    <div class="card">${list.map((m) => `<div class="h2hrow"><div class="hn ${m.hg > m.ag ? 'w' : ''}">${esc(m.homeName)}</div><div class="sc">${m.hg} - ${m.ag}<small>${esc(fmtDate(m.date, { month: 'short', year: 'numeric' }))}</small></div><div class="an ${m.ag > m.hg ? 'w' : ''}">${esc(m.awayName)}</div></div>`).join('')}</div>`;
}

// ---------------- KAYNAK ----------------
function paneKaynak() {
  const s = ctx.sum, L = ctx.league;
  const srcs = sourcesFor(L.cc);
  const r = ctx.ratings;
  const logs = fetchLog.slice(0, 14);
  return `<div class="card"><h3>Veri Kaynağı</h3>
    <p class="p-txt"><b>ESPN açık futbol veri servisi</b> — fikstür, skor, ilk 11, oyuncu istatistikleri, H2H ve kapanış oranları (${esc(s.espnOdds ? s.espnOdds.provider : 'oran yok')}). Veriler lisanslı maç verisi sağlayıcılarından gelir ve dünya çapında milyonlarca kullanıcıya sunulur. Ücretsizdir, anahtar gerektirmez.</p>
    <p class="p-txt"><b>Maçkolik (iddaa oranları)</b> — ${s.iddaa ? `bu maçın iddaa 1X2${s.iddaa.ou ? ' ve 2,5 alt/üst' : ''} oranları bulundu${s.odds === s.iddaa ? ' ve modelde piyasa bilgisi olarak kullanıldı' : ' (karşılaştırma için gösteriliyor)'}` : 'bu maç için iddaa oranı bulunamadı'}. Türkiye liglerinde iddaa oranı önceliklidir.</p>
    <table class="tbl"><tr><td class="dim">Modelde kullanılan maç</td><td>${r.n}</td></tr><tr><td class="dim">Model kaynağı</td><td>${r.source === 'league' ? 'Lig geneli (bu + geçen sezon)' : 'Takımların turnuva maçları'}</td></tr>
      <tr><td class="dim">Zaman ağırlığı (yarı ömür)</td><td>${settings.halfLifeDays} gün</td></tr><tr><td class="dim">Analiz zamanı</td><td>${esc(new Date(s.fetchedAt).toLocaleString('tr-TR'))}</td></tr></table></div>
  <div class="card"><h3>${esc(L.country)} için doğrulama kaynakları</h3><p class="p-txt">Kadro, ceza ve sakatlık bilgisini çapraz kontrol etmek için ${esc(L.country)}’nin resmi ve en güvenilir kaynakları:</p>
    <div class="srcs">${srcs.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${icon.shield}<span>${esc(x.name)}</span>${icon.chev}</a>`).join('')}</div></div>
  <div class="card"><h3>Yöntem</h3>
    <p class="p-txt">1) Ligdeki tüm oynanmış maçlardan (bu ve geçen sezon) her takım için <b>hücum ve savunma gücü</b> hesaplanır; yeni maçlar daha ağır basar, az veri olan takımlar lig ortalamasına çekilir.</p>
    <p class="p-txt">2) İki takımın gücünden <b>gol beklentisi</b> çıkar; aralarındaki maçlar ve işaretlenen eksik oyuncular küçük düzeltmeler yapar.</p>
    <p class="p-txt">3) Oran varsa, piyasa olasılıklarından geri çözülen gol beklentisiyle <b>harmanlanır</b>.</p>
    <p class="p-txt">4) Maç, belirsizlik dahil <b>${settings.sims.toLocaleString('tr-TR')} kez simüle edilir</b>; tüm pazarlar bu simülasyonlardan sayılır.</p>
    <p class="p-txt">Modelin geçmiş isabeti <b>Karne</b> sekmesinde, gerçek sonuçlarla ölçülür.</p></div>
  <div class="card"><h3>Son veri çağrıları</h3>${logs.map((x) => `<div class="mono" style="padding:4px 0;border-top:1px solid var(--stroke)">${esc(new Date(x.at).toLocaleTimeString('tr-TR'))} · ${esc(x.url.replace(/^https:\/\/site\.(web\.)?api\.espn\.com\/apis\//, ''))}</div>`).join('') || '<p class="p-txt">Bu oturumda veriler önbellekten geldi.</p>'}</div>`;
}

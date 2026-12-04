// Kahin — dünya maçı sayfası (ESPN'de olmayan maçlar: Maçkolik / FotMob)
// Bu maçlar için takım geçmişi yok; tahmin, varsa iddaa oranlarından (piyasa) 5.000 simülasyonla üretilir.
import { findWorld, refreshWorld } from '../world.js';
import { impliedProbs, fitLambdasToMarket } from '../model.js';
import { runSimulation, hashSeed } from '../sim.js';
import { inPlay } from '../live.js';
import { PitchAnimator } from '../pitchanim.js';
import { findFotmobId, getFmDetail, fmBlock } from '../fmdetail.js';
import { esc, pct, dec, fairOdds, fmtTime, fmtDay, icon, monoHTML, toast, settings } from '../ui.js';
import { macVar, macDegistir } from '../bildirim.js';

let el, key, rec, alive = false, timer = null, anim = null, lastScore = null, lam = null, sim = null, fmId = null, fmData = null, fmAt = 0;

export function mount(element, p) {
  el = element; key = p.key; alive = true; rec = null; anim = null; lastScore = null; lam = null; sim = null; fmId = null; fmData = null; fmAt = 0;
  el.innerHTML = `<div class="navbar"><button class="iconbtn" id="w-back" aria-label="Geri">${icon.back}</button><div class="t" id="w-title">Maç</div><button class="iconbtn" id="w-refresh" aria-label="Yenile">${icon.refresh}</button></div>
    <div id="w-hero"><div class="hero" style="min-height:160px"></div></div><div id="w-body"><div class="card sk"><div class="sk-line w60"></div><div class="sk-line w80"></div></div></div>`;
  el.querySelector('#w-back').addEventListener('click', () => window.kahinBack());
  el.querySelector('#w-refresh').addEventListener('click', () => tick(true));
  el.querySelector('#w-hero').addEventListener('click', (e) => {
    if (!e.target.closest('[data-wfav]') || !rec) return;
    const f = favRef();
    const on = macDegistir({ ...f, h: rec.home, d: rec.away, t: rec.kickoff });
    toast(on ? '🔔 Maç takipte: başlama, goller ve sonuç bildirilecek' : 'Maç takibi kapatıldı');
    renderHero();
  });
  start();
}
export function destroy() { alive = false; clearTimeout(timer); if (anim) anim.destroy(); anim = null; }

const minuteOf = (r) => { if (r.detail === 'Devre') return 45; const m = String(r.detail || '').match(/(\d+)(?:\+(\d+))?/); return m ? Math.min(95, +m[1] + +(m[2] || 0)) : 0; };

async function start() {
  try { rec = await findWorld(key); } catch { rec = null; }
  if (!alive) return;
  if (!rec) { el.querySelector('#w-body').innerHTML = `<div class="err">Maç bulunamadı. Listeden tekrar aç.</div>`; return; }
  lastScore = rec.score ? { ...rec.score } : null;
  if (rec.odds) {
    const imp = impliedProbs(rec.odds);
    lam = fitLambdasToMarket(imp);
    lam.imp = imp;
    sim = await runSimulation({ lh: lam.lh, la: lam.la, cvH: 0.08, cvA: 0.08, n: settings.sims, seed: hashSeed(key) });
  }
  if (!alive) return;
  renderHero(); renderBody();
  loadFm();
  if (rec.state === 'in' || rec.state === 'pre') schedule();
}

function schedule() { clearTimeout(timer); timer = setTimeout(() => tick(false), 20000); }

async function tick(manual) {
  if (!rec) return;
  const btn = el.querySelector('#w-refresh'); btn.classList.add('spin');
  try {
    const prevState = rec.state, prevDetail = rec.detail;
    await refreshWorld(rec);
    if (prevState !== rec.state) { if (anim) { anim.destroy(); anim = null; } renderBody(); if (rec.state === 'in') toast('Maç başladı — canlı izleniyor'); }
    // Maçkolik yalnızca skor, dakika ve devre bilgisi veriyor: bu gerçek durum değişimleri büyük yazıyla gösterilir
    if (anim) {
      if (prevState === 'pre' && rec.state === 'in') anim.showBig('BAŞLAMA VURUŞU', null);
      else if (prevDetail !== 'Devre' && rec.detail === 'Devre') anim.showBig('DEVRE ARASI', null, undefined, rec.score ? `${rec.score.h} - ${rec.score.a}` : '');
      else if (prevDetail === 'Devre' && rec.state === 'in' && rec.detail !== 'Devre') anim.showBig('İKİNCİ YARI', null);
      else if (prevState === 'in' && rec.state === 'post') anim.showBig('MAÇ SONU', null, undefined, rec.score ? `${rec.score.h} - ${rec.score.a}` : '');
    }
    const sc = rec.score;
    if (sc && lastScore && anim) {
      for (const [k, home] of [['h', true], ['a', false]]) {
        for (let i = lastScore[k]; i < sc[k]; i++) {
          anim.enqueue([{ id: 'g' + Date.now() + k + i, type: 'Goal', home, goal: true, minute: rec.detail, sec: 0, player: '', x: home ? 90 : 10, y: 50, x2: home ? 100 : 0, y2: 50, shot: true, hs: sc.h, as: sc.a }]);
          toast(`⚽ GOL! ${home ? rec.home : rec.away} · ${sc.h}-${sc.a}`);
        }
      }
    }
    lastScore = sc ? { ...sc } : lastScore;
    renderHero(); updateLive();
    if (manual || Date.now() - fmAt > 45000) loadFm();
    if (manual) toast('Güncellendi');
  } catch { if (manual) toast('Bağlantı yok, tekrar denenecek'); }
  btn.classList.remove('spin');
  if (alive && (rec.state === 'in' || rec.state === 'pre')) schedule();
}

function renderHero() {
  const live = rec.state === 'in', post = rec.state === 'post';
  const sc = rec.score;
  const mid = sc ? `<div class="score">${sc.h}<span style="opacity:.4;margin:0 6px">:</span>${sc.a}</div><div class="st ${live ? 'live' : ''}">${live ? '<span class="livedot"></span>' : ''}${esc(rec.detail || (post ? 'Maç Sonu' : ''))}</div>`
    : `<div class="kick">${fmtTime(rec.kickoff)}</div><div class="st">${rec.state === 'postponed' ? 'ERTELENDİ' : ''}</div>`;
  el.querySelector('#w-hero').innerHTML = `<div class="hero"><div class="meta"><b>${esc(fmtDay(rec.kickoff))}</b> · ${esc(rec.league)}</div>
    <div class="row"><div class="tm">${monoHTML(rec.home)}<div class="n">${esc(rec.home)}</div></div><div class="mid">${mid}</div><div class="tm">${monoHTML(rec.away)}<div class="n">${esc(rec.away)}</div></div></div>${wFav()}</div>`;
  el.querySelector('#w-title').innerHTML = `${esc(rec.home)} – ${esc(rec.away)}<small>${esc(rec.country)}</small>`;
}

// Bu maçı bildirim için takip et (Maçkolik kaydı varsa onunla; ESPN maçıysa ESPN ile)
function favRef() { return rec.espn ? { s: 'e', l: rec.espn.slug, id: rec.espn.id } : rec.mk ? { s: 'mk', l: '', id: rec.mk.id } : null; }
function wFav() {
  const f = favRef();
  if (!f || rec.state === 'post') return '';
  const on = macVar(f.s, f.id);
  return `<div class="favrow"><button class="favb ${on ? 'on' : ''}" data-wfav="1">🔔 ${on ? 'Takipte' : 'Maçı takip et'}</button></div>`;
}

function renderBody() {
  const body = el.querySelector('#w-body');
  const live = rec.state === 'in', post = rec.state === 'post';
  let out = '';
  if (live || post) {
    out += `<div class="card livecard"><div class="lv-head"><div class="lv-st">${live ? '<span class="livedot"></span><b>CANLI</b>' : '<b>MAÇ SONU</b>'}<span id="w-min"> · ${esc(rec.detail || '')}</span></div>
      <div class="lv-sc"><span>${esc(rec.home)}</span><b id="w-score">${rec.score ? rec.score.h + ' - ' + rec.score.a : '–'}</b><span>${esc(rec.away)}</span></div></div>
      <div class="lv-mode">📡 <b>Canlı skor modu.</b> Bu maç ${esc(rec.sources.join(' + '))} kaynağından izleniyor; kaynak bu maç için pas, şut ya da istatistik yayınlamıyor. Bu yüzden bu maçta atak yönü ve taç/korner gibi anlar gösterilemez (uydurulmaz). Skor ve dakika 20 sn'de bir yenilenir; goller, devre ve maç sonu sahada büyük yazıyla gösterilir.</div>
      <div class="pitchwrap"><canvas id="w-cv"></canvas></div></div>`;
  }
  if (sim) {
    const v = [{ l: `MS 1 · ${rec.home}`, p: sim.home.p }, { l: 'MS X · Beraberlik', p: sim.draw.p }, { l: `MS 2 · ${rec.away}`, p: sim.away.p }].sort((a, b) => b.p - a.p)[0];
    out += `<div class="card" id="w-inplay"></div>`;
    out += `<div class="verdict"><div class="lbl">${icon.spark} KAHİN TAHMİNİ · İDDAA ORANLARINDAN</div>
      <div class="pick"><div class="t">${esc(v.l)}</div><div class="p">${pct(v.p)}</div></div>
      <div class="badges"><span class="badge">Gol: <b>${sim.over[2.5].p > 0.5 ? '2,5 Üst' : '2,5 Alt'}</b> ${pct(Math.max(sim.over[2.5].p, sim.under[2.5].p))}</span><span class="badge">KG: <b>${sim.bttsYes.p > 0.5 ? 'Var' : 'Yok'}</b> ${pct(Math.max(sim.bttsYes.p, sim.bttsNo.p))}</span><span class="badge">Skor: <b>${sim.scores[0].h}-${sim.scores[0].a}</b> ${pct(sim.scores[0].p, 1)}</span></div>
      <div class="disc">Bu ligde Kahin'in takım geçmişi verisi yok. Tahmin, iddaa oranlarından (marjı temizlenmiş) çözülen gol beklentileriyle ${sim.n.toLocaleString('tr-TR')} simülasyondan üretildi; piyasanın görüşünü yansıtır, bağımsız istatistik analizi değildir.</div></div>
      <div class="card"><h3>Oranlar ve Olasılıklar</h3><table class="tbl"><tr><th></th><th>1</th><th>X</th><th>2</th></tr>
        <tr><td class="dim">iddaa oranı</td><td>${dec(rec.odds.home)}</td><td>${dec(rec.odds.draw)}</td><td>${dec(rec.odds.away)}</td></tr>
        <tr><td class="dim">Marjsız olasılık</td><td>${pct(lam.imp.home, 1)}</td><td>${pct(lam.imp.draw, 1)}</td><td>${pct(lam.imp.away, 1)}</td></tr>
        <tr class="kahin"><td>Kahin (sim.)</td><td>${pct(sim.home.p, 1)}</td><td>${pct(sim.draw.p, 1)}</td><td>${pct(sim.away.p, 1)}</td></tr></table>
        <div class="grid2" style="margin-top:12px">
          <div class="tile"><div class="k">2,5 Üst</div><div class="v">${pct(sim.over[2.5].p)}</div><div class="s">${rec.odds.ou ? 'oran ' + dec(rec.odds.ou.over) : 'adil ' + fairOdds(sim.over[2.5].p)}</div></div>
          <div class="tile"><div class="k">2,5 Alt</div><div class="v">${pct(sim.under[2.5].p)}</div><div class="s">${rec.odds.ou ? 'oran ' + dec(rec.odds.ou.under) : 'adil ' + fairOdds(sim.under[2.5].p)}</div></div>
          <div class="tile"><div class="k">KG Var</div><div class="v">${pct(sim.bttsYes.p)}</div><div class="s">adil ${fairOdds(sim.bttsYes.p)}</div></div>
          <div class="tile"><div class="k">Beklenen gol</div><div class="v">${dec(lam.lh)} – ${dec(lam.la)}</div><div class="s">oranlardan</div></div></div>
        <div class="scorelist">${sim.scores.slice(0, 6).map((x) => `<div><b>${x.h}-${x.a}</b><span>${pct(x.p, 1)}</span></div>`).join('')}</div></div>`;
  } else {
    out += `<div class="card"><h3>Tahmin</h3><p class="p-txt">Bu maç için iddaa oranı ve Kahin'in takım geçmişi verisi yok; dürüst bir olasılık üretmek için yeterli veri bulunmuyor. Tam analiz (model, kadro, H2H, canlı saha) ESPN kapsamındaki 46 ligde yapılır.</p></div>`;
  }
  out += `<div id="w-fm"></div>`;
  out += `<div class="card"><h3>Kaynak</h3><table class="tbl"><tr><td class="dim">Veri kaynakları</td><td>${esc(rec.sources.join(', '))}</td></tr><tr><td class="dim">Lig</td><td>${esc(rec.league)}</td></tr><tr><td class="dim">Ülke</td><td>${esc(rec.country)}</td></tr><tr><td class="dim">Başlama</td><td>${esc(fmtTime(rec.kickoff))}</td></tr></table></div>`;
  body.innerHTML = out;
  const cv = el.querySelector('#w-cv');
  if (cv) {
    anim = new PitchAnimator(cv, { homeName: rec.home, awayName: rec.away });
    anim.mode = 'live';
    anim.statsInfo = { text: live ? `${rec.detail || ''} · skor ${rec.score ? rec.score.h + '-' + rec.score.a : ''}` : `Maç sonu ${rec.score ? rec.score.h + '-' + rec.score.a : ''}` };
  }
  updateLive();
}

async function loadFm() {
  fmAt = Date.now();
  if (rec.state === 'pre' || rec.state === 'postponed') return;
  try {
    if (!fmId) fmId = (rec.fm && rec.fm.id) || await findFotmobId({ home: rec.home, away: rec.away, kickoff: rec.kickoff });
    const d = fmId ? await getFmDetail(fmId) : null;
    if (d) fmData = d;
  } catch { /* yoksa gösterme */ }
  const box = el && el.querySelector('#w-fm');
  if (box && fmData) {
    box.innerHTML = fmBlock(fmData, rec.home, rec.away);
    const m = el.querySelector('.lv-mode');
    const parts = [(fmData.momentum || []).length > 2 && 'baskı grafiği', (fmData.shots || []).length && 'şut haritası', (fmData.stats || []).length && 'detaylı istatistik'].filter(Boolean);
    if (m) m.innerHTML = `📡 <b>Canlı mod.</b> Skor ve dakika ${esc(rec.sources.join(' + '))} kaynağından 20 sn'de bir${parts.length ? `; ${parts.join(', ')} FotMob'dan ~1–2 dk gecikmeyle gelir` : ''}. Goller sahada canlandırılır.`;
  }
}

function updateLive() {
  const sc = el.querySelector('#w-score'); if (sc && rec.score) sc.textContent = `${rec.score.h} - ${rec.score.a}`;
  const mn = el.querySelector('#w-min'); if (mn) mn.textContent = ' · ' + (rec.detail || '');
  if (anim) anim.statsInfo = { text: rec.state === 'in' ? `${rec.detail || ''} · skor ${rec.score ? rec.score.h + '-' + rec.score.a : ''}` : `Maç sonu ${rec.score ? rec.score.h + '-' + rec.score.a : ''}` };
  const box = el.querySelector('#w-inplay');
  if (box && lam) {
    if (rec.state !== 'in' || !rec.score) { box.remove(); return; }
    const ip = inPlay({ lh: lam.lh, la: lam.la, minute: minuteOf(rec), score: rec.score, n: settings.sims });
    box.innerHTML = `<h3>Canlı Kazanma Olasılığı <span class="hint">${esc(rec.detail || '')} · kalan süre</span></h3>
      <div class="tri"><div class="h" style="flex-grow:${ip.home}">${Math.round(ip.home * 100)}</div><div class="d" style="flex-grow:${ip.draw}">${Math.round(ip.draw * 100)}</div><div class="a" style="flex-grow:${ip.away}">${Math.round(ip.away * 100)}</div></div>
      <div class="tri-l"><span>${esc(rec.home)}</span><span>Beraberlik</span><span>${esc(rec.away)}</span></div>
      <div class="p-txt" style="font-size:12.5px;margin-top:8px">Sıradaki gol: ${esc(rec.home)} ${pct(ip.nextH)} · başka gol yok ${pct(ip.none)} · ${esc(rec.away)} ${pct(ip.nextA)}. En olası son skor: ${ip.top.map((t) => `<b>${t.score}</b> ${pct(t.p)}`).join(' · ')}</div>`;
  }
}

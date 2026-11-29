// Kahin — "Canlı / Tekrar" sekmesi: animasyonlu saha, canlı olasılık, baskı grafiği, istatistik, olay akışı.
import { LiveFeed, liveStats, momentum, inPlay, TYPE_TR } from '../live.js';
import { PitchAnimator } from '../pitchanim.js';
import { esc, pct, settings, toast } from '../ui.js';
import { APP_VERSION } from '../config.js';

const POLL_MS = 10000;

export function createLive({ ctx, getRes, onScore }) {
  const s = ctx.sum;
  const isLive = s.status.state === 'in';
  const feed = new LiveFeed(ctx.slug, ctx.id, s.home.id);
  let anim = null, pane = null, timer = null, loaded = false, loadErr = null, playedIdx = -1, finished = !isLive;
  let speed = isLive ? 1 : 12, sinceUpdate = 0;
  // Canlı tempo: ESPN olayları ~dakikada bir parti halinde yayınlar. Maçı sabit bir gecikmeyle,
  // her olayı gerçek saatinde oynatırız (TV yayını gibi) — partiler arasında donma olmaz.
  let delay = 45000, pumpTimer = null;
  const dispatched = new Set();
  const newestWall = (arr) => arr.reduce((m, p) => (p.wall && p.wall > m ? p.wall : m), 0);
  function adaptDelay(arr, initial) {
    if (initial) {
      // ilk tampon: verinin gecikmesi + ~70 sn (iPhone ölçümü: partiler ~62 sn arayla; geç parti gelirse tampon kendini büyütür)
      const w = newestWall(arr);
      if (w) delay = Math.min(180000, Math.max(45000, Date.now() - w + 70000));
      return;
    }
    // yeni partinin EN ESKİ olayı oynatma noktasının gerisinde kaldıysa tamponu büyüt (bir daha boşluğa düşmesin)
    const walls = arr.map((p) => p.wall).filter(Boolean);
    if (!walls.length) return;
    const need = Date.now() - Math.min(...walls) + 8000;
    if (need > delay) delay = Math.min(180000, need);
  }
  function pump() {
    if (!anim) return;
    const head = Date.now() - delay;
    for (const p of feed.plays) {
      if (dispatched.has(p.id)) continue;
      if (p.wall && p.wall > head) break;
      dispatched.add(p.id);
      anim.enqueue([p]);
    }
    const dl = pane && pane.querySelector('#lv-delay');
    if (dl) dl.textContent = `≈${Math.round(delay / 1000)} sn gecikmeli`;
  }
  const H = s.home.short, A = s.away.short;

  const loadP = feed.loadAll().then(() => { loaded = true; if (isLive) { adaptDelay(feed.plays, true); schedule(); } }).catch((e) => { loadErr = e; });

  // ---------- Tanı ölçümleri (telefonda ne olduğunu sayılarla görmek için) ----------
  const diag = { start: Date.now(), polls: 0, errors: 0, lastErr: '', lastPollAt: 0, lastFreshAt: 0, batches: [], lastPlayAt: 0, maxIdle: 0, idleOver10: 0, played: 0, hidden: 0 };
  let diagOpen = false, diagTimer = null;
  const onVis = () => { if (document.hidden) diag.hidden++; };
  document.addEventListener('visibilitychange', onVis);
  function schedule() {
    clearTimeout(timer);
    if (finished) return;
    timer = setTimeout(async () => {
      try {
        const fresh = await feed.poll();
        diag.polls++; diag.lastPollAt = Date.now();
        if (fresh.length) {
          const ws = fresh.map((p) => p.wall).filter(Boolean);
          diag.lastFreshAt = Date.now();
          diag.batches.push({ at: Date.now(), n: fresh.length, oldestLag: ws.length ? Math.round((Date.now() - Math.min(...ws)) / 1000) : null, newestLag: ws.length ? Math.round((Date.now() - Math.max(...ws)) / 1000) : null });
          if (diag.batches.length > 30) diag.batches.shift();
          adaptDelay(fresh, false);
          if (fresh.some((p) => /end regular|full time/i.test(p.type))) finished = true;
          // skor ve paneller sahadaki oynatmayla birlikte ilerler (onPlay); sekme kapalıysa skoru yine güncelle
          if (!anim) { const st = liveStats(feed.plays); onScore && onScore(st.score, lastMinute(feed.plays)); }
        }
      } catch (e) { diag.errors++; diag.lastErr = String((e && e.message) || e).slice(0, 80); /* sonraki turda tekrar dene */ }
      schedule();
    }, POLL_MS);
  }

  function html() {
    return `<div class="card livecard">
      <div class="lv-head">
        <div class="lv-st">${isLive ? '<span class="livedot"></span><b>CANLI</b>' : '<b>MAÇ TEKRARI</b>'}<span id="lv-min"></span>${isLive ? '<small class="lv-delay" id="lv-delay"></small>' : ''}</div>
        <div class="lv-sc"><span>${esc(H)}</span><b id="lv-score">–</b><span>${esc(A)}</span></div>
      </div>
      <div class="pitchwrap"><canvas id="lv-cv"></canvas><div class="lv-load" id="lv-load">Olay verisi yükleniyor…</div></div>
      <div class="lv-tick" id="lv-tick"><span class="m"></span><span class="t">Maçın olay akışı bekleniyor</span></div>
      ${!isLive ? `<div class="lv-ctrl">
        <button class="lv-play" id="lv-play" aria-label="Oynat/Durdur">❚❚</button>
        <input type="range" id="lv-seek" min="0" max="100" value="0">
        <div class="segc lv-spd">${[4, 12, 30].map((x) => `<button data-spd="${x}" class="${x === speed ? 'on' : ''}">${x}×</button>`).join('')}</div>
      </div><div class="lv-goals" id="lv-goals"></div>` : ''}
      <div class="lv-diagbar"><button class="chip" id="lv-diagbtn">🛠 Tanı</button></div><div class="lv-diag" id="lv-diag" hidden></div>
      <div class="lv-legend"><span><i style="background:var(--home)"></i>${esc(H)} → hücum yönü</span><span>← ${esc(A)}<i style="background:var(--away)"></i></span></div>
    </div>
    <div class="card"><h3>${isLive ? 'Canlı Kazanma Olasılığı' : 'O Andaki Kazanma Olasılığı'} <span class="hint">kalan süre · ${settings.sims.toLocaleString('tr-TR')} sim.</span></h3><div id="lv-prob"></div></div>
    <div class="card"><h3>Baskı Grafiği <span class="hint">3 dk dilimler · rakip yarı sahada olay</span></h3><div id="lv-mom"></div></div>
    <div class="card"><h3>İstatistikler <span class="hint">olay verisinden</span></h3><div id="lv-stats"></div></div>
    <div class="card"><h3>Maçın Olayları</h3><div id="lv-events"></div></div>
    <div class="foot" style="margin-top:8px">Top, maçtaki gerçek pas, şut ve müdahalelerin saha koordinatlarıyla hareket eder. Veri: ESPN olay akışı (Stats Perform). Canlı yayın, olayların kesintisiz akması için yaklaşık 1,5–2 dk geriden ve gerçek temposunda oynatılır; sahadaki duraksamalar maçın kendi duraksamalarıdır.</div>`;
  }

  async function mount(p) {
    pane = p;
    const cv = pane.querySelector('#lv-cv');
    anim = new PitchAnimator(cv, { homeName: H, awayName: A, onPlay: (pl) => onPlay(pl) });
    anim.mode = isLive ? 'live' : 'replay';
    anim.setSpeed(speed);
    await loadP;
    if (!pane || !anim) return;
    const ld = pane.querySelector('#lv-load');
    if (loadErr || !feed.plays.length) {
      ld.textContent = loadErr ? 'Olay verisi alınamadı. Bağlantını kontrol et.' : 'Bu maç için olay verisi henüz yok.';
      return;
    }
    ld.remove();
    if (isLive) {
      // oynatma noktasından ~12 sn öncesine kadarki olayları atla; oradan itibaren gerçek tempoda oynat
      const skipBefore = Date.now() - delay - 12000;
      feed.plays.forEach((p, i) => { if (!p.wall || p.wall <= skipBefore) { dispatched.add(p.id); playedIdx = i; } });
      if (dispatched.size === feed.plays.length) { const k = Math.max(0, feed.plays.length - 8); feed.plays.slice(k).forEach((p) => dispatched.delete(p.id)); playedIdx = k - 1; }
      clearInterval(pumpTimer); pumpTimer = setInterval(pump, 200); pump();
    } else {
      renderGoals();
      seek(0);
    }
    refreshPanels(isLive ? Math.max(0, playedIdx) : 0);
  }

  function unmount() { clearInterval(diagTimer); diagOpen = false; clearInterval(pumpTimer); if (anim) anim.destroy(); anim = null; pane = null; }
  function destroy() { unmount(); clearTimeout(timer); finished = true; document.removeEventListener('visibilitychange', onVis); }

  function onPlay(p) {
    playedIdx = feed.plays.indexOf(p);
    const nowT = Date.now();
    if (diag.lastPlayAt && !document.hidden) { const gap = nowT - diag.lastPlayAt; if (gap > diag.maxIdle) diag.maxIdle = gap; if (gap > 10000) diag.idleOver10++; }
    diag.lastPlayAt = nowT; diag.played++;
    if (!pane) return;
    const tick = pane.querySelector('#lv-tick');
    if (tick) {
      const team = p.home == null ? '' : p.home ? H : A;
      tick.className = 'lv-tick ' + (p.goal ? 'goal' : p.home == null ? '' : p.home ? 'h' : 'a');
      tick.innerHTML = `<span class="m">${esc(p.minute)}</span><span class="t"><b>${esc(p.goal ? (p.ownGoal ? 'KENDİ KALESİNE GOL!' : 'GOL!') : TYPE_TR[p.type] || p.type)}</b> ${esc(p.player || team)}${p.player && team ? ` <small>${esc(team)}</small>` : ''}</span>`;
    }
    const mn = pane.querySelector('#lv-min'); if (mn) mn.textContent = ' · ' + p.minute;
    const sc = pane.querySelector('#lv-score'); if (sc && p.hs != null) sc.textContent = `${p.hs} - ${p.as}`;
    if (isLive && p.hs != null && onScore) onScore({ h: p.hs, a: p.as }, Math.min(95, Math.floor(p.sec / 60)));
    const seekEl = pane.querySelector('#lv-seek');
    if (seekEl && !seekEl._drag) seekEl.value = Math.round((playedIdx / Math.max(1, feed.plays.length - 1)) * 100);
    if (++sinceUpdate >= 8 || p.goal || p.red) { sinceUpdate = 0; refreshPanels(playedIdx); }
  }

  function upto(i) { return feed.plays.slice(0, Math.max(0, i) + 1); }

  function refreshPanels(i) {
    if (!pane) return;
    const plays = upto(i);
    const st = liveStats(plays);
    const sc = pane.querySelector('#lv-score'); if (sc) sc.textContent = `${st.score.h} - ${st.score.a}`;
    // canlı olasılık
    const res = getRes();
    const probEl = pane.querySelector('#lv-prob');
    if (probEl && res) {
      const minute = lastMinute(plays);
      const ip = inPlay({ lh: res.pred.lh, la: res.pred.la, minute, score: st.score, redH: st.h.red, redA: st.a.red, n: settings.sims });
      const done = !isLive && i >= feed.plays.length - 1;
      probEl.innerHTML = `<div class="tri"><div class="h" style="flex-grow:${ip.home}">${Math.round(ip.home * 100)}</div><div class="d" style="flex-grow:${ip.draw}">${Math.round(ip.draw * 100)}</div><div class="a" style="flex-grow:${ip.away}">${Math.round(ip.away * 100)}</div></div>
        <div class="tri-l"><span>${esc(H)}</span><span>Beraberlik</span><span>${esc(A)}</span></div>
        ${done ? '' : `<div class="grid3" style="margin-top:12px">
          <div class="tile"><div class="k">Sıradaki gol ${esc(H)}</div><div class="v">${pct(ip.nextH)}</div></div>
          <div class="tile"><div class="k">Başka gol yok</div><div class="v">${pct(ip.none)}</div></div>
          <div class="tile"><div class="k">Sıradaki gol ${esc(A)}</div><div class="v">${pct(ip.nextA)}</div></div></div>
          <div class="p-txt" style="font-size:12.5px;margin-top:10px">${minute}. dakika, skor ${st.score.h}-${st.score.a}. Kalan süre için beklenen gol: ${ip.remH.toFixed(2).replace('.', ',')} – ${ip.remA.toFixed(2).replace('.', ',')}. En olası son skorlar: ${ip.top.map((t) => `<b>${t.score}</b> ${pct(t.p)}`).join(' · ')}${st.h.red || st.a.red ? '. Kırmızı kart etkisi modele dahil edildi (tahmini).' : '.'}</div>`}`;
    }
    // baskı grafiği
    const momEl = pane.querySelector('#lv-mom');
    if (momEl) momEl.innerHTML = momentumSVG(momentum(plays), plays);
    // istatistik
    const stEl = pane.querySelector('#lv-stats');
    if (stEl) {
      const row = (label, a, b, f = (x) => x) => {
        const tot = a + b || 1;
        return `<div class="lstat"><b>${f(a)}</b><div class="lsb"><i class="h" style="width:${(a / tot) * 100}%"></i><i class="a" style="width:${(b / tot) * 100}%"></i></div><b>${f(b)}</b><span>${label}</span></div>`;
      };
      stEl.innerHTML = row('Topla oynama (pas payı)', st.h.poss, st.a.poss, (x) => pct(x)) + row('Şut', st.h.shots, st.a.shots) + row('İsabetli şut', st.h.onTarget, st.a.onTarget) +
        row('Korner', st.h.corners, st.a.corners) + row('Rakip yarıda pas', st.h.finalThird, st.a.finalThird) + row('Pas', st.h.passes, st.a.passes) +
        row('Faul', st.h.fouls, st.a.fouls) + row('Ofsayt', st.h.offsides, st.a.offsides) + row('Sarı kart', st.h.yellow, st.a.yellow) + row('Kırmızı kart', st.h.red, st.a.red);
    }
    // olaylar
    const evEl = pane.querySelector('#lv-events');
    if (evEl) {
      const key = plays.filter((p) => p.goal || p.red || p.yellow || /substitution|penalty - (missed|saved)/i.test(p.type) || /halftime|start 2nd/i.test(p.type)).reverse();
      evEl.innerHTML = key.length ? key.map((p) => {
        const ic = p.goal ? '⚽' : p.red ? '🟥' : p.yellow ? '🟨' : /substitution/i.test(p.type) ? '🔁' : /penalty/i.test(p.type) ? '❌' : '⏱️';
        const side = p.home == null ? 'c' : p.home ? 'h' : 'a';
        return `<div class="lev ${side}"><span class="mn">${esc(p.minute)}</span><span class="ic">${ic}</span><span class="tx"><b>${esc(p.goal ? (p.ownGoal ? 'KENDİ KALESİNE GOL' : 'GOL') + (p.hs != null ? ` (${p.hs}-${p.as})` : '') : TYPE_TR[p.type] || p.type)}</b> ${esc(p.player)}${p.home != null ? ` <small>${esc(p.home ? H : A)}</small>` : ''}</span></div>`;
      }).join('') : '<p class="p-txt">Henüz önemli olay yok.</p>';
    }
  }

  function renderGoals() {
    const g = pane && pane.querySelector('#lv-goals');
    if (!g) return;
    const goals = feed.plays.map((p, i) => ({ p, i })).filter((x) => x.p.goal);
    g.innerHTML = goals.length ? `<span class="lbl">Gollere git:</span>` + goals.map((x) => `<button data-goto="${x.i}" class="chip ${x.p.home ? 'gh' : 'ga'}">⚽ ${esc(x.p.minute)} ${esc(x.p.player || '')}${x.p.ownGoal ? ' (k.k.)' : ''}</button>`).join('') : '<span class="lbl">Bu maçta gol yok</span>';
  }

  function seek(i) {
    if (!anim) return;
    i = Math.max(0, Math.min(feed.plays.length - 1, i));
    anim.clear();
    playedIdx = i - 1;
    anim.enqueue(feed.plays.slice(i));
    anim.paused = false;
    const b = pane && pane.querySelector('#lv-play'); if (b) b.textContent = '❚❚';
    refreshPanels(i);
  }

  function diagRows() {
    const now = Date.now(), ago = (t) => (t ? Math.round((now - t) / 1000) + ' sn önce' : '—');
    const gaps = diag.batches.slice(1).map((b, i) => Math.round((b.at - diag.batches[i].at) / 1000));
    const newest = feed.plays.reduce((m, p) => (p.wall && p.wall > m ? p.wall : m), 0);
    return [
      ['Sürüm', APP_VERSION + (isLive ? ' · canlı' : ' · tekrar')],
      ['Cihaz', `${screen.width}×${screen.height} @${window.devicePixelRatio}x · ${/iPhone|iPad/.test(navigator.userAgent) ? 'iOS' : /Android/.test(navigator.userAgent) ? 'Android' : 'masaüstü'}${navigator.standalone ? ' · ana ekran' : ''}`],
      ['Kare hızı', anim ? `${anim.fps || '–'} fps · takılan kare ${anim.janks || 0}` : '–'],
      ['Toplam olay / oynatılan', `${feed.plays.length} / ${diag.played}`],
      ['Sırada bekleyen', anim ? String(anim.pending) : '–'],
      ['Gecikme tamponu', isLive ? Math.round(delay / 1000) + ' sn' : '–'],
      ['En yeni olayın yaşı', newest ? Math.round((now - newest) / 1000) + ' sn' : '–'],
      ['Yoklama', `${diag.polls} kez · son ${ago(diag.lastPollAt)}`],
      ['Son yeni veri', ago(diag.lastFreshAt)],
      ['Partiler (son 5)', diag.batches.slice(-5).map((b) => `${b.n} olay, ${b.oldestLag ?? '?'}–${b.newestLag ?? '?'} sn geride`).join(' | ') || '—'],
      ['Partiler arası süre', gaps.length ? gaps.slice(-6).join(', ') + ' sn' : '—'],
      ['En uzun bekleme (sahada)', Math.round(diag.maxIdle / 1000) + ' sn · 10 sn üstü ' + diag.idleOver10 + ' kez'],
      ['Ağ hatası', diag.errors ? `${diag.errors} (${diag.lastErr})` : 'yok'],
      ['Arka plana alındı', diag.hidden + ' kez'],
      ['Açık kalma süresi', Math.round((now - diag.start) / 1000) + ' sn'],
    ];
  }
  function renderDiag() {
    const box = pane && pane.querySelector('#lv-diag');
    if (!box) return;
    box.innerHTML = `<table class="tbl">${diagRows().map(([k, v]) => `<tr><td class="dim">${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
      <button class="btn ghost" id="lv-diagcopy" style="margin-top:10px;padding:11px">📋 Sonuçları kopyala</button>`;
  }
  function onClick(e) {
    if (!pane) return false;
    if (e.target.closest('#lv-diagbtn')) {
      diagOpen = !diagOpen;
      const box = pane.querySelector('#lv-diag'); box.hidden = !diagOpen;
      clearInterval(diagTimer);
      if (diagOpen) { renderDiag(); diagTimer = setInterval(renderDiag, 1000); }
      return true;
    }
    if (e.target.closest('#lv-diagcopy')) {
      const txt = `Kahin Tanı — ${H} - ${A} (${ctx.slug}/${ctx.id}) · ${new Date().toLocaleString('tr-TR')}\n` + diagRows().map(([k, v]) => `${k}: ${v}`).join('\n');
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast('Tanı sonuçları kopyalandı — Claude’a yapıştırabilirsin'), () => {
        const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('Kopyalandı'); } catch { toast('Kopyalanamadı'); } ta.remove();
      });
      return true;
    }
    const sp = e.target.closest('[data-spd]');
    if (sp) { speed = Number(sp.dataset.spd); anim && anim.setSpeed(speed); pane.querySelectorAll('[data-spd]').forEach((b) => b.classList.toggle('on', b === sp)); return true; }
    if (e.target.closest('#lv-play')) { if (anim) { anim.paused = !anim.paused; e.target.closest('#lv-play').textContent = anim.paused ? '▶' : '❚❚'; } return true; }
    const go = e.target.closest('[data-goto]');
    if (go) { seek(Math.max(0, Number(go.dataset.goto) - 10)); return true; }
    return false;
  }
  function onInput(e) {
    if (e.target.id !== 'lv-seek') return false;
    e.target._drag = true;
    clearTimeout(e.target._t);
    e.target._t = setTimeout(() => { e.target._drag = false; seek(Math.round((Number(e.target.value) / 100) * (feed.plays.length - 1))); }, 180);
    return true;
  }

  return { html, mount, unmount, destroy, onClick, onInput, isLive };
}

function lastMinute(plays) {
  const p = plays[plays.length - 1];
  return p ? Math.min(95, Math.floor(p.sec / 60)) : 0;
}

function momentumSVG(m, plays) {
  if (!m.length) return '<p class="p-txt">Veri bekleniyor…</p>';
  const W = 320, H = 120, mid = H / 2, n = Math.max(m.length, 31), bw = W / n;
  const mx = Math.max(4, ...m.map((b) => Math.max(b.h, b.a)));
  let bars = '';
  m.forEach((b, i) => {
    const hh = (b.h / mx) * (mid - 6), ah = (b.a / mx) * (mid - 6);
    if (hh) bars += `<rect x="${i * bw + 1}" y="${mid - hh}" width="${bw - 2}" height="${hh}" rx="2" fill="var(--home)" opacity=".85"/>`;
    if (ah) bars += `<rect x="${i * bw + 1}" y="${mid}" width="${bw - 2}" height="${ah}" rx="2" fill="var(--away)" opacity=".85"/>`;
  });
  const goals = plays.filter((p) => p.goal).map((p) => { const x = (Math.floor(p.sec / 60) / 3) * bw + bw / 2; return `<text x="${x}" y="${p.home ? 10 : H - 3}" font-size="10" text-anchor="middle">⚽</text>`; }).join('');
  const ht = 15 * bw;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:120px"><line x1="0" y1="${mid}" x2="${W}" y2="${mid}" stroke="var(--stroke2)"/>
    <line x1="${ht}" y1="4" x2="${ht}" y2="${H - 4}" stroke="rgba(255,255,255,.15)" stroke-dasharray="3 3"/>${bars}${goals}
    <text x="${ht + 3}" y="${H - 4}" fill="var(--muted)" font-size="8.5" font-weight="700">İY</text></svg>`;
}

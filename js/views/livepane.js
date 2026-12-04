// Kahin — "Canlı / Tekrar" sekmesi: animasyonlu saha, canlı olasılık, baskı grafiği, istatistik, olay akışı.
// İki veri modu:
//  • SAHA modu: ESPN pas pas olay akışı (koordinatlı). Top gerçek konumlardan hareket eder.
//  • İSTATİSTİK modu: koordinat yayınlanmayan liglerde (ör. Süper Lig) ESPN skor tablosundaki canlı istatistikler
//    10 sn'de bir okunur; şut / isabetli şut / korner / faul / gol / kart değişimleri sahada canlandırılır.
import { LiveFeed, liveStats, momentum, inPlay, TYPE_TR } from '../live.js';
import { PitchAnimator } from '../pitchanim.js';
import { esc, pct, settings, toast } from '../ui.js';
import { APP_VERSION, hasPitchData } from '../config.js';
import { findFotmobId, getFmDetail, fmBlock } from '../fmdetail.js';

const POLL_MS = 10000;
const SB = 'https://site.web.api.espn.com/apis/site/v2/sports/soccer';

export function createLive({ ctx, getRes, onScore }) {
  const s = ctx.sum;
  const isLive = s.status.state === 'in';
  const feed = new LiveFeed(ctx.slug, ctx.id, s.home.id);
  let anim = null, pane = null, timer = null, loaded = false, loadErr = null, playedIdx = -1, finished = !isLive;
  let speed = isLive ? 1 : 12, sinceUpdate = 0, statsMode = false, consecErr = 0;
  const H = s.home.short, A = s.away.short;

  // ---------- FotMob analizi (baskı grafiği, gerçek şut konumları, xG) ----------
  let fmId = null, fmData = null, fmTimer = null, fmActive = false, fmTried = false;
  const fmSeen = new Set();
  const shotKey = (x) => `${x.teamId}-${x.min}-${x.add || 0}-${Math.round(x.x)}-${Math.round(x.y)}`;
  async function fmPoll() {
    try {
      if (!fmId && !fmTried) { fmTried = true; fmId = await findFotmobId({ home: s.home.name, away: s.away.name, kickoff: s.date }); }
      if (fmId) {
        const d = await getFmDetail(fmId);
        if (d) {
          const homeId = d.teams && d.teams[0] && d.teams[0].id;
          const first = !fmData;
          fmData = d;
          // istatistik modunda: yeni şutlar sahada GERÇEK konumlarından canlandırılır
          if (statsMode && isLive && anim) {
            fmActive = true;
            for (const sh of d.shots || []) {
              const k = shotKey(sh);
              if (fmSeen.has(k)) continue;
              fmSeen.add(k);
              if (first) continue;
              const home = sh.teamId === homeId;
              const x = ((home ? sh.x : 105 - sh.x) / 105) * 100, y = ((home ? sh.y : 68 - sh.y) / 68) * 100;
              const gx = home ? 100 : 0, gy = sh.gy != null ? ((home ? sh.gy : 68 - sh.gy) / 68) * 100 : 50;
              const type = sh.type === 'Goal' ? 'Shot On Target' : sh.onTarget ? 'Shot On Target' : sh.blocked ? 'Shot Blocked' : 'Shot Off Target';
              anim.enqueue([{ id: 'fm' + k, type, home, minute: `${sh.min}'`, sec: 0, player: sh.player || '', x, y, x2: sh.blocked ? x + (home ? 4 : -4) : gx, y2: sh.blocked ? y : gy, shot: true }]);
            }
          } else (d.shots || []).forEach((sh) => fmSeen.add(shotKey(sh)));
          renderFm();
        }
      }
    } catch { /* FotMob verisi yoksa sessizce devam */ }
    clearTimeout(fmTimer);
    if (isLive && !finished) fmTimer = setTimeout(fmPoll, 45000);
  }
  function renderFm() {
    const box = pane && pane.querySelector('#lv-fm');
    if (!box || !fmData) return;
    box.innerHTML = fmBlock(fmData, H, A);
    // FotMob baskı grafiği varsa kendi tahmini grafiğimizi gizle (çift göstermeyelim)
    const mom = pane.querySelector('#lv-mom');
    if (mom && (fmData.momentum || []).length > 2) mom.closest('.card').style.display = 'none';
  }

  // ---------- SAHA modu: gerçek saatine göre sabit tamponla oynatma ----------
  // ESPN olayları ~dakikada bir parti halinde yayınlar; her olayı gerçek saatinde, gecikmeli oynatırız (TV yayını gibi).
  let delay = 45000, pumpTimer = null;
  const dispatched = new Set();
  const newestWall = (arr) => arr.reduce((m, p) => (p.wall && p.wall > m ? p.wall : m), 0);
  function adaptDelay(arr, initial) {
    if (initial) {
      // ilk tampon: verinin gecikmesi + ~70 sn (iPhone ölçümü: partiler ~62 sn arayla; geç parti gelirse tampon büyür)
      const w = newestWall(arr);
      if (w) delay = Math.min(180000, Math.max(45000, Date.now() - w + 70000));
      return;
    }
    const walls = arr.map((p) => p.wall).filter(Boolean);
    if (!walls.length) return;
    const need = Date.now() - Math.min(...walls) + 8000;
    if (need > delay) delay = Math.min(180000, need);
  }
  function pump() {
    if (!anim || statsMode) return;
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

  // ---------- İSTATİSTİK modu ----------
  let snap = null, sbTimer = null;
  const hist = []; // {min, h:{...}, a:{...}}
  const sbEvents = []; // skor tablosundan türetilen olaylar (panel için)
  const numOf = (stats, name) => { const x = (stats || []).find((t) => t.name === name); const v = x ? parseFloat(x.displayValue) : NaN; return Number.isFinite(v) ? v : 0; };
  const minOf = (clk) => { const m = String(clk || '').match(/(\d+)'?(?:\+(\d+))?/); return m ? Math.min(120, Number(m[1]) + Number(m[2] || 0)) : 0; };
  async function fetchSnap() {
    const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
    const tries = ['', `?dates=${ymd(new Date(s.date))}`, `?dates=${ymd(new Date(Date.parse(s.date) - 864e5))}`];
    for (const q of tries) {
      const r = await fetch(`${SB}/${ctx.slug}/scoreboard${q}`, { cache: 'no-cache' });
      if (!r.ok) continue;
      const j = await r.json();
      const ev = (j.events || []).find((e) => String(e.id) === String(ctx.id));
      if (!ev) continue;
      const c = ev.competitions[0];
      const side = (hA) => c.competitors.find((x) => x.homeAway === hA) || {};
      const hc = side('home'), ac = side('away');
      const team = (t) => ({ shots: numOf(t.statistics, 'totalShots'), onT: numOf(t.statistics, 'shotsOnTarget'), corners: numOf(t.statistics, 'wonCorners'), fouls: numOf(t.statistics, 'foulsCommitted'), poss: numOf(t.statistics, 'possessionPct') / 100 });
      const st = ev.status || c.status || {};
      return {
        t: Date.now(), state: (st.type && st.type.state) || 'in', clock: st.displayClock || '', min: minOf(st.displayClock),
        score: { h: Number(hc.score) || 0, a: Number(ac.score) || 0 },
        h: team(hc), a: team(ac),
        details: (c.details || []).map((d, i) => ({
          key: `${d.clock && d.clock.value}-${d.type && d.type.id}-${i}`, type: (d.type && d.type.text) || '', minute: (d.clock && d.clock.displayValue) || '',
          home: String(d.team && d.team.id) === String(s.home.id), goal: !!d.scoringPlay, red: !!d.redCard, yellow: !!d.yellowCard, penalty: !!d.penaltyKick, own: !!d.ownGoal,
          player: ((d.athletesInvolved || [])[0] || {}).displayName || '',
        })),
      };
    }
    throw new Error('Maç skor tablosunda bulunamadı');
  }
  // ekran koordinatı: ev sahibi sağa hücum eder
  const P = (home, x, y) => (home ? { x, y } : { x: 100 - x, y: 100 - y });
  function synth(type, home, minute, from, to, extra = {}) {
    const a = P(home, from[0], from[1]), b = to ? P(home, to[0], to[1]) : null;
    return { id: 'sb' + Math.random().toString(36).slice(2), type, home, minute, sec: 0, player: '', x: a.x, y: a.y, x2: b ? b.x : undefined, y2: b ? b.y : undefined, shot: /shot|goal/i.test(type), approx: true, ...extra };
  }
  const seenDetail = new Set();
  const goalsShown = { h: 0, a: 0 }; // her gol yalnızca bir kez kutlanır (skor ya da ayrıntı hangisi önce gelirse)
  function diffSnap(prev, cur) {
    const out = [], m = cur.clock || cur.min + "'";
    for (const [k, home] of [['h', true], ['a', false]]) {
      const d = (f) => Math.max(0, cur[k][f] - prev[k][f]);
      const on = d('onT'), off = Math.max(0, d('shots') - on);
      // FotMob verisi geliyorsa şutlar gerçek konumlarıyla oradan canlandırılır; yoksa temsili konum
      if (!fmActive) {
        for (let i = 0; i < off; i++) out.push(synth('Shot Off Target', home, m, [80, 50], [100, 38]));
        for (let i = 0; i < on; i++) out.push(synth('Shot On Target', home, m, [86, 50], [99, 50]));
      }
      for (let i = 0; i < d('corners'); i++) out.push(synth('Corner Awarded', home, m, [99, 2]));
      for (let i = 0; i < d('fouls'); i++) out.push(synth('Foul', home, m, [40, 50])); // faul yapan takım, kendi yarı sahasında (temsili)
    }
    for (const dt of cur.details) {
      if (seenDetail.has(dt.key)) continue;
      seenDetail.add(dt.key);
      if (!prev.detailsInit) continue;
      if (dt.goal) { const k = dt.home ? 'h' : 'a'; if (goalsShown[k] < cur.score[k]) { goalsShown[k]++; out.push(synth('Goal', dt.home, dt.minute, [90, 50], [100, 50], { goal: true, ownGoal: dt.own, player: dt.player, hs: cur.score.h, as: cur.score.a })); } }
      else if (dt.red || dt.yellow) out.push({ id: 'sb' + dt.key, type: dt.red ? 'Red Card' : 'Yellow Card', home: dt.home, minute: dt.minute, sec: 0, player: dt.player, red: dt.red, yellow: dt.yellow && !dt.red });
    }
    // ayrıntı henüz gelmediyse gol skor değişiminden yakalanır
    for (const [k, home] of [['h', true], ['a', false]]) {
      while (goalsShown[k] < cur.score[k]) { goalsShown[k]++; out.push(synth('Goal', home, m, [90, 50], [100, 50], { goal: true, hs: cur.score.h, as: cur.score.a })); }
    }
    return out;
  }
  async function sbPoll(first) {
    try {
      const cur = await fetchSnap();
      consecErr = 0; setNet(true);
      diag.polls++; diag.lastPollAt = Date.now();
      if (snap) {
        const evs = diffSnap(snap, cur);
        if (evs.length) { diag.lastFreshAt = Date.now(); diag.batches.push({ at: Date.now(), n: evs.length, oldestLag: 0, newestLag: 0 }); if (diag.batches.length > 30) diag.batches.shift(); }
        // aynı yoklamadaki olayları 10 sn'ye yay (hepsi aynı anda patlamasın)
        evs.forEach((e, i) => setTimeout(() => { if (anim) anim.enqueue([e]); sbEvents.push(e); }, (i * POLL_MS * 0.8) / Math.max(1, evs.length)));
      } else { cur.details.forEach((d) => seenDetail.add(d.key)); goalsShown.h = cur.score.h; goalsShown.a = cur.score.a; }
      cur.detailsInit = true;
      snap = cur;
      hist.push({ min: cur.min, h: { ...cur.h }, a: { ...cur.a } });
      if (hist.length > 1) { const p0 = hist[hist.length - 2]; if (['shots', 'onT', 'corners', 'fouls'].some((k) => cur.h[k] !== p0.h[k] || cur.a[k] !== p0.a[k])) diag.statChanges++; }
      // son 5 dakikadaki şutlar (sahadaki gösterge için)
      const base = hist.find((x) => x.min >= cur.min - 5) || hist[0];
      const last5 = { h: cur.h.shots - base.h.shots, a: cur.a.shots - base.a.shots, span: Math.max(1, cur.min - base.min) };
      // Atak yönü (gerçek veriden): son ~3 dakikadaki topa sahip olma payı, ESPN'in canlı toplam yüzdesinin değişiminden
      // hesaplanır; son 2 dakikada şut/korner yapan takım "tehlikeli atak" sayılır.
      const b3 = hist.find((x) => x.min >= cur.min - 3 && x.min < cur.min) || null;
      let recent = cur.h.poss;
      if (b3 && cur.min - b3.min >= 1 && cur.h.poss > 0 && b3.h.poss > 0) recent = Math.max(0, Math.min(1, (cur.h.poss * cur.min - b3.h.poss * b3.min) / (cur.min - b3.min)));
      const b2 = hist.find((x) => x.min >= cur.min - 2) || hist[0];
      const tehlike = (k) => (cur[k].shots - b2[k].shots) + (cur[k].corners - b2[k].corners);
      const th = tehlike('h'), ta = tehlike('a');
      if (anim) {
        anim.statsInfo = { poss: cur.h.poss, recent, last5 };
        let home = recent >= 0.5, level = Math.abs(recent - 0.5) > 0.12 ? 1 : 0;
        if (th !== ta) { home = th > ta; level = 2; }
        anim.attack = { home, level, t: performance.now() };
      }
      onScore && onScore(cur.score, cur.min);
      if (pane) refreshStatsMode();
      if (cur.state === 'post') finished = true;
    } catch (e) { netError(e); }
    if (!finished || first) { clearTimeout(sbTimer); sbTimer = setTimeout(() => sbPoll(false), backoff()); }
  }

  // ---------- ortak: ağ dayanıklılığı ----------
  const backoff = () => POLL_MS * Math.min(4, 1 + consecErr); // hata olursa 10 → 20 → 30 → 40 sn
  function netError(e) {
    consecErr++; diag.errors++; diag.lastErr = String((e && e.message) || e).slice(0, 80);
    if (consecErr >= 2) setNet(false);
  }
  function setNet(ok) {
    const el = pane && pane.querySelector('#lv-net');
    if (el) el.hidden = ok;
  }

  const loadP = feed.loadAll().then(() => {
    loaded = true;
    const xy = feed.plays.filter((p) => p.x != null).length;
    statsMode = !hasPitchData(ctx.slug) && xy < 30;
    if (isLive) { if (statsMode) sbPoll(true); else { adaptDelay(feed.plays, true); schedule(); } }
  }).catch((e) => {
    // olay akışına ulaşılamadı: istatistik moduna düş (canlı yine çalışır)
    loadErr = e; statsMode = true;
    if (isLive) sbPoll(true);
  });

  // ---------- Tanı ölçümleri ----------
  const diag = { statChanges: 0, start: Date.now(), polls: 0, errors: 0, lastErr: '', lastPollAt: 0, lastFreshAt: 0, batches: [], lastPlayAt: 0, maxIdle: 0, idleOver10: 0, played: 0, hidden: 0 };
  let diagOpen = false, diagTimer = null;
  const onVis = () => {
    if (document.hidden) { diag.hidden++; return; }
    // uygulamaya geri dönüldü: beklemeden hemen yenile
    if (!isLive || finished) return;
    if (statsMode) { clearTimeout(sbTimer); sbPoll(false); } else { clearTimeout(timer); schedule(0); }
  };
  document.addEventListener('visibilitychange', onVis);

  function schedule(wait = POLL_MS) {
    clearTimeout(timer);
    if (finished || statsMode) return;
    timer = setTimeout(async () => {
      try {
        const prevNewest = newestWall(feed.plays);
        const fresh = await feed.poll();
        consecErr = 0; setNet(true);
        diag.polls++; diag.lastPollAt = Date.now();
        if (fresh.length) {
          const ws = fresh.map((p) => p.wall).filter(Boolean);
          diag.lastFreshAt = Date.now();
          diag.batches.push({ at: Date.now(), n: fresh.length, oldestLag: ws.length ? Math.round((Date.now() - Math.min(...ws)) / 1000) : null, newestLag: ws.length ? Math.round((Date.now() - Math.max(...ws)) / 1000) : null });
          if (diag.batches.length > 30) diag.batches.shift();
          // devre arası gibi 5 dk'dan uzun aradan sonra tamponu sıfırdan kur (ikinci yarı gereksiz geriden izlenmesin)
          const firstNew = Math.min(...fresh.map((p) => p.wall || Infinity));
          if (prevNewest && Number.isFinite(firstNew) && firstNew - prevNewest > 5 * 60e3) adaptDelay(fresh, true);
          else adaptDelay(fresh, false);
          if (fresh.some((p) => /end regular|full time/i.test(p.type))) finished = true;
          if (!anim) { const st = liveStats(feed.plays); onScore && onScore(st.score, lastMinute(feed.plays)); }
        }
      } catch (e) { netError(e); }
      schedule(backoff());
    }, wait);
  }

  function html() {
    return `<div class="card livecard">
      <div class="lv-head">
        <div class="lv-st">${isLive ? '<span class="livedot"></span><b>CANLI</b>' : '<b>MAÇ TEKRARI</b>'}<span id="lv-min"></span>${isLive ? '<small class="lv-delay" id="lv-delay"></small>' : ''}</div>
        <div class="lv-sc"><span>${esc(H)}</span><b id="lv-score">–</b><span>${esc(A)}</span></div>
      </div>
      <div class="lv-mode" id="lv-mode" hidden></div>
      <div class="pitchwrap"><canvas id="lv-cv"></canvas><div class="lv-load" id="lv-load">Olay verisi yükleniyor…</div><div class="lv-net" id="lv-net" hidden>Bağlantı bekleniyor… otomatik devam edecek</div></div>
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
    <div id="lv-fm"></div>
    <div class="card"><h3>Baskı Grafiği <span class="hint" id="lv-momhint">3 dk dilimler</span></h3><div id="lv-mom"></div></div>
    <div class="card"><h3>İstatistikler <span class="hint" id="lv-sthint">olay verisinden</span></h3><div id="lv-stats"></div></div>
    <div class="card"><h3>Maçın Olayları</h3><div id="lv-events"></div></div>
    <div class="foot" style="margin-top:8px" id="lv-foot"></div>`;
  }

  async function mount(p) {
    pane = p;
    if (fmData) renderFm(); else fmPoll();
    const cv = pane.querySelector('#lv-cv');
    anim = new PitchAnimator(cv, { homeName: H, awayName: A, onPlay: (pl) => onPlay(pl) });
    anim.mode = isLive ? 'live' : 'replay';
    anim.setSpeed(speed);
    await loadP;
    if (!pane || !anim) return;
    const ld = pane.querySelector('#lv-load');
    const foot = pane.querySelector('#lv-foot');
    if (statsMode) {
      const modeEl = pane.querySelector('#lv-mode');
      modeEl.hidden = false;
      modeEl.innerHTML = `📊 <b>Canlı istatistik modu.</b> ESPN bu ligde pas pas konum verisi yayınlamıyor. Şut, korner, faul, gol ve kartlar gerçek canlı istatistik değişimlerinden <b>büyük yazıyla</b> gösterilir. <b>Atak yönü okları</b> son ~3 dakikadaki topa sahip olma payından (ESPN'in canlı yüzdesinin değişimi) hesaplanır; son 2 dakikada şut ya da korner yapan takım “tehlikeli atak” olarak gösterilir. Topun sahadaki yeri temsilidir.`;
      pane.querySelector('#lv-sthint').textContent = isLive ? 'canlı skor tablosundan' : 'maç sonu';
      pane.querySelector('#lv-momhint').textContent = 'şut ve korner artışları';
      foot.textContent = 'Veri: ESPN canlı skor tablosu (10 sn\'de bir). İstatistik modunda gecikme yalnızca kaynağın kendi gecikmesidir.';
      ld.remove();
      if (isLive) {
        anim.statsInfo = { poss: snap ? snap.h.poss : 0.5 };
        const tick = pane.querySelector('#lv-tick');
        tick.innerHTML = '<span class="m"></span><span class="t">Canlı istatistikler izleniyor — şut, korner ve goller geldikçe sahada görünecek</span>';
        pane.querySelector('#lv-delay').textContent = 'anlık';
        refreshStatsMode();
      } else {
        // bitmiş maç: varsa gol/kart/değişiklik olaylarını oynat, istatistikler maç sonu
        if (feed.plays.length) { renderGoals(); seek(0); } else pane.querySelector('#lv-tick').innerHTML = '<span class="m"></span><span class="t">Bu maç için olay akışı yok; maç sonu istatistikleri aşağıda.</span>';
        refreshStatsMode();
      }
      return;
    }
    foot.textContent = 'Top, maçtaki gerçek pas, şut ve müdahalelerin saha koordinatlarıyla hareket eder. Veri: ESPN olay akışı (Stats Perform). Canlı yayın, olayların kesintisiz akması için yaklaşık 1,5–2 dk geriden ve gerçek temposunda oynatılır; sahadaki duraksamalar maçın kendi duraksamalarıdır.';
    if (!feed.plays.length) { ld.textContent = 'Bu maç için olay verisi henüz yok. Maç başlayınca otomatik gelecek.'; if (isLive) { clearInterval(pumpTimer); pumpTimer = setInterval(() => { if (feed.plays.length && ld.isConnected) ld.remove(); pump(); }, 200); } return; }
    ld.remove();
    if (isLive) {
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
  function destroy() { unmount(); clearTimeout(timer); clearTimeout(sbTimer); clearTimeout(fmTimer); finished = true; document.removeEventListener('visibilitychange', onVis); }

  function onPlay(p) {
    const idx = feed.plays.indexOf(p);
    if (idx >= 0) playedIdx = idx;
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
    if (statsMode) return; // istatistik modunda skor/paneller skor tablosundan güncellenir
    const sc = pane.querySelector('#lv-score'); if (sc && p.hs != null) sc.textContent = `${p.hs} - ${p.as}`;
    if (isLive && p.hs != null && onScore) onScore({ h: p.hs, a: p.as }, Math.min(95, Math.floor(p.sec / 60)));
    const seekEl = pane.querySelector('#lv-seek');
    if (seekEl && !seekEl._drag) seekEl.value = Math.round((playedIdx / Math.max(1, feed.plays.length - 1)) * 100);
    if (++sinceUpdate >= 8 || p.goal || p.red) { sinceUpdate = 0; refreshPanels(playedIdx); }
  }

  function upto(i) { return feed.plays.slice(0, Math.max(0, i) + 1); }

  function probHTML(minute, score, redH, redA, done) {
    const res = getRes();
    if (!res) return '';
    const ip = inPlay({ lh: res.pred.lh, la: res.pred.la, minute, score, redH, redA, n: settings.sims });
    return `<div class="tri"><div class="h" style="flex-grow:${ip.home}">${Math.round(ip.home * 100)}</div><div class="d" style="flex-grow:${ip.draw}">${Math.round(ip.draw * 100)}</div><div class="a" style="flex-grow:${ip.away}">${Math.round(ip.away * 100)}</div></div>
      <div class="tri-l"><span>${esc(H)}</span><span>Beraberlik</span><span>${esc(A)}</span></div>
      ${done ? '' : `<div class="grid3" style="margin-top:12px">
        <div class="tile"><div class="k">Sıradaki gol ${esc(H)}</div><div class="v">${pct(ip.nextH)}</div></div>
        <div class="tile"><div class="k">Başka gol yok</div><div class="v">${pct(ip.none)}</div></div>
        <div class="tile"><div class="k">Sıradaki gol ${esc(A)}</div><div class="v">${pct(ip.nextA)}</div></div></div>
        <div class="p-txt" style="font-size:12.5px;margin-top:10px">${minute}. dakika, skor ${score.h}-${score.a}. Kalan süre için beklenen gol: ${ip.remH.toFixed(2).replace('.', ',')} – ${ip.remA.toFixed(2).replace('.', ',')}. En olası son skorlar: ${ip.top.map((t) => `<b>${t.score}</b> ${pct(t.p)}`).join(' · ')}${redH || redA ? '. Kırmızı kart etkisi modele dahil edildi (tahmini).' : '.'}</div>`}`;
  }
  const statRow = (label, a, b, f = (x) => x) => {
    const tot = a + b || 1;
    return `<div class="lstat"><b>${f(a)}</b><div class="lsb"><i class="h" style="width:${(a / tot) * 100}%"></i><i class="a" style="width:${(b / tot) * 100}%"></i></div><b>${f(b)}</b><span>${label}</span></div>`;
  };
  function eventsHTML(list) {
    const key = list.filter((p) => p.goal || p.red || p.yellow || /substitution|penalty - (missed|saved)/i.test(p.type) || /halftime|start 2nd/i.test(p.type)).reverse();
    return key.length ? key.map((p) => {
      const ic = p.goal ? '⚽' : p.red ? '🟥' : p.yellow ? '🟨' : /substitution/i.test(p.type) ? '🔁' : /penalty/i.test(p.type) ? '❌' : '⏱️';
      const side = p.home == null ? 'c' : p.home ? 'h' : 'a';
      return `<div class="lev ${side}"><span class="mn">${esc(p.minute)}</span><span class="ic">${ic}</span><span class="tx"><b>${esc(p.goal ? (p.ownGoal ? 'KENDİ KALESİNE GOL' : 'GOL') + (p.hs != null ? ` (${p.hs}-${p.as})` : '') : TYPE_TR[p.type] || p.type)}</b> ${esc(p.player || '')}${p.home != null ? ` <small>${esc(p.home ? H : A)}</small>` : ''}</span></div>`;
    }).join('') : '<p class="p-txt">Henüz önemli olay yok.</p>';
  }

  function refreshPanels(i) {
    if (!pane) return;
    if (statsMode) { refreshStatsMode(); return; }
    const plays = upto(i);
    const st = liveStats(plays);
    const sc = pane.querySelector('#lv-score'); if (sc) sc.textContent = `${st.score.h} - ${st.score.a}`;
    const probEl = pane.querySelector('#lv-prob');
    if (probEl) probEl.innerHTML = probHTML(lastMinute(plays), st.score, st.h.red, st.a.red, !isLive && i >= feed.plays.length - 1);
    const momEl = pane.querySelector('#lv-mom');
    if (momEl) momEl.innerHTML = momentumSVG(momentum(plays), plays);
    const stEl = pane.querySelector('#lv-stats');
    if (stEl) {
      stEl.innerHTML = statRow('Topla oynama (pas payı)', st.h.poss, st.a.poss, (x) => pct(x)) + statRow('Şut', st.h.shots, st.a.shots) + statRow('İsabetli şut', st.h.onTarget, st.a.onTarget) +
        statRow('Korner', st.h.corners, st.a.corners) + statRow('Rakip yarıda pas', st.h.finalThird, st.a.finalThird) + statRow('Pas', st.h.passes, st.a.passes) +
        statRow('Faul', st.h.fouls, st.a.fouls) + statRow('Ofsayt', st.h.offsides, st.a.offsides) + statRow('Sarı kart', st.h.yellow, st.a.yellow) + statRow('Kırmızı kart', st.h.red, st.a.red);
    }
    const evEl = pane.querySelector('#lv-events');
    if (evEl) evEl.innerHTML = eventsHTML(plays);
  }

  // İstatistik modu panelleri: canlıda skor tablosu anlık görüntüsü, bitmiş maçta ESPN maç sonu istatistikleri
  function refreshStatsMode() {
    if (!pane) return;
    let score, minute, h, a;
    const cards = feed.plays.concat(sbEvents);
    const redH = cards.filter((p) => p.red && p.home).length, redA = cards.filter((p) => p.red && p.home === false).length;
    const yH = cards.filter((p) => p.yellow && p.home).length, yA = cards.filter((p) => p.yellow && p.home === false).length;
    if (snap) { score = snap.score; minute = snap.min; h = snap.h; a = snap.a; }
    else {
      const bx = s.stats || {};
      const g = (tid, k) => { const v = bx[tid] && bx[tid][k] ? parseFloat(bx[tid][k].value) : 0; return Number.isFinite(v) ? v : 0; };
      const mk = (tid) => ({ shots: g(tid, 'totalShots'), onT: g(tid, 'shotsOnTarget'), corners: g(tid, 'wonCorners'), fouls: g(tid, 'foulsCommitted'), poss: g(tid, 'possessionPct') / 100 });
      h = mk(s.home.id); a = mk(s.away.id); score = { h: s.home.score || 0, a: s.away.score || 0 }; minute = isLive ? 0 : 95;
    }
    const sc = pane.querySelector('#lv-score'); if (sc) sc.textContent = `${score.h} - ${score.a}`;
    const mn = pane.querySelector('#lv-min'); if (mn && snap) mn.textContent = ' · ' + (snap.clock || snap.min + "'");
    const probEl = pane.querySelector('#lv-prob');
    if (probEl) probEl.innerHTML = probHTML(minute, score, redH, redA, !isLive);
    const stEl = pane.querySelector('#lv-stats');
    if (stEl) stEl.innerHTML = (h.poss || a.poss ? statRow('Topla oynama', h.poss, a.poss, (x) => pct(x)) : '') + statRow('Şut', h.shots, a.shots) + statRow('İsabetli şut', h.onT, a.onT) +
      statRow('Korner', h.corners, a.corners) + statRow('Faul', h.fouls, a.fouls) + statRow('Sarı kart', yH, yA) + statRow('Kırmızı kart', redH, redA);
    const momEl = pane.querySelector('#lv-mom');
    if (momEl) momEl.innerHTML = hist.length > 1 ? momentumFromHist(hist) : `<p class="p-txt">${isLive ? 'Baskı grafiği, canlı istatistikler değiştikçe oluşacak.' : 'Bu ligde dakika dakika veri yayınlanmadığı için maç sonu baskı grafiği yok.'}</p>`;
    const evEl = pane.querySelector('#lv-events');
    if (evEl) {
      const fromFeed = feed.plays.filter((p) => p.goal || p.red || p.yellow || /substitution/i.test(p.type));
      evEl.innerHTML = eventsHTML(fromFeed.length ? feed.plays : sbEvents);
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
      ['Sürüm', APP_VERSION + (isLive ? ' · canlı' : ' · tekrar') + (statsMode ? ' · istatistik modu' : ' · saha modu')],
      ['Cihaz', `${screen.width}×${screen.height} @${window.devicePixelRatio}x · ${/iPhone|iPad/.test(navigator.userAgent) ? 'iOS' : /Android/.test(navigator.userAgent) ? 'Android' : 'masaüstü'}${navigator.standalone ? ' · ana ekran' : ''}`],
      ['Kare hızı', anim ? `${anim.fps || '–'} fps · takılan kare ${anim.janks || 0}` : '–'],
      ['Toplam olay / oynatılan', `${feed.plays.length} / ${diag.played}`],
      ['Sırada bekleyen', anim ? String(anim.pending) : '–'],
      ['Gecikme tamponu', isLive && !statsMode ? Math.round(delay / 1000) + ' sn' : '–'],
      ['En yeni olayın yaşı', newest ? Math.round((now - newest) / 1000) + ' sn' : '–'],
      ['Yoklama', `${diag.polls} kez · son ${ago(diag.lastPollAt)}`],
      ['Son yeni veri', ago(diag.lastFreshAt)],
      ['Partiler (son 5)', diag.batches.slice(-5).map((b) => `${b.n} olay, ${b.oldestLag ?? '?'}–${b.newestLag ?? '?'} sn geride`).join(' | ') || '—'],
      ['Partiler arası süre', gaps.length ? gaps.slice(-6).join(', ') + ' sn' : '—'],
      ['En uzun bekleme (sahada)', Math.round(diag.maxIdle / 1000) + ' sn · 10 sn üstü ' + diag.idleOver10 + ' kez'],
      ['Ağ hatası', diag.errors ? `${diag.errors} (${diag.lastErr})` : 'yok'],
      ['Arka plana alındı', diag.hidden + ' kez'],
      ['Açık kalma süresi', Math.round((now - diag.start) / 1000) + ' sn'],
      ...(statsMode && snap ? [
        ['Skor tablosu (anlık)', `${snap.clock} · ${snap.score.h}-${snap.score.a} · top %${Math.round(snap.h.poss * 100)}-%${Math.round(snap.a.poss * 100)}`],
        ['Şut / isabet / korner / faul', `${snap.h.shots}-${snap.a.shots} / ${snap.h.onT}-${snap.a.onT} / ${snap.h.corners}-${snap.a.corners} / ${snap.h.fouls}-${snap.a.fouls}`],
        ['İstatistik değişimi', `${diag.statChanges} kez (${sbEvents.length} saha olayı)`],
      ] : []),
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

// İstatistik modu baskı grafiği: yoklamalar arası şut (×3), isabetli şut (+2) ve korner artışları, 3 dk dilimler
function momentumFromHist(hist) {
  const buckets = new Map();
  for (let i = 1; i < hist.length; i++) {
    const p = hist[i - 1], c = hist[i];
    const b = Math.floor(c.min / 3);
    const w = (k) => Math.max(0, c[k].shots - p[k].shots) * 3 + Math.max(0, c[k].onT - p[k].onT) * 2 + Math.max(0, c[k].corners - p[k].corners);
    if (!buckets.has(b)) buckets.set(b, { h: 0, a: 0 });
    buckets.get(b).h += w('h'); buckets.get(b).a += w('a');
  }
  const maxB = Math.max(0, ...buckets.keys());
  const m = Array.from({ length: maxB + 1 }, (_, i) => ({ min: i * 3, ...(buckets.get(i) || { h: 0, a: 0 }) }));
  return momentumSVG(m, []);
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

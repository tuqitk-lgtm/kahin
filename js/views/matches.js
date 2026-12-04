// Kahin — Maçlar ekranı: tarih şeridi, lig filtreleri, maç kartları, model mini olasılıkları.
import { LEAGUES, EXTRA_LEAGUES, leagueBySlug, hasPitchData } from '../config.js';
import { getMatchesForDay, pool } from '../api.js';
import { fetchMackolik, fetchFotmob, mergeDay, rememberWorld, isFotmobClosed } from '../world.js';
import { esc, fmtTime, todayIst, addDays, settings, icon, logoImg, monoHTML, formPills, skeletonCards, emptyState, pct, dec } from '../ui.js';
import { peekRatings, getRatings } from '../engine.js';
import { baseLambdas, scoreMatrix, outcome1x2 } from '../model.js';
import { getKarne } from '../karneveri.js';
import { KOD_AD, tuttu } from '../kayit.js';

let root, state = { date: null, league: 'fav', data: null, loading: false, token: 0 };
let liveTimer = null;
const bosEk = new Map(); // maçı olmayan ek ligler (gereksiz istek atılmasın)
const DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

export function mount(el) {
  root = el;
  state.date = todayIst();
  root.innerHTML = `
    <div class="largetitle">
      <div class="brand"><img src="icons/icon-180.png" alt=""><div><div class="sub" id="m-sub"></div><div class="wm">Kahin</div></div></div>
      <div style="display:flex;gap:6px"><button class="iconbtn" id="m-search" aria-label="Ara">${icon.search}</button><button class="iconbtn" id="m-refresh" aria-label="Yenile">${icon.refresh}</button></div>
    </div>
    <div class="datestrip" id="m-dates"></div>
    <div id="m-one"></div>
    <div class="chips" id="m-chips"></div>
    <div id="m-list"></div>
    <div class="foot">Veriler: ESPN açık futbol veri servisi · Saatler İstanbul saatidir<br>Olasılıklar tahmindir, kesinlik değildir. 18 yaş altına uygun değildir.</div>`;
  root.querySelector('#m-refresh').addEventListener('click', () => load(true));
  root.querySelector('#m-search').addEventListener('click', () => { location.hash = '#/ara'; });
  root.addEventListener('click', onClick);
  renderDates();
  renderChips();
  load();
}

export function onShow() {
  renderChips();
  updateMini();
}

function onClick(e) {
  const d = e.target.closest('[data-date]');
  if (d) { state.date = d.dataset.date; renderDates(); load(); return; }
  const c = e.target.closest('[data-league]');
  if (c) { state.league = c.dataset.league; if (state.league === 'live' && state.date !== todayIst()) { state.date = todayIst(); renderDates(); } renderChips(); load(); return; }
  const w = e.target.closest('[data-wkey]');
  if (w) { location.hash = `#/w/${encodeURIComponent(w.dataset.wkey)}`; return; }
  const oc = e.target.closest('[data-one]');
  if (oc) { location.hash = `#/m/${encodeURIComponent(oc.dataset.oslug)}/${oc.dataset.one}`; return; }
  const m = e.target.closest('[data-match]');
  if (m) { location.hash = `#/m/${encodeURIComponent(m.dataset.slug)}/${m.dataset.match}`; }
}

function renderDates() {
  const t = todayIst();
  const box = root.querySelector('#m-dates');
  const items = [];
  for (let i = -3; i <= 10; i++) {
    const d = addDays(t, i);
    const dt = new Date(d + 'T12:00:00Z');
    items.push(`<button class="dchip ${d === state.date ? 'on' : ''} ${d === t ? 'today' : ''}" data-date="${d}"><div class="w">${i === 0 ? 'Bugün' : DAYS[dt.getUTCDay()]}</div><div class="d">${dt.getUTCDate()}</div></button>`);
  }
  box.innerHTML = items.join('');
  const on = box.querySelector('.on');
  if (on) requestAnimationFrame(() => box.scrollTo({ left: on.offsetLeft - box.clientWidth / 2 + on.clientWidth / 2, behavior: 'smooth' }));
  const label = new Intl.DateTimeFormat('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(state.date + 'T12:00:00Z'));
  root.querySelector('#m-sub').textContent = label;
}

function renderChips() {
  const favs = settings.favorites;
  const list = [{ slug: 'live', name: '● Canlı' }, { slug: 'fav', name: '★ Favoriler' }, { slug: 'all', name: '🌍 Tüm Dünya' }, ...LEAGUES.filter((l) => favs.includes(l.slug))];
  root.querySelector('#m-chips').innerHTML = list.map((l) => `<button class="chip ${state.league === l.slug ? 'on' : ''}" data-league="${l.slug}">${l.flag ? l.flag + ' ' : ''}${esc(l.name)}</button>`).join('');
}

function leaguesToLoad() {
  // dünya/canlı modunda ESPN'in ek ligleri de çekilir (o gün maçı olmayan ek lig 15 dk boyunca tekrar sorulmaz)
  if (state.league === 'all' || state.league === 'live') return [...LEAGUES.map((l) => l.slug), ...EXTRA_LEAGUES.map((l) => l.slug).filter((s) => !((bosEk.get(s + state.date) || 0) > Date.now()))];
  if (state.league === 'fav') return LEAGUES.filter((l) => settings.favorites.includes(l.slug)).map((l) => l.slug);
  return [state.league];
}

async function load(force = false, silent = false) {
  const token = ++state.token;
  const list = root.querySelector('#m-list');
  const btn = root.querySelector('#m-refresh');
  btn.classList.add('spin');
  if (!silent) list.innerHTML = skeletonCards(4);
  renderOne(force);
  const slugs = leaguesToLoad();
  const world = state.league === 'all' || state.league === 'live';
  // dünya modu: ESPN ligleri + Maçkolik + FotMob paralel çekilir; biri çökerse diğerleri yine gösterilir
  const worldP = world ? Promise.all([fetchMackolik(state.date, { force }).catch(() => null), fetchFotmob(state.date, { force }).catch(() => null)]) : null;
  const res = await pool(slugs, 8, async (slug) => {
    const matches = await getMatchesForDay(slug, state.date, { force });
    if (!matches.length && leagueBySlug(slug).extra) bosEk.set(slug + state.date, Date.now() + 15 * 60e3);
    return { slug, matches };
  });
  const [mk, fm] = worldP ? await worldP : [null, null];
  if (token !== state.token) return;
  btn.classList.remove('spin');
  if (world) { renderWorld(res, mk, fm); return; }
  // '● Canlı' filtresi: tüm liglerde şu an oynanan maçlar
  if (state.league === 'live') res.forEach((r) => { if (r) r.matches = r.matches.filter((m) => m.status.state === 'in'); });
  const groups = res.filter((r) => r && r.matches.length);
  state.data = groups;
  if (!groups.length) {
    const failed = res.filter((r) => r === null).length;
    list.innerHTML = failed === slugs.length
      ? `<div class="err">Veri alınamadı. İnternet bağlantını kontrol edip yenile.</div>`
      : state.league === 'live' ? emptyState('Şu an canlı maç yok', 'Takip ettiğimiz ' + LEAGUES.length + ' ligde şu anda oynanan maç bulunmuyor. Maç başladığında burada görünür.', '📡')
      : emptyState('Bu tarihte maç yok', state.league === 'fav' ? 'Favori liglerinde bu gün maç bulunmuyor. “Tüm Ligler”e veya başka bir güne bak.' : 'Seçili ligde bu gün maç bulunmuyor.', '🗓️');
    return;
  }
  list.innerHTML = groups.map(renderGroup).join('');
  updateMini();
  prefetchRatings(groups.map((g) => g.slug).slice(0, 4), token);
  scheduleLive();
}

// ---------- dünya listesi ----------
const COUNTRY_ORDER = ['Türkiye', 'Avrupa', 'İngiltere', 'İspanya', 'İtalya', 'Almanya', 'Fransa', 'Hollanda', 'Portekiz', 'Belçika', 'İskoçya', 'Suudi Arabistan', 'ABD', 'Brezilya', 'Arjantin'];
const cRank = (c) => { const i = COUNTRY_ORDER.indexOf(c); return i < 0 ? 100 : i; };
const tier = (g) => {
  const n = (g.league || '').toLocaleLowerCase('tr-TR');
  if (/u\s?\d{2}|kadın|women|genç|rezerv|ii\b|b takım|paf/.test(n)) return 8;
  if (/kupa|cup|pokal|copa|coppa|coupe/.test(n)) return 4;
  if (/3\.\s?lig|third|tercera|serie d/.test(n)) return 3;
  if (/2\.\s?lig|segunda|serie c|league one|national/.test(n)) return 2;
  if (/1\.\s?lig|championship|serie b|2\. bundesliga|ligue 2|laliga 2|segunda división/.test(n)) return 1;
  return g.flag ? 0 : 0.5;
};
function renderWorld(res, mk, fm) {
  const list = root.querySelector('#m-list');
  const espn = res.filter(Boolean).flatMap((r) => r.matches);
  let all = mergeDay({ espn, mk: mk || [], fm: fm || [] });
  rememberWorld(all);
  const live = state.league === 'live';
  if (live) all = all.filter((o) => o.state === 'in');
  state.anyLive = all.some((o) => o.state === 'in');
  state.data = null;
  const srcOk = ['ESPN', mk ? 'Maçkolik' : null, fm && fm.length ? 'FotMob' : null].filter(Boolean);
  const srcMissing = !mk || (!fm && !isFotmobClosed()); // FotMob'un kasıtlı kapanması uyarı sayılmaz
  if (!all.length) {
    list.innerHTML = live ? emptyState('Şu an canlı maç yok', 'Dünyadaki hiçbir ligde şu anda oynanan maç bulunmuyor. Maç başladığında burada görünür.', '📡')
      : emptyState('Bu tarihte maç yok', 'Kaynaklarda bu gün için maç bulunamadı.', '🗓️');
    return;
  }
  const groups = new Map();
  for (const o of all) {
    const L = o.espn ? leagueBySlug(o.espn.slug) : null;
    const country = o.country || (L && L.country) || 'Diğer';
    const league = o.league || (L && L.name) || '';
    const k = country + '|' + league;
    if (!groups.has(k)) groups.set(k, { country, league, flag: L && L.flag, items: [] });
    groups.get(k).items.push(o);
  }
  const gs = [...groups.values()].sort((a, b) => cRank(a.country) - cRank(b.country) || a.country.localeCompare(b.country, 'tr') || tier(a) - tier(b) || a.league.localeCompare(b.league, 'tr'));
  const nCountry = new Set(all.map((o) => o.country)).size;
  list.innerHTML = `<div class="wsum">${all.length} maç · ${nCountry} ülke · kaynak: ${srcOk.join(' + ')}${srcMissing ? ' <b>(bir kaynağa ulaşılamadı)</b>' : ''}</div>` +
    gs.map((g) => `<div class="section-title">${g.flag ? `<span class="flag">${g.flag}</span>` : ''}${esc(g.league || g.country)}<span class="c">${esc(g.country)}</span></div>` +
      g.items.sort((a, b) => a.kickoff.localeCompare(b.kickoff)).map((o) => (o.espn ? card(o.espn) : worldCard(o))).join('')).join('');
  updateMini();
  scheduleLive();
}

function worldCard(o) {
  const live = o.state === 'in', post = o.state === 'post';
  let time;
  if (live) time = `<div class="time live"><span class="livedot"></span>${esc(o.detail || 'Canlı')}<small>${o.detail === 'Devre' ? '' : 'Canlı'}</small></div>`;
  else if (post) time = `<div class="time">${esc(o.detail || 'MS')}<small>${fmtTime(o.kickoff)}</small></div>`;
  else if (o.state === 'postponed') time = `<div class="time">Ert.<small>${fmtTime(o.kickoff)}</small></div>`;
  else time = `<div class="time">${fmtTime(o.kickoff)}<small></small></div>`;
  const sc = o.score;
  const hw = post && sc && sc.h > sc.a, aw = post && sc && sc.a > sc.h;
  const row = (name, s, win, lose) => `<div class="trow ${win ? 'win' : ''} ${lose ? 'lose' : ''}">${monoHTML(name)}<span class="nm">${esc(name)}</span>${sc ? `<span class="sc">${s}</span>` : ''}</div>`;
  const odds = o.odds && !post ? `<div class="mini"><span>1 ${dec(o.odds.home)}</span><span>X ${dec(o.odds.draw)}</span><span>2 ${dec(o.odds.away)}</span></div>` : '';
  return `<div class="mcard" data-wkey="${esc(o.key)}" role="button">
    ${time}
    <div class="teams">${row(o.home, sc && sc.h, hw, aw)}${row(o.away, sc && sc.a, aw, hw)}</div>
    <div class="side">${live ? '<span class="lvbadge st">▶ CANLI</span>' : ''}${odds}<span class="go">${icon.chev}</span></div>
  </div>`;
}

function renderGroup(g) {
  const L = leagueBySlug(g.slug);
  const ms = g.matches.sort((a, b) => a.date.localeCompare(b.date));
  return `<div class="section-title"><span class="flag">${L.flag}</span>${esc(L.name)}<span class="c">${esc(L.country)}</span></div>` + ms.map((m) => card(m)).join('');
}

function card(m) {
  const st = m.status;
  const live = st.state === 'in';
  const post = st.state === 'post';
  let time;
  if (live) time = `<div class="time live"><span class="livedot"></span>${esc(st.clock || 'Canlı')}<small>${esc(st.detail.includes('HT') || st.detail.includes('Half') ? 'Devre' : 'Canlı')}</small></div>`;
  else if (post) time = `<div class="time">MS<small>${fmtTime(m.date)}</small></div>`;
  else if (/postpon|cancel|suspend/i.test(st.name)) time = `<div class="time">Ert.<small>${fmtTime(m.date)}</small></div>`;
  else time = `<div class="time">${fmtTime(m.date)}<small>${esc(m.venue && m.venue.city ? m.venue.city : '')}</small></div>`;
  const showScore = live || post;
  const hw = post && m.home.score > m.away.score, aw = post && m.away.score > m.home.score;
  const row = (t, win, lose) => `<div class="trow ${win ? 'win' : ''} ${lose ? 'lose' : ''}">${logoImg(t.logo, 'logo', t.name)}<span class="nm">${esc(t.name)}</span>${showScore ? `<span class="sc">${t.score ?? ''}</span>` : ''}</div>`;
  return `<div class="mcard" data-match="${m.id}" data-slug="${m.slug}" data-home="${m.home.id}" data-away="${m.away.id}" data-neutral="${m.neutral ? 1 : 0}" role="button">
    ${time}
    <div class="teams">${row(m.home, hw, aw)}${row(m.away, aw, hw)}</div>
    <div class="side">${live ? (hasPitchData(m.slug) ? '<span class="lvbadge">▶ CANLI SAHA</span>' : '<span class="lvbadge st">▶ CANLI İST.</span>') : ''}<div class="mini" data-mini></div><span class="go">${icon.chev}</span></div>
  </div>`;
}

// Lig modeli önbellekteyse, kartlarda model olasılıklarını göster
function updateMini() {
  if (!root) return;
  root.querySelectorAll('.mcard').forEach((c) => {
    const r = peekRatings(c.dataset.slug);
    const box = c.querySelector('[data-mini]');
    if (!r || !box || box.dataset.done) return;
    const { lh, la, known } = baseLambdas(r, c.dataset.home, c.dataset.away, c.dataset.neutral === '1');
    if (!known) return;
    const p = outcome1x2(scoreMatrix(lh, la));
    const mx = Math.max(p.home, p.draw, p.away);
    box.innerHTML = [['1', p.home], ['X', p.draw], ['2', p.away]].map(([k, v]) => `<span class="${v === mx ? 'top' : ''}">${k} ${Math.round(v * 100)}</span>`).join('');
    box.dataset.done = '1';
  });
}

async function prefetchRatings(slugs, token) {
  for (const s of slugs) {
    if (token !== state.token) return;
    if (peekRatings(s)) continue;
    try { await getRatings(s); } catch { /* sessiz */ }
    if (token === state.token) updateMini();
  }
}

function scheduleLive() {
  clearTimeout(liveTimer);
  const anyLive = state.data ? state.data.some((g) => g.matches.some((m) => m.status.state === 'in')) : !!state.anyLive;
  if (anyLive && state.date === todayIst()) liveTimer = setTimeout(() => { if (root && root.style.display !== 'none') load(true, true); else scheduleLive(); }, 60000);
}

// ---------- Günün öne çıkanları (sunucu tarafı maç öncesi kayıtlardan) ----------
async function renderOne(force = false) {
  const box = root.querySelector('#m-one');
  if (state.date !== todayIst()) { box.innerHTML = ''; return; }
  let K;
  try { K = await getKarne({ force }); } catch { box.innerHTML = ''; return; }
  if (state.date !== todayIst()) return;
  const byId = new Map((K.kayitlar || []).map((k) => [k.id, k]));
  const list = (K.oneGun === todayIst() ? K.one || [] : []).map((id) => byId.get(id)).filter(Boolean);
  if (!list.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="section-title" style="margin-top:12px">🌟 Günün öne çıkanları <span style="font-weight:600;color:var(--muted);font-size:12px">· maç öncesi kayıt</span></div>
    <div class="onecik">${list.map((k) => {
      const done = k.st === 'post' && k.s;
      const ok = done ? tuttu(k.a[0], k.s[0], k.s[1]) : null;
      return `<button class="onec ${ok === true ? 'ok' : ok === false ? 'no' : ''}" data-one="${esc(k.id)}" data-oslug="${esc(k.l)}">
        <div class="t">${done ? `MS ${k.s[0]}-${k.s[1]} ${ok ? '✓' : '✗'}` : k.st === 'in' ? '● Canlı' : esc(fmtTime(k.t))}</div>
        <div class="m">${esc(k.h)}<br>${esc(k.d)}</div>
        <div class="p"><b>${esc(KOD_AD[k.a[0]] || '')}</b> ${pct(k.a[1])}</div>
        <div class="s">Güvenli: ${esc(KOD_AD[k.e[0]] || '')} ${pct(k.e[1])}</div></button>`;
    }).join('')}</div>`;
}

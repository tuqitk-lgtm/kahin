// Kahin — Maçlar ekranı: tarih şeridi, lig filtreleri, maç kartları, model mini olasılıkları.
import { LEAGUES, leagueBySlug, hasPitchData } from '../config.js';
import { getMatchesForDay, pool } from '../api.js';
import { esc, fmtTime, todayIst, addDays, settings, icon, logoImg, formPills, skeletonCards, emptyState, pct } from '../ui.js';
import { peekRatings, getRatings } from '../engine.js';
import { baseLambdas, scoreMatrix, outcome1x2 } from '../model.js';

let root, state = { date: null, league: 'fav', data: null, loading: false, token: 0 };
let liveTimer = null;
const DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

export function mount(el) {
  root = el;
  state.date = todayIst();
  root.innerHTML = `
    <div class="largetitle">
      <div class="brand"><img src="icons/icon-180.png" alt=""><div><div class="sub" id="m-sub"></div><div class="wm">Kahin</div></div></div>
      <button class="iconbtn" id="m-refresh" aria-label="Yenile">${icon.refresh}</button>
    </div>
    <div class="datestrip" id="m-dates"></div>
    <div class="chips" id="m-chips"></div>
    <div id="m-list"></div>
    <div class="foot">Veriler: ESPN açık futbol veri servisi · Saatler İstanbul saatidir<br>Olasılıklar tahmindir, kesinlik değildir. 18 yaş altına uygun değildir.</div>`;
  root.querySelector('#m-refresh').addEventListener('click', () => load(true));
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
  const list = [{ slug: 'live', name: '● Canlı' }, { slug: 'fav', name: '★ Favoriler' }, { slug: 'all', name: 'Tüm Ligler' }, ...LEAGUES.filter((l) => favs.includes(l.slug))];
  root.querySelector('#m-chips').innerHTML = list.map((l) => `<button class="chip ${state.league === l.slug ? 'on' : ''}" data-league="${l.slug}">${l.flag ? l.flag + ' ' : ''}${esc(l.name)}</button>`).join('');
}

function leaguesToLoad() {
  if (state.league === 'all' || state.league === 'live') return LEAGUES.map((l) => l.slug);
  if (state.league === 'fav') return LEAGUES.filter((l) => settings.favorites.includes(l.slug)).map((l) => l.slug);
  return [state.league];
}

async function load(force = false, silent = false) {
  const token = ++state.token;
  const list = root.querySelector('#m-list');
  const btn = root.querySelector('#m-refresh');
  btn.classList.add('spin');
  if (!silent) list.innerHTML = skeletonCards(4);
  const slugs = leaguesToLoad();
  const res = await pool(slugs, 6, async (slug) => ({ slug, matches: await getMatchesForDay(slug, state.date, { force }) }));
  if (token !== state.token) return;
  btn.classList.remove('spin');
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
  const anyLive = (state.data || []).some((g) => g.matches.some((m) => m.status.state === 'in'));
  if (anyLive && state.date === todayIst()) liveTimer = setTimeout(() => { if (root && root.style.display !== 'none') load(true, true); else scheduleLive(); }, 60000);
}

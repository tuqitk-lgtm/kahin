// Kahin — veri katmanı. Kaynak: ESPN açık futbol veri servisi (anahtarsız, ücretsiz).
// Tüm ham yanıtlar burada sade nesnelere dönüştürülür ve önbelleğe alınır.
import { trName, trShort, compTR } from './config.js';

// Birincil: ESPN web sitesinin kullandığı uç (tarayıcı CORS izni var). Yedek: aynı servisin diğer adresi.
const HOSTS = ['https://site.web.api.espn.com', 'https://site.api.espn.com'];
const BASE = HOSTS[0] + '/apis/site/v2/sports/soccer';
const BASE2 = HOSTS[0] + '/apis/v2/sports/soccer';
const swapHost = (u) => (u.startsWith(HOSTS[0]) ? HOSTS[1] + u.slice(HOSTS[0].length) : HOSTS[0] + u.slice(HOSTS[1].length));
const LS_PREFIX = 'kh2:';
const mem = new Map();
const inflight = new Map();

export const fetchLog = []; // kaynak sayfasında gösterilir: hangi veri ne zaman çekildi

// ---------- düşük seviye ----------
async function getJSON(url, { timeout = 15000, retries = 2 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    try {
      // ağ/CORS hatasında bir sonraki denemede yedek adrese geç
      if (attempt > 0 && lastErr instanceof TypeError) url = swapHost(url);
      const res = await fetch(url, { signal: ctl.signal });
      clearTimeout(timer);
      if (res.status === 400 || res.status === 404) throw Object.assign(new Error('HTTP ' + res.status), { fatal: true });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      fetchLog.unshift({ url, at: Date.now() });
      if (fetchLog.length > 60) fetchLog.length = 60;
      return json;
    } catch (e) {
      clearTimeout(timer);
      lastErr = e;
      if (e.fatal) break;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1) ** 2));
    }
  }
  throw lastErr;
}

function lsGet(key) {
  try {
    const v = localStorage.getItem(LS_PREFIX + key);
    if (!v) return null;
    return JSON.parse(v);
  } catch { return null; }
}
function lsSet(key, val) {
  const s = JSON.stringify(val);
  try { localStorage.setItem(LS_PREFIX + key, s); }
  catch {
    // kota doldu: en eski kayıtların yarısını sil, tekrar dene
    try {
      const items = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(LS_PREFIX)) { try { items.push([k, JSON.parse(localStorage.getItem(k)).t || 0]); } catch { items.push([k, 0]); } }
      }
      items.sort((a, b) => a[1] - b[1]).slice(0, Math.ceil(items.length / 2)).forEach(([k]) => localStorage.removeItem(k));
      localStorage.setItem(LS_PREFIX + key, s);
    } catch { /* önbelleksiz devam */ }
  }
}

export async function cached(key, ttlMs, producer, { force = false, persist = true } = {}) {
  const now = Date.now();
  if (!force) {
    const m = mem.get(key);
    if (m && now - m.t < ttlMs) return m.v;
    const l = persist ? lsGet(key) : null;
    if (l && now - l.t < ttlMs) { mem.set(key, l); return l.v; }
  }
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      const v = await producer();
      const rec = { t: Date.now(), v };
      mem.set(key, rec);
      if (persist) lsSet(key, rec);
      return v;
    } catch (e) {
      // ağ hatasında eski veri varsa onu kullan (çevrimdışı dayanıklılık)
      const stale = mem.get(key) || (persist ? lsGet(key) : null);
      if (stale) return stale.v;
      throw e;
    } finally { inflight.delete(key); }
  })();
  inflight.set(key, p);
  return p;
}

export function clearCache() {
  mem.clear();
  const del = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(LS_PREFIX)) del.push(k); }
  del.forEach((k) => localStorage.removeItem(k));
}

// Sınırlı eşzamanlılıkla iş çalıştır (sunucuyu yormamak için)
export async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const idx = i++; try { out[idx] = await fn(items[idx], idx); } catch (e) { out[idx] = null; } }
  });
  await Promise.all(workers);
  return out;
}

// ---------- yardımcılar ----------
const num = (x) => { if (x == null || x === '') return null; if (typeof x === 'object') return num(x.value ?? x.displayValue); const n = Number(x); return Number.isFinite(n) ? n : null; };
export const logoUrl = (id) => `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`;

function teamOf(c) {
  const t = c.team || {};
  const id = String(t.id ?? c.id);
  return {
    id,
    name: trName(t.displayName || t.name || t.location),
    short: trShort(t.displayName, t.shortDisplayName || t.name),
    abbr: t.abbreviation || '',
    logo: t.logo || (t.logos && t.logos[0] && t.logos[0].href) || logoUrl(id),
    color: t.color ? '#' + t.color : null,
    score: num(c.score),
    form: c.form || '',
    record: (c.record && c.record[0] && (c.record[0].summary || c.record[0].displayValue)) || '',
    winner: !!c.winner,
  };
}

function statusOf(s) {
  const t = (s && s.type) || {};
  return {
    state: t.state || 'pre', // pre | in | post
    completed: !!t.completed,
    detail: t.shortDetail || t.detail || '',
    name: t.name || '',
    clock: s && s.displayClock,
  };
}

const ymd = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
export const istDate = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

// ---------- fikstür / skor tablosu ----------
async function scoreboardRaw(slug, dateStr, force = false) {
  const isToday = dateStr === ymd(new Date());
  const ttl = isToday ? 60e3 : dateStr < ymd(new Date()) ? 3600e3 : 600e3;
  return cached(`sb:${slug}:${dateStr}`, ttl, async () => {
    const j = await getJSON(`${BASE}/${slug}/scoreboard?dates=${dateStr}`);
    return (j.events || []).map((e) => {
      const c = e.competitions[0];
      const home = c.competitors.find((x) => x.homeAway === 'home') || c.competitors[0];
      const away = c.competitors.find((x) => x.homeAway === 'away') || c.competitors[1];
      return {
        id: String(e.id), slug, date: e.date, neutral: !!c.neutralSite,
        status: statusOf(c.status || e.status),
        home: teamOf(home), away: teamOf(away),
        venue: c.venue ? { name: c.venue.fullName, city: c.venue.address && c.venue.address.city } : null,
        round: (e.season && e.season.slug) || '',
      };
    });
  }, { force });
}

// İstanbul saatine göre o güne ait maçlar (ESPN gün sınırı farklı olduğundan iki gün çekilir)
export async function getMatchesForDay(slug, istYmd /* 'YYYY-MM-DD' */, { force = false } = {}) {
  const d = new Date(istYmd + 'T12:00:00Z');
  const prev = new Date(d.getTime() - 864e5);
  let failed = 0;
  const lists = await Promise.all([ymd(prev), ymd(d)].map((x) => scoreboardRaw(slug, x, force).catch(() => { failed++; return []; })));
  if (failed === 2) throw new Error('Skor tablosu alınamadı');
  const seen = new Set();
  return lists.flat().filter((m) => istDate(m.date) === istYmd && !seen.has(m.id) && seen.add(m.id));
}

// ---------- puan durumu ----------
export async function getStandings(slug) {
  return cached(`st:${slug}`, 30 * 60e3, async () => {
    const j = await getJSON(`${BASE2}/${slug}/standings`);
    const groups = (j.children || []).map((ch) => ({
      name: ch.name || ch.abbreviation || '',
      entries: ((ch.standings && ch.standings.entries) || []).map((e, i) => {
        const s = {};
        (e.stats || []).forEach((x) => { s[x.name] = x.value; s[x.name + '_d'] = x.displayValue; });
        return {
          team: { id: String(e.team.id), name: trName(e.team.displayName), short: trShort(e.team.displayName, e.team.shortDisplayName), abbr: e.team.abbreviation, logo: (e.team.logos && e.team.logos[0] && e.team.logos[0].href) || logoUrl(e.team.id) },
          rank: s.rank || i + 1, gp: s.gamesPlayed || 0, w: s.wins || 0, d: s.ties || 0, l: s.losses || 0,
          gf: s.pointsFor || 0, ga: s.pointsAgainst || 0, gd: s.pointDifferential || 0, pts: s.points || 0,
          note: e.note ? { color: e.note.color, text: e.note.description } : null,
        };
      }),
    }));
    return { season: j.season ? { year: j.season.year, name: j.season.displayName } : null, groups };
  });
}

// ---------- takım sonuçları ----------
export async function getTeamResults(slug, teamId, season) {
  const key = `tr:${slug}:${teamId}:${season || 'cur'}`;
  return cached(key, season ? 7 * 864e5 : 3 * 3600e3, async () => {
    const j = await getJSON(`${BASE}/${slug}/teams/${teamId}/schedule${season ? '?season=' + season : ''}`);
    const out = [];
    for (const e of j.events || []) {
      const c = e.competitions && e.competitions[0];
      if (!c) continue;
      const st = (c.status && c.status.type) || {};
      if (!st.completed) continue;
      const h = c.competitors.find((x) => x.homeAway === 'home');
      const a = c.competitors.find((x) => x.homeAway === 'away');
      if (!h || !a) continue;
      const hg = num(h.score), ag = num(a.score);
      if (hg == null || ag == null) continue;
      out.push({
        id: String(e.id), date: e.date, neutral: !!c.neutralSite,
        homeId: String(h.team.id), awayId: String(a.team.id),
        homeName: trName(h.team.displayName), awayName: trName(a.team.displayName),
        hg, ag,
      });
    }
    return out;
  });
}

// Bir ligin bu sezon + geçen sezon tüm oynanmış maçları (her takımın fikstüründen toplanır)
export async function getLeagueMatches(slug, onProgress) {
  return cached(`lm:${slug}`, 3 * 3600e3, async () => {
    const st = await getStandings(slug);
    const teams = [...new Map(st.groups.flatMap((g) => g.entries.map((e) => [e.team.id, e.team]))).values()];
    if (!teams.length) throw new Error('Puan durumu bulunamadı');
    const year = (st.season && st.season.year) || new Date().getFullYear();
    const jobs = teams.flatMap((t) => [[t.id, null], [t.id, year - 1]]);
    let done = 0;
    const lists = await pool(jobs, 6, async ([id, season]) => {
      const r = await getTeamResults(slug, id, season).catch(() => []);
      onProgress && onProgress(++done / jobs.length);
      return r;
    });
    const map = new Map();
    lists.flat().filter(Boolean).forEach((m) => map.set(m.id, m));
    return { matches: [...map.values()].sort((a, b) => a.date.localeCompare(b.date)), teams, season: st.season };
  });
}

// ---------- maç özeti ----------
function parseOdds(pc) {
  if (!pc) return null;
  const dec = (ml) => { const m = num(ml); if (m == null || m === 0) return null; return m > 0 ? 1 + m / 100 : 1 + 100 / Math.abs(m); };
  const home = dec(pc.homeTeamOdds && pc.homeTeamOdds.moneyLine);
  const away = dec(pc.awayTeamOdds && pc.awayTeamOdds.moneyLine);
  const draw = dec(pc.drawOdds && pc.drawOdds.moneyLine);
  if (!home || !away || !draw) return null;
  const line = num(pc.overUnder);
  return {
    provider: (pc.provider && pc.provider.name) || 'Piyasa',
    home, draw, away,
    ou: line != null ? { line, over: dec(pc.overOdds), under: dec(pc.underOdds) } : null,
  };
}

export async function getSummary(slug, eventId, { force = false, live = false } = {}) {
  return cached(`sum:${slug}:${eventId}`, live ? 30e3 : 10 * 60e3, async () => {
    const j = await getJSON(`${BASE}/${slug}/summary?event=${eventId}`);
    const comp = (j.header && j.header.competitions && j.header.competitions[0]) || {};
    const cs = comp.competitors || [];
    const h = cs.find((x) => x.homeAway === 'home') || cs[0];
    const a = cs.find((x) => x.homeAway === 'away') || cs[1];
    const home = teamOf(h), away = teamOf(a);

    const lastFive = {};
    for (const t of j.lastFiveGames || []) {
      const tid = String(t.team && t.team.id);
      lastFive[tid] = (t.events || []).map((e) => {
        const isHome = String(e.homeTeamId) === tid;
        const hs = num(e.homeTeamScore), as = num(e.awayTeamScore);
        return {
          id: String(e.id), date: e.gameDate, home: isHome,
          opp: { id: String(e.opponent && e.opponent.id), name: trName(e.opponent && e.opponent.displayName), logo: e.opponentLogo || (e.opponent && logoUrl(e.opponent.id)) },
          gf: isHome ? hs : as, ga: isHome ? as : hs, result: e.gameResult || '', comp: compTR(e.leagueName || e.competitionName || ''),
        };
      });
    }

    const h2hRaw = [];
    for (const s of j.seasonseries || []) for (const e of s.events || []) h2hRaw.push(e);
    for (const e of j.headToHeadGames || []) for (const g of e.events || []) h2hRaw.push(g);
    const h2hMap = new Map();
    for (const e of h2hRaw) {
      const c = e.competitors || (e.competitions && e.competitions[0] && e.competitions[0].competitors) || [];
      const hh = c.find((x) => x.homeAway === 'home'), aa = c.find((x) => x.homeAway === 'away');
      if (!hh || !aa) continue;
      const hg = num(hh.score), ag = num(aa.score);
      const done = (e.statusType && e.statusType.completed) || (e.status && (e.status === 'post' || (e.status.type && e.status.type.completed)));
      if (hg == null || ag == null || done === false) continue;
      if (String(e.id) === String(eventId)) continue;
      h2hMap.set(String(e.id), {
        id: String(e.id), date: e.date, homeId: String(hh.team.id), awayId: String(aa.team.id),
        homeName: trName(hh.team.displayName), awayName: trName(aa.team.displayName), hg, ag,
      });
    }
    const h2h = [...h2hMap.values()].sort((x, y) => y.date.localeCompare(x.date));

    let lineups = null;
    for (const r of j.rosters || []) {
      const roster = r.roster || [];
      if (!roster.some((p) => p.starter)) continue;
      lineups = lineups || {};
      const mapP = (p) => ({
        id: String(p.athlete && p.athlete.id), name: (p.athlete && (p.athlete.shortName || p.athlete.displayName)) || '',
        full: (p.athlete && p.athlete.displayName) || '', jersey: p.jersey || '', pos: (p.position && p.position.abbreviation) || '',
        place: num(p.formationPlace) || 0, subbedOut: !!p.subbedOut, subbedIn: !!p.subbedIn,
      });
      lineups[String(r.team.id)] = { formation: r.formation || '', starters: roster.filter((p) => p.starter).map(mapP), subs: roster.filter((p) => !p.starter).map(mapP) };
    }

    const leaders = {};
    for (const t of j.leaders || []) {
      leaders[String(t.team && t.team.id)] = (t.leaders || []).map((cat) => ({
        cat: cat.name, label: cat.displayName,
        list: (cat.leaders || []).slice(0, 3).map((l) => ({ id: String(l.athlete && l.athlete.id), name: l.athlete && l.athlete.displayName, value: l.displayValue })),
      }));
    }

    const stats = {};
    for (const t of (j.boxscore && j.boxscore.teams) || []) {
      const o = {};
      (t.statistics || []).forEach((s) => { o[s.name] = { label: s.label, value: s.displayValue }; });
      stats[String(t.team && t.team.id)] = o;
    }

    const keyEvents = (j.keyEvents || []).filter((k) => k.scoringPlay || /card/i.test((k.type && k.type.type) || '')).map((k) => ({
      type: (k.type && k.type.type) || '', text: k.shortText || k.text, clock: k.clock && k.clock.displayValue, teamId: String(k.team && k.team.id), goal: !!k.scoringPlay,
    }));

    const odds = parseOdds((j.pickcenter && j.pickcenter[0]) || (j.odds && j.odds[0]));

    return {
      id: String(eventId), slug, date: comp.date, neutral: !!comp.neutralSite, status: statusOf(comp.status),
      home, away, odds, lastFive, h2h, lineups, leaders, stats, keyEvents,
      venue: j.gameInfo && j.gameInfo.venue ? { name: j.gameInfo.venue.fullName, city: j.gameInfo.venue.address && j.gameInfo.venue.address.city } : null,
      season: j.header && j.header.season ? j.header.season.name : '',
      fetchedAt: Date.now(),
    };
  }, { force });
}

// ---------- kadro ----------
export async function getTeamRoster(slug, teamId) {
  return cached(`ro:${slug}:${teamId}`, 12 * 3600e3, async () => {
    const j = await getJSON(`${BASE}/${slug}/teams/${teamId}/roster`);
    return (j.athletes || []).map((a) => {
      const st = {};
      const cats = (a.statistics && a.statistics.splits && a.statistics.splits.categories) || [];
      cats.forEach((c) => (c.stats || []).forEach((s) => { st[s.name] = s.value; }));
      const apps = st.appearances || 0, subIns = st.subIns || 0;
      return {
        id: String(a.id), name: a.shortName || a.displayName, full: a.displayName, jersey: a.jersey || '',
        pos: (a.position && a.position.abbreviation) || '', age: a.age || null,
        apps, starts: Math.max(0, apps - subIns), goals: st.totalGoals || 0, assists: st.goalAssists || 0,
        yc: st.yellowCards || 0, rc: st.redCards || 0,
        injured: !!(a.injuries && a.injuries.length), injury: a.injuries && a.injuries[0] ? (a.injuries[0].status || a.injuries[0].type || 'Sakat') : null,
        flag: a.flag && a.flag.href, nat: a.citizenship || '', posName: (a.position && a.position.displayName) || '',
      };
    });
  });
}

// Muhtemel 11: takımın en son oynadığı maçtaki ilk 11'i (resmi kadro açıklanmadıysa)
export async function getLastLineup(slug, teamId, recentEvents) {
  for (const ev of (recentEvents || []).slice(0, 3)) {
    try {
      const s = await getSummary(slug, ev.id);
      if (s.lineups && s.lineups[teamId]) return { ...s.lineups[teamId], fromEvent: ev };
    } catch { /* sıradakini dene */ }
  }
  return null;
}

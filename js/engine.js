// Kahin — analiz hattı: veri → model → simülasyon. Görünümlerden bağımsız.
import { getSummary, getLeagueMatches, getTeamResults, getTeamRoster, getLastLineup, pool } from './api.js';
import { fitRatings, buildPrediction, absenceFactors } from './model.js';
import { runSimulation, hashSeed } from './sim.js';
import { settings } from './ui.js';
import { leagueBySlug } from './config.js';
import { fetchMackolik, sameMatch } from './world.js';

const ratingsMem = new Map();

export function peekRatings(slug) { return ratingsMem.get(slug) || null; }

export async function getRatings(slug, onProgress) {
  if (ratingsMem.has(slug)) return ratingsMem.get(slug);
  const lm = await getLeagueMatches(slug, onProgress);
  const r = fitRatings(lm.matches, { halfLife: settings.halfLifeDays });
  r.matches = lm.matches; r.season = lm.season; r.source = 'league';
  ratingsMem.set(slug, r);
  return r;
}

// Kupa maçları gibi puan durumu olmayan turnuvalar için: iki takımın bu turnuvadaki maçlarından yerel model
async function fallbackRatings(slug, ids) {
  const lists = await pool(ids.flatMap((id) => [[id, null]]), 4, ([id, s]) => getTeamResults(slug, id, s).catch(() => []));
  const map = new Map(); lists.flat().filter(Boolean).forEach((m) => map.set(m.id, m));
  const matches = [...map.values()];
  const r = fitRatings(matches, { halfLife: settings.halfLifeDays });
  r.matches = matches; r.source = 'teams';
  return r;
}

export function clearRatings() { ratingsMem.clear(); }

// Resmi 11 açıklandıysa: düzenli ilk 11 oyuncusu olup kadroda olmayanlar otomatik "eksik" sayılır
function autoAbsent(roster, lineup) {
  const s = new Set();
  if (!roster) return s;
  roster.forEach((p) => { if (p.injured) s.add(p.id); });
  if (lineup && lineup.official) {
    const xi = new Set(lineup.starters.map((p) => p.id));
    const maxStarts = Math.max(1, ...roster.map((p) => p.starts));
    roster.forEach((p) => { if (p.starts >= 0.5 * maxStarts && !xi.has(p.id)) s.add(p.id); });
  }
  return s;
}

// Aynı maçın iddaa oranlarını Maçkolik'ten bul (Türkiye'nin resmi bahis oranları; 1X2 + 2,5 alt/üst)
export async function findIddaa(sum) {
  try {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(sum.date));
    const list = await fetchMackolik(day);
    const me = { home: sum.home.name, away: sum.away.name, kickoff: sum.date };
    const m = list.find((x) => sameMatch(me, x));
    return m && m.odds ? { ...m.odds, mkId: m.id } : null;
  } catch { return null; }
}

// Modelde kullanılacak oran: Türkiye liglerinde iddaa öncelikli; diğerlerinde ESPN oranı, yoksa iddaa
export function chooseOdds(slug, espnOdds, iddaa) {
  if (iddaa && /^tur\./.test(slug)) return iddaa;
  return espnOdds || iddaa || null;
}

export async function loadMatchContext(slug, id, { onStep, force = false } = {}) {
  const step = (k, state, extra) => onStep && onStep(k, state, extra);
  const league = leagueBySlug(slug);

  step('sum', 'run');
  const raw = await getSummary(slug, id, { force, live: false });
  const iddaa = await findIddaa(raw);
  const sum = { ...raw, odds: chooseOdds(slug, raw.odds, iddaa), espnOdds: raw.odds, iddaa };
  step('sum', 'ok', iddaa ? 'iddaa oranı bulundu' : '');

  step('lig', 'run');
  let ratings;
  try {
    ratings = await getRatings(slug, (p) => step('lig', 'run', '%' + Math.round(p * 100)));
    if (!(sum.home.id in ratings.att) || !(sum.away.id in ratings.att)) {
      // takımlardan biri ligde yoksa (ör. kupa) takım bazlı modele düş
      const fb = await fallbackRatings(slug, [sum.home.id, sum.away.id]);
      if (fb.n) ratings = fb;
    }
  } catch {
    ratings = await fallbackRatings(slug, [sum.home.id, sum.away.id]);
  }
  // Model yalnızca maç saatinden ÖNCE oynanmış maçlarla kurulur (bitmiş maçlarda sonuç sızıntısı olmasın)
  const kickoff = Math.min(Date.now(), Date.parse(sum.date) || Date.now());
  const src = ratings;
  ratings = fitRatings(src.matches || [], { asOf: kickoff, halfLife: settings.halfLifeDays });
  ratings.matches = src.matches; ratings.source = src.source; ratings.season = src.season;
  step('lig', 'ok', `${ratings.n} maç`);

  step('kadro', 'run');
  const before = (m) => m.date < sum.date;
  const recent = (tid) => (ratings.matches || []).filter((m) => (m.homeId === tid || m.awayId === tid) && before(m)).sort((a, b) => b.date.localeCompare(a.date));
  const [rosterH, rosterA] = await Promise.all([getTeamRoster(slug, sum.home.id).catch(() => null), getTeamRoster(slug, sum.away.id).catch(() => null)]);
  const lineupOf = async (tid) => {
    if (sum.lineups && sum.lineups[tid]) return { ...sum.lineups[tid], official: true };
    const l = await getLastLineup(slug, tid, recent(tid)).catch(() => null);
    return l ? { ...l, official: false } : null;
  };
  const [lineupH, lineupA] = await Promise.all([lineupOf(sum.home.id), lineupOf(sum.away.id)]);
  step('kadro', 'ok');

  return {
    slug, id, league, sum, ratings, rosterH, rosterA, lineupH, lineupA,
    recentH: recent(sum.home.id), recentA: recent(sum.away.id),
    absentH: autoAbsent(rosterH, lineupH), absentA: autoAbsent(rosterA, lineupA),
  };
}

export async function predictAndSimulate(ctx, { onStep, onProgress } = {}) {
  const { sum, ratings } = ctx;
  onStep && onStep('model', 'run');
  const absH = absenceFactors(ctx.rosterH, ctx.absentH);
  const absA = absenceFactors(ctx.rosterA, ctx.absentA);
  const pred = buildPrediction({
    ratings, homeId: sum.home.id, awayId: sum.away.id, neutral: sum.neutral,
    odds: sum.odds, h2h: sum.h2h, absH, absA,
    marketWeight: ctx.league.cup ? Math.max(0.7, settings.marketWeight) : settings.marketWeight,
  });
  onStep && onStep('model', 'ok', `λ ${pred.lh.toFixed(2)} – ${pred.la.toFixed(2)}`);
  onStep && onStep('sim', 'run');
  const n = settings.sims;
  const seed = hashSeed(`${ctx.id}|${pred.lh.toFixed(4)}|${pred.la.toFixed(4)}|${n}`);
  const sim = await runSimulation({ lh: pred.lh, la: pred.la, cvH: pred.unc.cvH, cvA: pred.unc.cvA, n, seed, onProgress });
  onStep && onStep('sim', 'ok', `${n.toLocaleString('tr-TR')} maç`);
  return { pred, sim, absH, absA };
}

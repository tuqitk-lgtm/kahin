// Kahin — takım ve oyuncu verisi + arama.
//  • ESPN: takım bilgisi, sıralama, kadro (istatistiklerle), fikstür, oyuncu profili, arama
//  • Wikidata + Türkçe Vikipedi: teknik direktör, stadyum ve kapasitesi, kuruluş yılı, şehir, resmi site, kulüp özeti
//    (ESPN futbolda teknik direktör yayınlamıyor). Wikidata eşleşmesi ad + "futbol kulübü" türü + ülke ile doğrulanır;
//    güvenli eşleşme yoksa hiçbir şey gösterilmez (uydurma yok).
import { cached, getTeamRoster, getStandings } from './api.js';
import { trName, leagueBySlug } from './config.js';

const BASE = 'https://site.web.api.espn.com/apis/site/v2/sports/soccer';
const WD = 'https://www.wikidata.org/w/api.php';
async function j(url) { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
const num = (x) => (x == null || x === '' || isNaN(+x) ? null : +x);

// ---------- ESPN ----------
// Not: ESPN'in tekil "teams/{id}" adresi tarayıcıda CORS izni vermiyor; takım başlığı kadro adresinden
// (team alanı), sıralama puan durumundan, sıradaki maç fikstürden alınır.
export function getTeamInfo(slug, id) {
  return cached(`ti2:${slug}:${id}`, 30 * 60e3, async () => {
    const t = (await j(`${BASE}/${slug}/teams/${id}/roster`)).team || {};
    let rec = null;
    try {
      const st = await getStandings(slug);
      const e = st.groups.flatMap((g) => g.entries).find((x) => x.team.id === String(id));
      if (e) rec = { gp: e.gp, w: e.w, d: e.d, l: e.l, gf: e.gf, ga: e.ga, pts: e.pts, rank: e.rank };
    } catch { /* kupa vb. */ }
    let next = null;
    try {
      const fx = await getFixtures(slug, id);
      const n = fx.find((f) => !f.done && Date.parse(f.date) > Date.now() - 2 * 3600e3);
      if (n) next = { id: n.id, date: n.date, name: `${n.home.name} – ${n.away.name}` };
    } catch { /* yoksa atla */ }
    return {
      id: String(t.id || id), name: trName(t.displayName || ''), en: t.displayName || '', short: t.abbreviation || '', abbr: t.abbreviation || '',
      color: t.color ? '#' + t.color : null, logo: t.logo || `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`,
      standing: rec ? `${rec.rank}` : (t.standingSummary || ''), rec, next,
    };
  });
}

// Takımın bu ligdeki fikstürü (oynanmış + oynanacak)
export function getFixtures(slug, id) {
  return cached(`fx:${slug}:${id}`, 30 * 60e3, async () => {
    const [past, fut] = await Promise.all([
      j(`${BASE}/${slug}/teams/${id}/schedule`).catch(() => ({ events: [] })),
      j(`${BASE}/${slug}/teams/${id}/schedule?fixture=true`).catch(() => ({ events: [] })),
    ]);
    const seen = new Set(), out = [];
    for (const e of [...(past.events || []), ...(fut.events || [])]) {
      if (seen.has(e.id)) continue; seen.add(e.id);
      const c = e.competitions && e.competitions[0]; if (!c) continue;
      const h = c.competitors.find((x) => x.homeAway === 'home'), a = c.competitors.find((x) => x.homeAway === 'away');
      if (!h || !a) continue;
      const st = (c.status && c.status.type) || {};
      const sc = (x) => num(x.score && typeof x.score === 'object' ? x.score.value : x.score);
      out.push({
        id: String(e.id), date: e.date, state: st.state || 'pre', done: !!st.completed, detail: st.shortDetail || '', tbd: /TBD/i.test(st.shortDetail || '') || (e.timeValid === false),
        home: { id: String(h.team.id), name: trName(h.team.displayName), score: sc(h) },
        away: { id: String(a.team.id), name: trName(a.team.displayName), score: sc(a) },
      });
    }
    return out.sort((x, y) => x.date.localeCompare(y.date));
  });
}

// Kadro: mevcut ayrıştırıcı + uyruk
export async function getSquad(slug, id) { return getTeamRoster(slug, id); }

export function getPlayer(id) {
  return cached(`pl:${id}`, 6 * 3600e3, async () => {
    const r = await j(`https://site.web.api.espn.com/apis/common/v3/sports/soccer/athletes/${id}`);
    const a = r.athlete;
    const stats = ((a.statsSummary && a.statsSummary.statistics) || []).map((s) => ({ label: s.displayName, short: s.abbreviation || s.shortDisplayName, value: s.displayValue }));
    const team = a.team || {};
    return {
      id: String(a.id), name: a.displayName, full: a.fullName || a.displayName, jersey: a.jersey || '', pos: (a.position && a.position.displayName) || '',
      age: a.age || null, dob: a.displayDOB || '', height: a.displayHeight || '', weight: a.displayWeight || '', nat: a.citizenship || '',
      team: team.id ? { id: String(team.id), name: trName(team.displayName), slug: (r.league && r.league.slug) || '' } : null,
      statsTitle: (a.statsSummary && a.statsSummary.displayName) || '', stats,
    };
  });
}

// ---------- arama ----------
const sadelestir = (s) => String(s || '').replace(/ı/g, 'i').replace(/İ/g, 'I').normalize('NFKD').replace(/[̀-ͯ]/g, '');
export async function aramaYap(q) {
  const query = sadelestir(q).trim();
  if (query.length < 2) return { takimlar: [], oyuncular: [], ligler: [] };
  return cached(`ara:${query.toLowerCase()}`, 10 * 60e3, async () => {
    const s = await j(`https://site.web.api.espn.com/apis/search/v2?query=${encodeURIComponent(query)}&limit=12&sport=soccer`);
    const out = { takimlar: [], oyuncular: [], ligler: [] };
    for (const r of s.results || []) {
      for (const c of r.contents || []) {
        const uid = c.uid || '';
        if (!uid.startsWith('s:600~')) continue; // yalnızca futbol
        if (r.type === 'team') {
          const id = (uid.match(/t:(\d+)/) || [])[1];
          if (id && !/\.w\.|women|kadın/i.test((c.defaultLeagueSlug || '') + ' ' + (c.subtitle || ''))) out.takimlar.push({ id, name: trName(c.displayName), lig: c.subtitle || '', slug: c.defaultLeagueSlug || '' });
        } else if (r.type === 'player') {
          const id = (uid.match(/a:(\d+)/) || [])[1];
          if (id) out.oyuncular.push({ id, name: c.displayName, takim: trName(c.subtitle || ''), lig: c.description || '' });
        } else if (r.type === 'league') {
          out.ligler.push({ slug: c.defaultLeagueSlug, name: c.displayName });
        }
      }
    }
    return out;
  }, { persist: false });
}

// ---------- Wikidata / Vikipedi ----------
const CC_Q = { TR: 'Q43', EN: 'Q145', ES: 'Q29', IT: 'Q38', DE: 'Q183', FR: 'Q142', NL: 'Q55', PT: 'Q45', BE: 'Q31', SC: 'Q145', BR: 'Q155', AR: 'Q414', US: 'Q30', MX: 'Q96', SA: 'Q851', AT: 'Q40', CH: 'Q39', GR: 'Q41', DK: 'Q35', SE: 'Q34', NO: 'Q20', RU: 'Q159', JP: 'Q17', AU: 'Q408', CN: 'Q148' };
const FOOTBALL_CLUB = new Set(['Q476028', 'Q15944511', 'Q103229495', 'Q17270000']);
const wdVal = (st) => st && st.mainsnak && st.mainsnak.datavalue && st.mainsnak.datavalue.value;
const wdId = (st) => { const v = wdVal(st); return v && v.id; };
const wdTime = (v) => (v && v.time ? v.time.replace(/^\+/, '').slice(0, 10) : null);
const tokens = (s) => sadelestir(s).toLowerCase().replace(/\b(fc|sk|cf|ac|afc|sc|fk|as|club|kulubu|spor kulubu|futbol)\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
function benzer(a, b) { const A = new Set(tokens(a)), B = new Set(tokens(b)); if (!A.size || !B.size) return 0; let n = 0; A.forEach((x) => { if (B.has(x)) n++; }); return n / Math.min(A.size, B.size); }

export function getClubWiki(team, slug) {
  const L = leagueBySlug(slug);
  return cached(`wd2:${team.id}`, 7 * 864e5, async () => {
    // 1) aday kulüpler: "futbol kulübü" türünde olanlar
    const ara = async (s, lang) => (await j(`${WD}?action=wbsearchentities&search=${encodeURIComponent(s)}&language=${lang}&uselang=tr&type=item&limit=10&format=json&origin=*`)).search || [];
    const adaylar = [...(await ara(team.en || team.name, 'en')), ...(await ara(team.name, 'tr'))];
    const ids = [...new Set(adaylar.map((x) => x.id))].slice(0, 15);
    if (!ids.length) return null;
    const ents = (await j(`${WD}?action=wbgetentities&ids=${ids.join('|')}&props=claims|labels|aliases|sitelinks&languages=tr|en&format=json&origin=*`)).entities || {};
    const ulke = CC_Q[L.cc];
    let best = null, bestScore = 0;
    for (const id of ids) {
      const e = ents[id]; if (!e || !e.claims) continue;
      const tur = (e.claims.P31 || []).map(wdId);
      if (!tur.some((t) => FOOTBALL_CLUB.has(t))) continue;
      const adlar = [e.labels && e.labels.en && e.labels.en.value, e.labels && e.labels.tr && e.labels.tr.value, ...((e.aliases && e.aliases.en) || []).map((x) => x.value), ...((e.aliases && e.aliases.tr) || []).map((x) => x.value)].filter(Boolean);
      let sc = Math.max(0, ...adlar.map((n) => Math.max(benzer(n, team.en || ''), benzer(n, team.name || ''))));
      const ul = (e.claims.P17 || []).map(wdId);
      if (ulke && ul.length && !ul.includes(ulke) && !(L.cc === 'SC' || L.cc === 'EN')) sc *= 0.3; // farklı ülkenin kulübü
      if (ulke && ul.includes(ulke)) sc += 0.15;
      if (sc > bestScore) { bestScore = sc; best = e; }
    }
    if (!best || bestScore < 0.75) return null;
    const c = best.claims;
    // 2) güncel teknik direktör: bitiş tarihi olmayan, tercih edilen / en son başlayan
    const coaches = (c.P286 || []).filter((s) => !(s.qualifiers && s.qualifiers.P582)).map((s) => ({ id: wdId(s), since: s.qualifiers && s.qualifiers.P580 ? wdTime(s.qualifiers.P580[0].datavalue && s.qualifiers.P580[0].datavalue.value) : null, pref: s.rank === 'preferred' }));
    coaches.sort((a, b) => (b.pref - a.pref) || String(b.since || '').localeCompare(String(a.since || '')));
    const coach = coaches[0] || null;
    // stadyum: tercih edilen, yoksa bitiş tarihi olmayan ve en son başlayan kayıt (eski statlar elenir)
    const guncel = (L) => { const ok = (L || []).filter((x) => x.rank !== 'deprecated' && !(x.qualifiers && x.qualifiers.P582)); const pref = ok.filter((x) => x.rank === 'preferred'); const A = pref.length ? pref : ok; return A.sort((x, y) => String((y.qualifiers && y.qualifiers.P580 && y.qualifiers.P580[0].datavalue && y.qualifiers.P580[0].datavalue.value.time) || '').localeCompare(String((x.qualifiers && x.qualifiers.P580 && x.qualifiers.P580[0].datavalue && x.qualifiers.P580[0].datavalue.value.time) || '')))[0]; };
    const venueId = wdId(guncel(c.P115));
    const cityId = wdId((c.P159 || [])[0]);
    const ex = [coach && coach.id, venueId, cityId].filter(Boolean);
    const more = ex.length ? (await j(`${WD}?action=wbgetentities&ids=${ex.join('|')}&props=labels|claims&languages=tr|en&format=json&origin=*`)).entities || {} : {};
    const lab = (id) => { const e = more[id]; return e && e.labels ? (e.labels.tr || e.labels.en || {}).value || null : null; };
    const cap = venueId && more[venueId] && more[venueId].claims && more[venueId].claims.P1083 ? num((wdVal(more[venueId].claims.P1083[0]) || {}).amount) : null;
    const trTitle = best.sitelinks && best.sitelinks.trwiki && best.sitelinks.trwiki.title;
    let summary = null;
    if (trTitle) {
      try {
        const s = await j(`https://tr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(trTitle.replace(/ /g, '_'))}`);
        summary = s.extract || null;
      } catch { /* özet yoksa atla */ }
    }
    return {
      qid: best.id,
      coach: coach && lab(coach.id) ? { name: lab(coach.id), since: coach.since } : null,
      stadium: venueId && lab(venueId) ? { name: lab(venueId), cap } : null,
      founded: wdTime(wdVal((c.P571 || [])[0])),
      city: cityId ? lab(cityId) : null,
      site: wdVal((c.P856 || [])[0]) || null,
      summary, trUrl: trTitle ? `https://tr.wikipedia.org/wiki/${encodeURIComponent(trTitle.replace(/ /g, '_'))}` : null,
    };
  });
}

// Uyruk adlarını Türkçeleştir (ESPN İngilizce verir)
const ULKE = { Turkey: 'Türkiye', 'Türkiye': 'Türkiye', Brazil: 'Brezilya', Argentina: 'Arjantin', Portugal: 'Portekiz', Spain: 'İspanya', France: 'Fransa', Germany: 'Almanya', Italy: 'İtalya', England: 'İngiltere', Netherlands: 'Hollanda', Belgium: 'Belçika', Croatia: 'Hırvatistan', Serbia: 'Sırbistan', Slovakia: 'Slovakya', Slovenia: 'Slovenya', Poland: 'Polonya', 'Czech Republic': 'Çekya', Czechia: 'Çekya', Austria: 'Avusturya', Switzerland: 'İsviçre', Denmark: 'Danimarka', Sweden: 'İsveç', Norway: 'Norveç', Scotland: 'İskoçya', Wales: 'Galler', Ireland: 'İrlanda', 'Republic of Ireland': 'İrlanda', Greece: 'Yunanistan', Romania: 'Romanya', Bulgaria: 'Bulgaristan', Hungary: 'Macaristan', Ukraine: 'Ukrayna', Russia: 'Rusya', Georgia: 'Gürcistan', Albania: 'Arnavutluk', Kosovo: 'Kosova', 'Bosnia and Herzegovina': 'Bosna-Hersek', 'North Macedonia': 'Kuzey Makedonya', Montenegro: 'Karadağ', Morocco: 'Fas', Algeria: 'Cezayir', Tunisia: 'Tunus', Egypt: 'Mısır', Nigeria: 'Nijerya', Ghana: 'Gana', Senegal: 'Senegal', Cameroon: 'Kamerun', 'Ivory Coast': 'Fildişi Sahili', "Côte d'Ivoire": 'Fildişi Sahili', Mali: 'Mali', Gabon: 'Gabon', 'DR Congo': 'Kongo DC', 'Congo DR': 'Kongo DC', Uruguay: 'Uruguay', Colombia: 'Kolombiya', Chile: 'Şili', Peru: 'Peru', Paraguay: 'Paraguay', Ecuador: 'Ekvador', Venezuela: 'Venezuela', Mexico: 'Meksika', 'United States': 'ABD', USA: 'ABD', Canada: 'Kanada', Japan: 'Japonya', 'South Korea': 'Güney Kore', 'Korea Republic': 'Güney Kore', Australia: 'Avustralya', Iran: 'İran', 'Saudi Arabia': 'Suudi Arabistan', Azerbaijan: 'Azerbaycan', Israel: 'İsrail', Finland: 'Finlandiya', Iceland: 'İzlanda', Cyprus: 'Kıbrıs', 'Cape Verde': 'Yeşil Burun Adaları', Angola: 'Angola', Jamaica: 'Jamaika', Suriname: 'Surinam', Curacao: 'Curaçao', Uzbekistan: 'Özbekistan', China: 'Çin' };
export const ulkeTR = (n) => ULKE[n] || n || '';

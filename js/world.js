// Kahin — dünya çapında maç listesi: Maçkolik + FotMob + ESPN birleştirilir, aynı maç tekilleştirilir.
//  • Maçkolik (vd.mackolik.com): Türkiye'nin canlı skor kaynağı; alt ligler dahil ~700 futbol maçı/gün + iddaa oranları
//  • FotMob: 70+ ülke, ~130 lig/gün
//  • ESPN: tam analiz (model, kadro, H2H, pas pas canlı saha) yapılabilen 46 lig
// Bir maç birden fazla kaynakta varsa tek kayıt olur ve her kaynağın kimliği saklanır.
import { cached } from './api.js';

const MK = 'https://vd.mackolik.com/livedata';
const FM = 'https://www.fotmob.com/api/data/matches';

const CC_TR = {
  TUR: 'Türkiye', ENG: 'İngiltere', ESP: 'İspanya', ITA: 'İtalya', GER: 'Almanya', FRA: 'Fransa', NED: 'Hollanda', POR: 'Portekiz', BEL: 'Belçika',
  SCO: 'İskoçya', USA: 'ABD', BRA: 'Brezilya', ARG: 'Arjantin', MEX: 'Meksika', KSA: 'Suudi Arabistan', JPN: 'Japonya', KOR: 'Güney Kore', AUT: 'Avusturya',
  SUI: 'İsviçre', GRE: 'Yunanistan', DEN: 'Danimarka', SWE: 'İsveç', NOR: 'Norveç', RUS: 'Rusya', UKR: 'Ukrayna', POL: 'Polonya', CZE: 'Çekya', ROU: 'Romanya',
  CRO: 'Hırvatistan', SRB: 'Sırbistan', BUL: 'Bulgaristan', HUN: 'Macaristan', CYP: 'Kıbrıs', AZE: 'Azerbaycan', GEO: 'Gürcistan', ARM: 'Ermenistan',
  ALB: 'Arnavutluk', BIH: 'Bosna-Hersek', BLR: 'Belarus', MDA: 'Moldova', MNE: 'Karadağ', SVK: 'Slovakya', SVN: 'Slovenya', LUX: 'Lüksemburg', CHI: 'Şili',
  COL: 'Kolombiya', ECU: 'Ekvador', PER: 'Peru', PAR: 'Paraguay', BOL: 'Bolivya', URU: 'Uruguay', CRC: 'Kosta Rika', GUA: 'Guatemala', HON: 'Honduras',
  PAN: 'Panama', SLV: 'El Salvador', IDN: 'Endonezya', IND: 'Hindistan', IRQ: 'Irak', KUW: 'Kuveyt', MAR: 'Fas', MAS: 'Malezya', NGA: 'Nijerya',
  NZL: 'Yeni Zelanda', QAT: 'Katar', RSA: 'Güney Afrika', SIN: 'Singapur', THA: 'Tayland', TUN: 'Tunus', UAE: 'BAE', UZB: 'Özbekistan', VIE: 'Vietnam',
  EGY: 'Mısır', AUS: 'Avustralya', CHN: 'Çin', IRL: 'İrlanda', ISR: 'İsrail', FIN: 'Finlandiya', ISL: 'İzlanda', WAL: 'Galler', NIR: 'K. İrlanda', INT: 'Uluslararası',
};

// ---------- ad eşleştirme ----------
const STOP = new Set(['fc', 'fk', 'sk', 'cf', 'ac', 'afc', 'sc', 'cd', 'ud', 'sd', 'as', 'ss', 'us', 'bk', 'if', 'ff', 'jk', 'sv', 'vfb', 'vfl', 'tsg', 'ca', 'club', 'de', 'the', 'kulubu', 'futbol', 'as', 'a', 's', 'bb', 'calcio', 'football']);
// Türkçe kaynakların kullandığı takım/şehir adları → uluslararası yazım
const EXONYM = [[/\bkopenhag\b|\bcopenhagen\b/g, 'kobenhavn'], [/\bkizilyildiz\b|\bred star\b/g, 'crvena zvezda'], [/\bmunih\b/g, 'munchen'], [/\bkiev\b/g, 'kyiv'],
  [/\bvarsova\b/g, 'warszawa'], [/\bprag\b/g, 'praha'], [/\bbelgrad\b/g, 'beograd'], [/\blizbon\b/g, 'lisboa'], [/\bsaloniki\b/g, 'thessaloniki'], [/\bbukres\b/g, 'bucuresti'], [/\bkarabag\b/g, 'qarabag']];
export function norm(s) {
  let t = String(s || '').replace(/ı/g, 'i').replace(/İ/g, 'I').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  for (const [re, to] of EXONYM) t = t.replace(re, to);
  return t.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w));
}
function tokSim(a, b) {
  const A = norm(a), B = norm(b);
  if (!A.length || !B.length) return 0;
  let hit = 0;
  for (const x of A) if (B.some((y) => y === x || (x.length >= 4 && y.length >= 4 && (y.startsWith(x.slice(0, 4)) || x.endsWith(y.slice(-5)))))) hit++;
  return hit / Math.min(A.length, B.length);
}
// harf ikilisi (bigram) benzerliği: "Diala"–"Diyala", "Polessya"–"Polissya" gibi yazım farklarını yakalar
function dice(a, b) {
  const s1 = norm(a).join(''), s2 = norm(b).join('');
  if (s1.length < 2 || s2.length < 2) return s1 === s2 ? 1 : 0;
  const bg = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const A = bg(s1), B = bg(s2); let hit = 0;
  for (const [k, c] of A) hit += Math.min(c, B.get(k) || 0);
  return (2 * hit) / (s1.length - 1 + s2.length - 1);
}
const minutesApart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 60000;
export function sameMatch(x, y) {
  const dt = minutesApart(x.kickoff, y.kickoff);
  if (dt > 25) return false;
  const th = tokSim(x.home, y.home), ta = tokSim(x.away, y.away);
  const dh = dice(x.home, y.home), da = dice(x.away, y.away);
  const okH = th >= 0.5 || dh >= 0.6, okA = ta >= 0.5 || da >= 0.6;
  if (okH && okA) return true;
  // bir takım birebir aynı ve saat çok yakınsa, diğer takımda zayıf benzerlik yeter (ör. "Real Betis II"–"Betis Deportivo")
  if (dt <= 10 && ((th >= 0.99 && (ta >= 0.34 || da >= 0.35)) || (ta >= 0.99 && (th >= 0.34 || dh >= 0.35)))) return true;
  return false;
}

// ---------- Maçkolik ----------
// Satır alanları (ölçümle çözüldü): 0 id, 2 ev, 4 dep, 5 durum (0 başlamadı,1 İY,2 devre,3 2Y,4 MS,8 pen,9 ertelendi),
// 6 dakika/durum yazısı, 7 İLK YARI skoru "h-a", 12–13 güncel skor (sayı; 29–30 aynısı metin), 31–32 ilk yarı skoru,
// 16 saat (İstanbul), 18–20 iddaa 1/X/2, 21–22 2,5 alt/üst, 35 tarih, 36 lig bilgisi
// (4.12.2026: r[7]'nin ilk yarı skoru olduğu ESPN ile karşılaştırılarak doğrulandı; skor r[12]/r[13]'ten okunur)
const MK_STATE = { 0: 'pre', 1: 'in', 2: 'in', 3: 'in', 4: 'post', 8: 'post', 9: 'postponed' };
function mkRow(r) {
  const lg = r[36] || [];
  if (lg[lg.length - 1] !== 1) return null; // 1 = futbol (2 = basketbol)
  const [dd, mm, yy] = String(r[35] || '').split('/');
  const hhmm = /^\d{1,2}:\d{2}$/.test(String(r[16] || '')) ? String(r[16]).padStart(5, '0') : '00:00';
  const kd = dd ? new Date(`${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}T${hhmm}:00+03:00`) : null;
  const kickoff = kd && !isNaN(kd) ? kd.toISOString() : null;
  const code = r[5];
  const state = MK_STATE[code] || (code >= 10 ? 'post' : 'pre');
  const ih = Number.isFinite(+r[12]) ? +r[12] : null, ia = Number.isFinite(+r[13]) ? +r[13] : null;
  const ht = String(r[7] || '').match(/(\d+)\s*-\s*(\d+)/);
  const num = (v) => { const n = parseFloat(v); return n > 1 ? n : null; };
  const odds = num(r[18]) && num(r[19]) && num(r[20]) ? { home: num(r[18]), draw: num(r[19]), away: num(r[20]), ou: num(r[21]) && num(r[22]) ? { line: 2.5, under: num(r[21]), over: num(r[22]) } : null, provider: 'iddaa (Maçkolik)' } : null;
  return {
    src: 'mk', id: String(r[0]), home: r[2], away: r[4], kickoff,
    state, detail: state === 'in' ? (code === 2 ? 'Devre' : (r[6] || '') + (/^\d+$/.test(r[6]) ? "'" : '')) : state === 'post' ? (r[6] || 'MS') : state === 'postponed' ? 'Ertelendi' : '',
    score: state !== 'pre' && state !== 'postponed' ? { h: ih ?? (ht ? +ht[1] : 0), a: ia ?? (ht ? +ht[2] : 0) } : null,
    ht: ht ? { h: +ht[1], a: +ht[2] } : null,
    country: lg[1] || '', league: lg[3] || '', odds,
  };
}
export async function fetchMackolik(istYmd, { force = false } = {}) {
  const [y, m, d] = istYmd.split('-');
  return cached(`mk:${istYmd}`, 20e3, async () => {
    const r = await fetch(`${MK}?date=${d}/${m}/${y}`, { cache: 'no-cache' });
    if (!r.ok) throw new Error('Maçkolik ' + r.status);
    const j = await r.json();
    return (j.m || []).map(mkRow).filter((x) => x && x.kickoff);
  }, { force, persist: false });
}

// ---------- FotMob ----------
function fmRow(l, m) {
  const st = m.status || {};
  const state = st.cancelled ? 'postponed' : st.finished ? 'post' : st.started ? 'in' : 'pre';
  const live = st.liveTime && st.liveTime.short ? st.liveTime.short.replace(/[^\d+]/g, '') : '';
  const ht = st.reason && /HT|half/i.test(st.reason.short || '');
  return {
    src: 'fm', id: String(m.id), home: m.home && m.home.name, away: m.away && m.away.name, kickoff: st.utcTime,
    state, detail: state === 'in' ? (ht ? 'Devre' : live ? live + "'" : 'Canlı') : state === 'post' ? (st.reason && st.reason.short) || 'MS' : state === 'postponed' ? 'Ertelendi' : '',
    score: state === 'pre' || state === 'postponed' ? null : { h: (m.home && m.home.score) || 0, a: (m.away && m.away.score) || 0 },
    country: CC_TR[l.ccode] || l.ccode || '', league: l.name || '', odds: null,
  };
}
// FotMob Aralık 2026'da API'sine kimlik doğrulama ekledi (401). Kapalıysa oturum boyunca tekrar deneme;
// uygulama Maçkolik + ESPN ile çalışmaya devam eder. Erişim yeniden açılırsa kendiliğinden geri gelir.
let fotmobClosed = false;
export const isFotmobClosed = () => fotmobClosed;
export async function fetchFotmob(istYmd, { force = false } = {}) {
  if (fotmobClosed) return [];
  return cached(`fm:${istYmd}`, 20e3, async () => {
    const r = await fetch(`${FM}?date=${istYmd.replace(/-/g, '')}&timezone=Europe%2FIstanbul&ccode3=TUR`, { cache: 'no-cache' });
    if (r.status === 401 || r.status === 403) { fotmobClosed = true; return []; }
    if (!r.ok) throw new Error('FotMob ' + r.status);
    const j = await r.json();
    return (j.leagues || []).flatMap((l) => (l.matches || []).map((m) => fmRow(l, m))).filter((x) => x.kickoff && x.home);
  }, { force, persist: false });
}

// ---------- birleştirme ----------
// espn: matches.js'in ESPN listesi ({id, slug, date, home:{name}, away:{name}, status, ...})
export function mergeDay({ espn = [], mk = [], fm = [] }) {
  const out = [];
  for (const e of espn) {
    out.push({ key: `e-${e.slug}-${e.id}`, espn: e, mk: null, fm: null, home: e.home.name, away: e.away.name, kickoff: e.date, country: '', league: '' });
  }
  const attach = (row, kind) => {
    const hit = out.find((o) => !o[kind] && sameMatch(o, row));
    if (hit) { hit[kind] = row; if (!hit.country) { hit.country = row.country; hit.league = row.league; } return; }
    out.push({ key: `${kind}-${row.id}`, espn: null, mk: kind === 'mk' ? row : null, fm: kind === 'fm' ? row : null, home: row.home, away: row.away, kickoff: row.kickoff, country: row.country, league: row.league });
  };
  mk.forEach((r) => attach(r, 'mk'));
  fm.forEach((r) => attach(r, 'fm'));
  // durum/skor önceliği: ESPN > Maçkolik > FotMob (canlı dakika en güncel olan)
  for (const o of out) {
    const src = o.espn ? { state: o.espn.status.state, detail: o.espn.status.state === 'in' ? o.espn.status.clock || o.espn.status.detail : o.espn.status.detail, score: o.espn.status.state === 'pre' ? null : { h: o.espn.home.score ?? 0, a: o.espn.away.score ?? 0 } } : o.mk || o.fm;
    o.state = src.state; o.detail = src.detail; o.score = src.score;
    o.odds = (o.mk && o.mk.odds) || null;
    o.sources = [o.espn && 'ESPN', o.mk && 'Maçkolik', o.fm && 'FotMob'].filter(Boolean);
  }
  return out;
}

const WORLD_MEM = new Map(); // key → kayıt (detay sayfası için)
export function rememberWorld(list) { list.forEach((o) => WORLD_MEM.set(o.key, o)); }
export function getWorld(key) { return WORLD_MEM.get(key) || null; }

// Detay sayfasında tek maçı tazele (yalnızca ilgili kaynak çekilir)
export async function refreshWorld(rec, istYmd) {
  const day = istYmd || new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(rec.kickoff));
  if (rec.mk) {
    const list = await fetchMackolik(day, { force: true });
    const r = list.find((x) => x.id === rec.mk.id);
    if (r) { rec.mk = r; rec.state = r.state; rec.detail = r.detail; rec.score = r.score; if (r.odds) rec.odds = r.odds; }
  } else if (rec.fm) {
    const list = await fetchFotmob(day, { force: true });
    const r = list.find((x) => x.id === rec.fm.id);
    if (r) { rec.fm = r; rec.state = r.state; rec.detail = r.detail; rec.score = r.score; }
  }
  return rec;
}

// Doğrudan bağlantıyla açılırsa: bugün / dün / yarın listelerinde ara
export async function findWorld(key) {
  if (WORLD_MEM.has(key)) return WORLD_MEM.get(key);
  const m = key.match(/^(mk|fm)-(.+)$/);
  if (!m) return null;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
  const shift = (n) => { const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  for (const day of [today, shift(-1), shift(1)]) {
    const list = await (m[1] === 'mk' ? fetchMackolik(day) : fetchFotmob(day)).catch(() => []);
    const r = list.find((x) => x.id === m[2]);
    if (r) { const rec = mergeDay({ [m[1]]: [r] })[0]; rec.key = key; WORLD_MEM.set(key, rec); return rec; }
  }
  return null;
}

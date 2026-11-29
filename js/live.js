// Kahin — canlı maç verisi: ESPN olay akışı (her pas, şut, faul; sahadaki gerçek koordinatlarıyla).
// Koordinatlar olayı yapan takımın hücum yönüne göredir (rakip kale x=100). Ekranda ev sahibi hep sağa hücum eder.

const CORE = 'https://sports.core.api.espn.com/v2/sports/soccer/leagues';

export const TYPE_TR = {
  'Pass': 'Pas', 'Ball touch': 'Top teması', 'Out': 'Top dışarıda', 'Clear': 'Uzaklaştırma', 'Throw In': 'Taç atışı',
  'Aerial': 'Hava topu', 'Free Kick': 'Serbest vuruş', 'Tackle': 'Top kapma', 'Foul': 'Faul', 'Cross': 'Orta',
  'Dispossessed': 'Top kaybı', 'Take On': 'Çalım', 'Attempted tackle': 'Müdahale', 'Blocked Pass': 'Pas engellendi',
  'Goal Kick': 'Kale vuruşu', 'Shot Off Target': 'Auta giden şut', 'Save': 'Kurtarış', 'Shot Blocked': 'Şut engellendi',
  'Shot On Target': 'İsabetli şut', 'Keeper Sweeper': 'Kaleci çıkışı', 'Corner Awarded': 'Korner', 'Corner Kick': 'Korner',
  'Yellow Card': 'Sarı kart', 'Red Card': 'Kırmızı kart', 'Second Yellow Card': 'İkinci sarıdan kırmızı', 'Offside': 'Ofsayt',
  'Substitution': 'Oyuncu değişikliği', 'Kickoff': 'Başlama vuruşu', 'Interception': 'Araya girme', 'Punch': 'Yumruklama',
  'Handball': 'Elle oynama', 'Halftime': 'Devre arası', 'Start 2nd Half': 'İkinci yarı başladı', 'Penalty - Scored': 'Penaltı golü',
  'Penalty - Missed': 'Penaltı kaçtı', 'Penalty - Saved': 'Penaltı kurtarıldı', 'Goal': 'GOL', 'Own Goal': 'Kendi kalesine gol',
  'Drop of Ball': 'Hakem atışı', 'Start Delay': 'Oyun durdu', 'End Delay': 'Oyun devam ediyor', 'End Regular Time': 'Maç sona erdi',
  'Full Time': 'Maç sona erdi', 'Keeper Pickup': 'Kaleci topu aldı', 'Claim': 'Kaleci topu aldı', 'Smother': 'Kaleci kapattı',
  'Chance Missed': 'Pozisyon kaçtı', 'Assists Shot': 'Şut pası', 'Penalty Won': 'Penaltı kazanıldı', 'Penalty Conceded': 'Penaltıya sebep oldu',
  'Error': 'Hata', 'Good Skill': 'Beceri', 'Shield Ball Opp': 'Topu korudu', 'Contentious Decision': 'Tartışmalı karar',
  'Video Assistant Referee': 'VAR incelemesi', 'Start Extra Time': 'Uzatma başladı',
  'Temp Save': 'Kurtarış', 'Blocked Shot': 'Şut engellendi', 'Post': 'Direk', 'Hit Woodwork': 'Direk', 'Missed Shot': 'Auta giden şut',
  'Goalkeeper Save': 'Kurtarış', 'Dangerous Play': 'Tehlikeli oyun', 'Unsporting Behaviour': 'Sportmenliğe aykırı', 'Injury': 'Sakatlık',
  'Delay Over': 'Oyun devam ediyor', 'End Half': 'Devre sonu', 'End Game': 'Maç sona erdi', 'Corner': 'Korner', 'Penalty Awarded': 'Penaltı',
};

function normalize(x, homeId) {
  const typeText = (x.type && x.type.text) || '';
  const m = x.team && x.team.$ref && x.team.$ref.match(/teams\/(\d+)/);
  const teamId = m ? m[1] : null;
  const isHome = teamId === homeId;
  const has = typeof x.fieldPositionX === 'number';
  const flip = (v) => (isHome ? v : 100 - v);
  const p = {
    id: x.id, type: typeText, typeKey: (x.type && x.type.type) || '', teamId, home: teamId ? isHome : null,
    period: (x.period && x.period.number) || 1, sec: (x.clock && x.clock.value) || 0, minute: (x.clock && x.clock.displayValue) || '',
    goal: !!x.scoringPlay, ownGoal: !!x.ownGoal, red: !!x.redCard || /red card/i.test(typeText), yellow: !!x.yellowCard && !/red/i.test(typeText),
    hs: x.homeScore, as: x.awayScore,
    wall: x.wallclock ? Date.parse(x.wallclock) : null, // olayın gerçek saati (canlı tempo için)
    player: (x.shortText || '').replace(typeText, '').trim(),
    jersey: x.participants && x.participants[0] && x.participants[0].jersey,
    text: x.text || '',
  };
  if (has) {
    // ekran koordinatı: ev sahibi sağa hücum eder; y ekranda yukarıdan aşağı
    p.x = flip(x.fieldPositionX); p.y = flip(x.fieldPositionY);
    if (typeof x.fieldPosition2X === 'number') { p.x2 = flip(x.fieldPosition2X); p.y2 = flip(x.fieldPosition2Y); }
  }
  // Şut: "Shot ...", penaltı vuruşları ve goller ("Goal Kick" kale vuruşu ve "Assists Shot" şut pası hariç)
  p.shot = (/^shot|^penalty - (scored|missed|saved)|^goal$|^own goal/i.test(typeText) || p.goal) && !/assists|goal kick/i.test(typeText);
  return p;
}

export class LiveFeed {
  constructor(slug, id, homeId) {
    this.slug = slug; this.id = id; this.homeId = homeId;
    this.plays = []; this.seen = new Set(); this.count = 0;
  }
  url(q) { return `${CORE}/${this.slug}/events/${this.id}/competitions/${this.id}/plays?${q}`; }
  async fetchJSON(u) {
    // no-cache: sunucunun 'stale-while-revalidate' izniyle eski yanıt gelmesin, her yoklamada tazelensin
    const r = await fetch(u, { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  add(items) {
    const fresh = [];
    for (const it of items || []) {
      if (this.seen.has(it.id)) continue;
      this.seen.add(it.id);
      const p = normalize(it, this.homeId);
      this.plays.push(p); fresh.push(p);
    }
    const ord = (p) => p.period * 1e5 + p.sec;
    this.plays.sort((a, b) => ord(a) - ord(b) || Number(a.id) - Number(b.id));
    fresh.sort((a, b) => ord(a) - ord(b) || Number(a.id) - Number(b.id));
    return fresh;
  }
  // İlk yükleme: tüm olaylar (tek istek, sıkıştırılmış ~50–150 KB)
  async loadAll() {
    const j = await this.fetchJSON(this.url('limit=1000'));
    this.count = j.count || 0;
    let fresh = this.add(j.items);
    if (j.pageCount > 1) {
      for (let pg = 2; pg <= j.pageCount; pg++) fresh = fresh.concat(this.add((await this.fetchJSON(this.url(`limit=1000&page=${pg}`))).items));
    }
    return fresh;
  }
  // Canlı: yalnızca son sayfa(lar) — her yoklamada ~5–10 KB
  async poll() {
    const size = 100;
    const page = Math.floor(Math.max(0, this.count - 1) / size) + 1;
    const j = await this.fetchJSON(this.url(`limit=${size}&page=${page}`));
    let fresh = this.add(j.items);
    this.count = j.count || this.count;
    if (j.pageCount > page) {
      const k = await this.fetchJSON(this.url(`limit=${size}&page=${page + 1}`));
      fresh = fresh.concat(this.add(k.items));
    }
    return fresh;
  }
}

// ---------- olay verisinden canlı istatistik ----------
export function liveStats(plays) {
  const s = { h: blank(), a: blank() };
  for (const p of plays) {
    if (p.home == null) continue;
    const t = p.home ? s.h : s.a;
    if (p.type === 'Pass') t.passes++;
    if (p.shot) { t.shots++; if (/on target|scored|^goal/i.test(p.type) || p.goal) t.onTarget++; }
    if (/corner/i.test(p.type)) t.corners++;
    if (p.type === 'Foul') t.fouls++;
    if (p.type === 'Offside') t.offsides++;
    if (p.yellow) t.yellow++;
    if (p.red) t.red++;
    if (p.type === 'Save') t.saves++;
    if (p.x != null && p.x2 != null && p.type === 'Pass') { if (p.home ? p.x2 > 66.6 : p.x2 < 33.3) t.finalThird++; }
  }
  const tot = s.h.passes + s.a.passes;
  s.h.poss = tot ? s.h.passes / tot : 0.5; s.a.poss = 1 - s.h.poss;
  const last = [...plays].reverse().find((p) => p.hs != null);
  s.score = last ? { h: last.hs, a: last.as } : { h: 0, a: 0 };
  return s;
}
const blank = () => ({ passes: 0, shots: 0, onTarget: 0, corners: 0, fouls: 0, offsides: 0, yellow: 0, red: 0, saves: 0, finalThird: 0, poss: 0.5 });

// Baskı grafiği: 3 dakikalık dilimlerde hücum üçte birlik bölgedeki olaylar (şutlar 3 kat)
export function momentum(plays, bucketMin = 3) {
  const buckets = new Map();
  for (const p of plays) {
    if (p.home == null || p.x == null) continue;
    const min = Math.floor(p.sec / 60);
    const b = Math.floor(min / bucketMin);
    if (!buckets.has(b)) buckets.set(b, { h: 0, a: 0 });
    const w = p.shot ? 3 : p.goal ? 6 : 1;
    if (p.home && p.x > 66.6) buckets.get(b).h += w;
    if (!p.home && p.x < 33.3) buckets.get(b).a += w;
  }
  const maxB = Math.max(0, ...buckets.keys());
  return Array.from({ length: maxB + 1 }, (_, i) => ({ min: i * bucketMin, ...(buckets.get(i) || { h: 0, a: 0 }) }));
}

// ---------- canlı olasılık: kalan süre simülasyonu ----------
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function inPlay({ lh, la, minute, score, redH = 0, redA = 0, n = 5000, seed = 7 }) {
  // Kalan süre oranı (normal süre ~95 dk varsayımı); kırmızı kart: eksik takım hücumu ×0,7, rakibi ×1,25 (tahmini etki)
  const rem = Math.max(0, (95 - minute) / 95);
  let rh = lh * rem, ra = la * rem;
  for (let i = 0; i < redH; i++) { rh *= 0.7; ra *= 1.25; }
  for (let i = 0; i < redA; i++) { ra *= 0.7; rh *= 1.25; }
  const rnd = mulberry32(seed);
  const pois = (l) => { const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= rnd(); } while (p > L); return k - 1; };
  let h = 0, d = 0, a = 0, nextH = 0, nextA = 0, none = 0;
  const finals = new Map();
  for (let i = 0; i < n; i++) {
    const gh = pois(rh), ga = pois(ra);
    const fh = score.h + gh, fa = score.a + ga;
    if (fh > fa) h++; else if (fh === fa) d++; else a++;
    if (gh + ga === 0) none++;
    else if (rnd() < rh / (rh + ra)) nextH++; else nextA++;
    const k = fh + '-' + fa; finals.set(k, (finals.get(k) || 0) + 1);
  }
  const top = [...finals.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, c]) => ({ score: k, p: c / n }));
  return { home: h / n, draw: d / n, away: a / n, nextH: nextH / n, nextA: nextA / n, none: none / n, remH: rh, remA: ra, top, n };
}

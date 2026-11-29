// Kahin — FotMob maç analizi (baskı grafiği, şut haritası, xG ve istatistikler).
// Veri, GitHub Actions'ta çalışan Kahin toplayıcısının ~90 sn'de bir güncellediği dosyalardan okunur:
//   https://raw.githubusercontent.com/tuqitk-lgtm/kahin-proxy/data/m/<fotmobId>.json
import { fetchFotmob, sameMatch } from './world.js';
import { esc, pct, dec } from './ui.js';

const RAW = 'https://raw.githubusercontent.com/tuqitk-lgtm/kahin-proxy/data';

// ESPN / Maçkolik maçı için FotMob kimliğini bul (aynı gün listesinde ad + saat eşleştirmesi)
export async function findFotmobId({ home, away, kickoff }) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(kickoff));
  const list = await fetchFotmob(day).catch(() => []);
  const hit = list.find((r) => sameMatch({ home, away, kickoff }, r));
  return hit ? hit.id : null;
}

export async function getFmDetail(id) {
  if (!id) return null;
  try {
    // ?t= ile CDN önbelleği atlanır; toplayıcı dosyayı ~90 sn'de bir yeniler
    const r = await fetch(`${RAW}/m/${id}.json?t=${Math.floor(Date.now() / 30000)}`, { cache: 'no-cache' });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

const statVal = (st, key) => { const s = (st || []).find((x) => x.key === key); return s ? [s.home, s.away] : null; };

// Baskı grafiği: dakika başına -100..100 (pozitif = ev sahibi baskısı)
export function momentumCard(d, homeName, awayName) {
  const m = d.momentum || [];
  if (m.length < 3) return '';
  const W = 330, H = 130, mid = H / 2, maxMin = Math.max(90, ...m.map((x) => x[0]));
  const X = (min) => 4 + (min / maxMin) * (W - 8), Y = (v) => mid - (v / 100) * (mid - 8);
  let up = `M${X(m[0][0])},${mid}`, down = `M${X(m[0][0])},${mid}`;
  for (const [min, v] of m) { up += ` L${X(min)},${v > 0 ? Y(v) : mid}`; down += ` L${X(min)},${v < 0 ? Y(v) : mid}`; }
  up += ` L${X(m[m.length - 1][0])},${mid} Z`; down += ` L${X(m[m.length - 1][0])},${mid} Z`;
  const goals = (d.events || []).filter((e) => e.type === 'Goal').map((e) => `<text x="${X(e.time || 0)}" y="${e.isHome ? 12 : H - 3}" font-size="11" text-anchor="middle">⚽</text>`).join('');
  return `<div class="card"><h3>Baskı Grafiği <span class="hint">FotMob · dakika dakika</span></h3>
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:130px">
      <line x1="0" y1="${mid}" x2="${W}" y2="${mid}" stroke="var(--stroke2)"/>
      <line x1="${X(45)}" y1="4" x2="${X(45)}" y2="${H - 4}" stroke="rgba(255,255,255,.15)" stroke-dasharray="3 3"/>
      <path d="${up}" fill="rgba(34,225,161,.55)" stroke="var(--home)" stroke-width="1"/>
      <path d="${down}" fill="rgba(25,182,255,.55)" stroke="var(--away)" stroke-width="1"/>${goals}
      <text x="${X(45) + 3}" y="${H - 4}" fill="var(--muted)" font-size="8.5" font-weight="700">İY</text></svg>
    <div class="legend"><span><i style="background:var(--home)"></i>${esc(homeName)} baskısı</span><span><i style="background:var(--away)"></i>${esc(awayName)} baskısı</span></div></div>`;
}

// Şut haritası: gerçek şut konumları (FotMob: 105×68 m saha), daire büyüklüğü = xG
export function shotmapCard(d, homeName, awayName) {
  const shots = d.shots || [];
  if (!shots.length) return '';
  const homeId = d.teams && d.teams[0] && d.teams[0].id;
  const W = 330, H = Math.round(W * 68 / 105), px = (x) => (x / 105) * W, py = (y) => (y / 68) * H;
  let dots = '';
  let xgH = 0, xgA = 0, nH = 0, nA = 0;
  for (const s of shots) {
    const home = s.teamId === homeId;
    if (home) { xgH += s.xg || 0; nH++; } else { xgA += s.xg || 0; nA++; }
    // FotMob koordinatları şutu atan takımın hücum yönüne göre; ev sahibini sağa, deplasmanı sola çevir
    const x = home ? s.x : 105 - s.x, y = home ? s.y : 68 - s.y;
    const r = 3 + Math.sqrt(s.xg || 0.02) * 11;
    const goal = s.type === 'Goal';
    const col = home ? '34,225,161' : '25,182,255';
    dots += `<circle cx="${px(x).toFixed(1)}" cy="${py(y).toFixed(1)}" r="${r.toFixed(1)}" fill="rgba(${col},${goal ? 0.95 : s.onTarget ? 0.55 : 0.18})" stroke="${goal ? '#ffcd56' : `rgba(${col},.9)`}" stroke-width="${goal ? 2 : 1}"><title>${esc(s.player || '')} ${s.min}' · xG ${dec(s.xg || 0)}${goal ? ' · GOL' : s.onTarget ? ' · isabetli' : ''}</title></circle>`;
  }
  const pitch = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="#0e3a2a" stroke="rgba(255,255,255,.25)"/>
    <line x1="${W / 2}" y1="1" x2="${W / 2}" y2="${H - 1}" stroke="rgba(255,255,255,.25)"/><circle cx="${W / 2}" cy="${H / 2}" r="${px(9.15)}" fill="none" stroke="rgba(255,255,255,.25)"/>
    <rect x="1" y="${py(13.84)}" width="${px(16.5)}" height="${py(40.32)}" fill="none" stroke="rgba(255,255,255,.25)"/>
    <rect x="${W - 1 - px(16.5)}" y="${py(13.84)}" width="${px(16.5)}" height="${py(40.32)}" fill="none" stroke="rgba(255,255,255,.25)"/>`;
  const xg = statVal(d.stats, 'expected_goals');
  return `<div class="card"><h3>Şut Haritası <span class="hint">FotMob · daire = gol beklentisi (xG)</span></h3>
    <svg viewBox="0 0 ${W} ${H}" style="width:100%">${pitch}${dots}</svg>
    <div class="grid2" style="margin-top:10px">
      <div class="tile"><div class="k">${esc(homeName)} → </div><div class="v">${nH} şut</div><div class="s">xG ${dec(xg ? xg[0] : xgH)}</div></div>
      <div class="tile"><div class="k">← ${esc(awayName)}</div><div class="v">${nA} şut</div><div class="s">xG ${dec(xg ? xg[1] : xgA)}</div></div></div>
    <div class="legend"><span><i style="background:#ffcd56"></i>Gol</span><span><i style="background:rgba(255,255,255,.55)"></i>İsabetli</span><span><i style="background:rgba(255,255,255,.18)"></i>İsabetsiz / bloke</span></div></div>`;
}

const STAT_TR = {
  BallPossesion: 'Topla oynama', expected_goals: 'Gol beklentisi (xG)', total_shots: 'Toplam şut', ShotsOnTarget: 'İsabetli şut', big_chance: 'Net pozisyon',
  big_chance_missed_title: 'Kaçan net pozisyon', accurate_passes: 'İsabetli pas', fouls: 'Faul', corners: 'Korner', Offsides: 'Ofsayt',
  yellow_cards: 'Sarı kart', red_cards: 'Kırmızı kart', expected_goals_on_target: 'İsabetli şut xG', touches_opp_box: 'Rakip cezada topla temas', keeper_saves: 'Kurtarış',
};
export function statsCard(d) {
  const rows = (d.stats || []).filter((s) => STAT_TR[s.key]).slice(0, 14);
  if (!rows.length) return '';
  const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  return `<div class="card"><h3>Detaylı İstatistik <span class="hint">FotMob</span></h3>${rows.map((s) => {
    const a = num(s.home), b = num(s.away), tot = a + b || 1;
    return `<div class="lstat"><b>${esc(String(s.home).split(' ')[0])}</b><div class="lsb"><i class="h" style="width:${(a / tot) * 100}%"></i><i class="a" style="width:${(b / tot) * 100}%"></i></div><b>${esc(String(s.away).split(' ')[0])}</b><span>${esc(STAT_TR[s.key])}</span></div>`;
  }).join('')}</div>`;
}

export function fmBlock(d, homeName, awayName) {
  if (!d) return '';
  const age = Math.round((Date.now() - (d.updatedAt || 0)) / 1000);
  return momentumCard(d, homeName, awayName) + shotmapCard(d, homeName, awayName) + statsCard(d) +
    `<div class="foot" style="margin-top:2px">FotMob verisi · ${age < 120 ? age + ' sn' : Math.round(age / 60) + ' dk'} önce güncellendi (Kahin toplayıcısı ~90 sn'de bir yeniler)</div>`;
}

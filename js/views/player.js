// Kahin — oyuncu profili (ESPN)
import { getPlayer, ulkeTR } from '../takim.js';
import { esc, icon, skeletonCards } from '../ui.js';

let el, alive = false;
const POS = { Goalkeeper: 'Kaleci', Defender: 'Defans', Midfielder: 'Orta saha', Forward: 'Forvet' };
const STAT_TR = { 'Starts-Substitute Appearances': 'İlk 11 (yedekten)', 'Total Goals': 'Gol', Assists: 'Asist', Shots: 'Şut', 'Shots On Target': 'İsabetli şut', Saves: 'Kurtarış', 'Goals Conceded': 'Yenen gol', 'Clean Sheet': 'Gol yemediği maç', 'Yellow Cards': 'Sarı kart', 'Red Cards': 'Kırmızı kart', 'Fouls Committed': 'Yaptığı faul' };
const boy = (h) => { const m = String(h || '').match(/(\d+)'\s*(\d+)/); return m ? Math.round((+m[1] * 12 + +m[2]) * 2.54) + ' cm' : ''; };
const kilo = (w) => { const m = String(w || '').match(/(\d+)/); return m ? Math.round(+m[1] * 0.4536) + ' kg' : ''; };

export function mount(element, p) {
  el = element; alive = true;
  el.innerHTML = `<div class="navbar"><button class="iconbtn" id="p-back" aria-label="Geri">${icon.back}</button><div class="t" id="p-title">Oyuncu</div><span style="width:40px"></span></div><div id="p-body">${skeletonCards(2)}</div>`;
  el.querySelector('#p-back').addEventListener('click', () => window.kahinBack());
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-pteam]');
    if (t) location.hash = `#/t/${encodeURIComponent(t.dataset.pslug)}/${t.dataset.pteam}`;
  });
  load(p.id);
}
export function destroy() { alive = false; }

async function load(id) {
  let a;
  try { a = await getPlayer(id); } catch { if (alive) el.querySelector('#p-body').innerHTML = `<div class="err">Oyuncu bilgisi alınamadı.</div>`; return; }
  if (!alive) return;
  el.querySelector('#p-title').innerHTML = `${esc(a.name)}<small>${esc(a.team ? a.team.name : '')}</small>`;
  const row = (k, v) => (v ? `<tr><td class="dim">${k}</td><td style="text-align:right">${v}</td></tr>` : '');
  const dob = a.dob ? a.dob.split('/').map((x) => x.padStart(2, '0')).join('.') : '';
  el.querySelector('#p-body').innerHTML = `<div class="hero"><div class="tm" style="align-items:center">
      <div class="mono" style="width:76px;height:76px;border-radius:50%;display:grid;place-items:center;font-size:28px;font-weight:850;background:var(--card2);border:1px solid var(--stroke2)">${esc(a.jersey || '?')}</div>
      <div class="n" style="font-size:21px">${esc(a.full)}</div>
      <div class="rec" style="font-size:13px">${esc(POS[a.pos] || a.pos)}${a.team ? ` · <b style="color:var(--text)">${esc(a.team.name)}</b>` : ''}</div></div></div>
    <div class="card"><h3>Profil</h3><table class="tbl">
      ${row('Yaş', a.age ? `${a.age}${dob ? ` <small class="dim">(${esc(dob)})</small>` : ''}` : '')}
      ${row('Uyruk', esc(ulkeTR(a.nat)))}${row('Mevki', esc(POS[a.pos] || a.pos))}${row('Forma no', esc(a.jersey))}
      ${row('Boy', boy(a.height))}${row('Kilo', kilo(a.weight))}
      ${a.team && a.team.slug ? row('Takım', `<a href="#" data-pteam="${esc(a.team.id)}" data-pslug="${esc(a.team.slug)}" onclick="return false">${esc(a.team.name)} ›</a>`) : row('Takım', esc(a.team ? a.team.name : ''))}
    </table></div>
    ${a.stats.length ? `<div class="card"><h3>Sezon istatistikleri <span class="hint">${esc(a.statsTitle.replace(/ Stats$/, ''))}</span></h3><div class="grid2">${a.stats.map((s) => `<div class="tile"><div class="k">${esc(STAT_TR[s.label] || s.label)}</div><div class="v">${esc(s.value)}</div></div>`).join('')}</div></div>` : ''}
    <div class="foot">Kaynak: ESPN</div>`;
}

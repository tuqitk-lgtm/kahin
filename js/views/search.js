// Kahin — arama: takımlar, oyuncular, ligler ve bugünün maçları (yazdıkça sonuç)
import { LEAGUES } from '../config.js';
import { aramaYap } from '../takim.js';
import { fetchMackolik, norm } from '../world.js';
import { getStandings } from '../api.js';
import { esc, icon, logoImg, fmtTime, todayIst } from '../ui.js';

let el, alive = false, timer = null, token = 0;
const SON = 'kahin:aramalar';
const sonAramalar = () => { try { return JSON.parse(localStorage.getItem(SON) || '[]'); } catch { return []; } };
const sade = (s) => String(s || '').replace(/ı/g, 'i').replace(/İ/g, 'I').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function mount(element) {
  el = element; alive = true;
  el.innerHTML = `<div class="navbar"><button class="iconbtn" id="s-back" aria-label="Geri">${icon.back}</button><div class="t">Ara</div><span style="width:40px"></span></div>
    <div class="srch"><span>🔍</span><input id="s-q" type="search" placeholder="Takım, oyuncu veya lig ara" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
    <div id="s-res"></div>`;
  el.querySelector('#s-back').addEventListener('click', () => window.kahinBack());
  const inp = el.querySelector('#s-q');
  inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => ara(inp.value), 280); });
  el.addEventListener('click', onClick);
  bos();
  setTimeout(() => inp.focus(), 350);
}
export function destroy() { alive = false; clearTimeout(timer); }

function onClick(e) {
  const r = e.target.closest('[data-go]');
  if (!r) return;
  const q = el.querySelector('#s-q').value.trim();
  if (q.length >= 2) { const L = [q, ...sonAramalar().filter((x) => x !== q)].slice(0, 8); localStorage.setItem(SON, JSON.stringify(L)); }
  if (r.dataset.go.startsWith('q:')) { el.querySelector('#s-q').value = r.dataset.go.slice(2); ara(r.dataset.go.slice(2)); return; }
  location.hash = r.dataset.go;
}

function bos() {
  const L = sonAramalar();
  el.querySelector('#s-res').innerHTML = (L.length ? `<div class="list-h">Son aramalar</div><div class="list">${L.map((q) => `<div class="li" data-go="q:${esc(q)}" role="button"><div class="l"><b>🕘 ${esc(q)}</b></div></div>`).join('')}</div>` : '')
    + `<div class="list-h">Popüler</div><div class="list">${['Galatasaray', 'Fenerbahçe', 'Beşiktaş', 'Trabzonspor', 'Real Madrid', 'Barcelona'].map((q) => `<div class="li" data-go="q:${q}" role="button"><div class="l"><b>${q}</b></div><span style="color:var(--muted)">›</span></div>`).join('')}</div>`;
}

// Türkçe adla da bulunsun: ESPN yalnızca İngilizce ad tanıdığı için yerel lig takımlarında da ara
async function yerelTakimlar(q) {
  const s = sade(q);
  const out = [];
  for (const slug of ['tur.1', 'tur.2']) {
    try {
      const st = await getStandings(slug);
      for (const g of st.groups) for (const e of g.entries) if (sade(e.team.name).includes(s)) out.push({ id: e.team.id, name: e.team.name, lig: slug === 'tur.1' ? 'Süper Lig' : '1. Lig', slug, logo: e.team.logo });
    } catch { /* yoksa atla */ }
  }
  return out;
}

async function ara(q) {
  const t = ++token;
  const box = el.querySelector('#s-res');
  q = q.trim();
  if (q.length < 2) { bos(); return; }
  box.innerHTML = `<div class="card"><p class="p-txt" style="margin:0">Aranıyor…</p></div>`;
  const s = sade(q);
  const [espn, yerel, mk] = await Promise.all([
    aramaYap(q).catch(() => null),
    yerelTakimlar(q),
    fetchMackolik(todayIst()).catch(() => []),
  ]);
  if (!alive || t !== token) return;
  const takimlar = [...yerel];
  for (const x of (espn && espn.takimlar) || []) if (!takimlar.some((y) => y.id === x.id) && x.slug) takimlar.push(x);
  const ligler = LEAGUES.filter((l) => sade(l.name).includes(s) || sade(l.country).includes(s)).slice(0, 6);
  const qn = norm(q).join(' ');
  const maclar = (mk || []).filter((m) => qn && (norm(m.home).join(' ').includes(qn) || norm(m.away).join(' ').includes(qn))).slice(0, 8);
  const oyuncular = (espn && espn.oyuncular) || [];
  let out = '';
  if (takimlar.length) out += `<div class="list-h">Takımlar</div><div class="list">${takimlar.slice(0, 10).map((x) => `<div class="li" data-go="#/t/${encodeURIComponent(x.slug)}/${esc(x.id)}" role="button">${logoImg(x.logo || `https://a.espncdn.com/i/teamlogos/soccer/500/${x.id}.png`, 'logo', x.name, 64)}<div class="l"><b>${esc(x.name)}</b><small>${esc(x.lig)}</small></div><span style="color:var(--muted)">›</span></div>`).join('')}</div>`;
  if (maclar.length) out += `<div class="list-h">Bugünün maçları</div><div class="list">${maclar.map((m) => `<div class="li" data-go="#/w/${encodeURIComponent('mk-' + m.id)}" role="button"><div class="l"><b>${esc(m.home)} – ${esc(m.away)}</b><small>${m.state === 'in' ? '● ' + esc(m.detail) : m.state === 'post' ? 'MS ' + (m.score ? m.score.h + '-' + m.score.a : '') : esc(fmtTime(m.kickoff))} · ${esc(m.league)}</small></div>${m.score && m.state !== 'pre' ? `<b>${m.score.h}-${m.score.a}</b>` : ''}</div>`).join('')}</div>`;
  if (oyuncular.length) out += `<div class="list-h">Oyuncular</div><div class="list">${oyuncular.slice(0, 10).map((x) => `<div class="li" data-go="#/p/${esc(x.id)}" role="button"><div class="mono" style="width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:var(--card2);font-size:13px">👤</div><div class="l"><b>${esc(x.name)}</b><small>${esc(x.takim)}</small></div><span style="color:var(--muted)">›</span></div>`).join('')}</div>`;
  if (ligler.length) out += `<div class="list-h">Ligler</div><div class="list">${ligler.map((l) => `<div class="li" data-go="#/table/${l.slug}" role="button"><div class="l"><b>${l.flag} ${esc(l.name)}</b><small>${esc(l.country)} · puan durumu</small></div><span style="color:var(--muted)">›</span></div>`).join('')}</div>`;
  if (!out) out = `<div class="card"><p class="p-txt" style="margin:0">“${esc(q)}” için sonuç bulunamadı. Oyuncu ararken soyadını dene (ör. “Icardi”).</p></div>`;
  if (!espn) out += `<div class="disc" style="font-size:11.5px;color:var(--muted);margin-top:8px">Oyuncu araması şu an yapılamadı; bağlantını kontrol et.</div>`;
  box.innerHTML = out;
}

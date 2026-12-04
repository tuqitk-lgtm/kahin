// Kahin — Puan durumu + Kahin güç sıralaması
import { LEAGUES, leagueBySlug } from '../config.js';
import { getStandings } from '../api.js';
import { getRatings, peekRatings } from '../engine.js';
import { esc, logoImg, skeletonCards, settings, dec, icon } from '../ui.js';

let root, slug = 'tur.1', mode = 'table', token = 0;

export function mount(el) {
  root = el;
  slug = pendingSlug || settings.favorites.find((s) => !leagueBySlug(s).cup) || 'tur.1';
  root.innerHTML = `<div class="largetitle"><div><div class="sub">Lig tabloları · takıma dokun</div><h1>Puan Durumu</h1></div><button class="iconbtn" id="t-search" aria-label="Ara">${icon.search}</button></div>
    <div class="chips" id="t-chips"></div>
    <div class="segc" id="t-mode" style="margin:12px 0 4px"><button data-mode="table">Puan Tablosu</button><button data-mode="power">Kahin Güç Endeksi</button></div>
    <div id="t-body"></div>`;
  root.addEventListener('click', (e) => {
    if (e.target.closest('#t-search')) { location.hash = '#/ara'; return; }
    const tm = e.target.closest('[data-team]');
    if (tm) { location.hash = `#/t/${encodeURIComponent(slug)}/${tm.dataset.team}`; return; }
    const c = e.target.closest('[data-league]');
    if (c) { slug = c.dataset.league; render(); return; }
    const m = e.target.closest('[data-mode]');
    if (m) { mode = m.dataset.mode; render(); }
  });
  render();
}

let pendingSlug = null;
export function setLeague(s) { slug = s; pendingSlug = s; if (root) render(); }

function render() {
  const leagues = LEAGUES.filter((l) => !l.cup || l.slug === 'uefa.champions');
  root.querySelector('#t-chips').innerHTML = leagues.map((l) => `<button class="chip ${l.slug === slug ? 'on' : ''}" data-league="${l.slug}">${l.flag} ${esc(l.name)}</button>`).join('');
  root.querySelectorAll('#t-mode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  if (mode === 'table') renderTable(); else renderPower();
}

async function renderTable() {
  const t = ++token;
  const body = root.querySelector('#t-body');
  body.innerHTML = skeletonCards(3);
  try {
    const st = await getStandings(slug);
    if (t !== token) return;
    if (!st.groups.length || !st.groups.some((g) => g.entries.length)) { body.innerHTML = `<div class="card"><p class="p-txt">Bu lig için puan durumu henüz yok.</p></div>`; return; }
    body.innerHTML = st.groups.filter((g) => g.entries.length).map((g) => `<div class="card tight">${st.groups.length > 1 ? `<h3>${esc(g.name)}</h3>` : ''}
      <table class="stable"><tr><th>#</th><th style="text-align:left">Takım</th><th>O</th><th>G</th><th>B</th><th>M</th><th>AV</th><th>P</th></tr>
      ${g.entries.map((e) => `<tr data-team="${esc(e.team.id)}" style="cursor:pointer"><td class="rk">${e.note ? `<i style="background:${esc(e.note.color)}"></i>` : ''}${e.rank}</td><td class="tm"><div>${logoImg(e.team.logo, 'logo', e.team.name)}<span>${esc(e.team.short)}</span></div></td>
        <td class="dim">${e.gp}</td><td>${e.w}</td><td>${e.d}</td><td>${e.l}</td><td class="dim">${e.gd > 0 ? '+' : ''}${e.gd}</td><td class="pts">${e.pts}</td></tr>`).join('')}</table>
      ${legend(g)}</div>`).join('') + `<div class="foot">${esc(st.season ? st.season.name : '')} · Kaynak: ESPN</div>`;
  } catch (e) {
    if (t === token) body.innerHTML = `<div class="err">Puan durumu alınamadı. Bağlantını kontrol et.</div>`;
  }
}

function legend(g) {
  const notes = [...new Map(g.entries.filter((e) => e.note).map((e) => [e.note.text, e.note.color])).entries()];
  if (!notes.length) return '';
  return `<div class="legend" style="flex-wrap:wrap">${notes.map(([t, c]) => `<span><i style="background:${esc(c)}"></i>${esc(t)}</span>`).join('')}</div>`;
}

async function renderPower() {
  const t = ++token;
  const body = root.querySelector('#t-body');
  const cached = peekRatings(slug);
  body.innerHTML = cached ? '' : `<div class="card"><p class="p-txt">Ligin bu ve geçen sezonki tüm maçları toplanıyor… <b id="t-prog">0%</b></p><div class="bar"><i id="t-bar" style="width:0%"></i></div></div>`;
  try {
    const r = await getRatings(slug, (p) => { const b = root.querySelector('#t-bar'), q = root.querySelector('#t-prog'); if (b) b.style.width = p * 100 + '%'; if (q) q.textContent = '%' + Math.round(p * 100); });
    if (t !== token) return;
    const st = await getStandings(slug);
    const teams = new Map(st.groups.flatMap((g) => g.entries.map((e) => [e.team.id, e.team])));
    const mu = (r.muH + r.muA) / 2;
    const rows = [...teams.values()].filter((tm) => tm.id in r.att).map((tm) => {
      const gf = mu * r.att[tm.id], ga = mu * r.def[tm.id];
      return { tm, att: r.att[tm.id], def: r.def[tm.id], net: gf - ga };
    }).sort((a, b) => b.net - a.net);
    const mx = Math.max(...rows.map((x) => Math.abs(x.net)), 0.1);
    body.innerHTML = `<div class="card"><h3>Kahin Güç Endeksi <span class="hint">nötr sahada gol farkı</span></h3>
      ${rows.map((x, i) => `<div class="powrow" data-team="${esc(x.tm.id)}" style="cursor:pointer"><span class="rk">${i + 1}</span>${logoImg(x.tm.logo, 'logo', x.tm.name)}<span class="n">${esc(x.tm.short)}</span>
        <div class="bar"><i style="width:${(Math.abs(x.net) / mx) * 100}%;background:${x.net >= 0 ? 'var(--a1)' : 'var(--red)'}"></i></div><b style="color:${x.net >= 0 ? 'var(--a1)' : 'var(--red)'}">${x.net >= 0 ? '+' : ''}${dec(x.net)}</b></div>`).join('')}
      <div class="disc" style="font-size:11.5px;color:var(--muted);margin-top:10px">${r.n} maçtan, zaman ağırlıklı Poisson modeliyle hesaplandı. Puan tablosundan farklı olarak şansı ve fikstür zorluğunu ayıklar; takımın gerçek gücünü gösterir.</div></div>`;
  } catch (e) {
    if (t === token) body.innerHTML = `<div class="err">Güç endeksi hesaplanamadı: ${esc(e.message)}</div>`;
  }
}

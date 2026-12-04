// Kahin — takım sayfası: genel bilgi (teknik direktör, stadyum, kuruluş), kadro, fikstür, istatistik
import { leagueBySlug } from '../config.js';
import { getStandings } from '../api.js';
import { getTeamInfo, getFixtures, getSquad, getClubWiki, ulkeTR } from '../takim.js';
import { takimVar, takimDegistir } from '../bildirim.js';
import { esc, icon, logoImg, fmtTime, fmtDate, toast, skeletonCards, dec } from '../ui.js';

let el, p, info = null, tab = 'genel', alive = false, squad = null, fixtures = null, wiki, standing = null;

export function mount(element, params) {
  el = element; p = params; alive = true; info = null; squad = null; fixtures = null; wiki = undefined; standing = null; tab = 'genel';
  const L = leagueBySlug(p.slug);
  el.innerHTML = `<div class="navbar"><button class="iconbtn" id="t-back" aria-label="Geri">${icon.back}</button><div class="t" id="t-title">${L.flag} ${esc(L.name)}<small>Takım</small></div><button class="iconbtn" id="t-fav" aria-label="Favori">☆</button></div>
    <div id="t-hero"><div class="hero" style="min-height:150px"></div></div>
    <div class="seg" id="t-seg">${[['genel', 'Genel'], ['kadro', 'Kadro'], ['fikstur', 'Fikstür'], ['istat', 'İstatistik']].map(([k, t]) => `<button data-ttab="${k}" class="${k === tab ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div id="t-body">${skeletonCards(2)}</div>`;
  el.querySelector('#t-back').addEventListener('click', () => window.kahinBack());
  el.addEventListener('click', onClick);
  load();
}
export function destroy() { alive = false; }

async function load() {
  try {
    info = await getTeamInfo(p.slug, p.id);
  } catch (e) {
    if (alive) el.querySelector('#t-body').innerHTML = `<div class="err">Takım bilgisi alınamadı. Bağlantını kontrol et.</div>`;
    return;
  }
  if (!alive) return;
  renderHero(); render();
  getClubWiki(info, p.slug).then((w) => { wiki = w; if (alive && tab === 'genel') render(); }).catch(() => { wiki = null; if (alive && tab === 'genel') render(); });
  getStandings(p.slug).then((st) => { standing = st.groups.flatMap((g) => g.entries).find((e) => e.team.id === String(p.id)) || null; if (alive && (tab === 'genel' || tab === 'istat')) render(); }).catch(() => {});
}

function onClick(e) {
  const t = e.target.closest('[data-ttab]');
  if (t) { tab = t.dataset.ttab; el.querySelectorAll('#t-seg button').forEach((b) => b.classList.toggle('on', b === t)); render(); return; }
  if (e.target.closest('#t-fav') && info) {
    const on = takimDegistir({ id: info.id, name: info.name, logo: info.logo });
    toast(on ? `★ ${info.name} favorilere eklendi — maçları bildirilecek` : `${info.name} favorilerden çıkarıldı`);
    renderHero(); return;
  }
  const pl = e.target.closest('[data-player]');
  if (pl) { location.hash = `#/p/${pl.dataset.player}`; return; }
  const m = e.target.closest('[data-tmatch]');
  if (m) { location.hash = `#/m/${encodeURIComponent(p.slug)}/${m.dataset.tmatch}`; }
}

const sira = (s) => { const m = String(s || '').match(/^(\d+)/); return m ? `${m[1]}. sırada` : ''; };

function renderHero() {
  const fav = takimVar(info.id);
  el.querySelector('#t-fav').textContent = fav ? '★' : '☆';
  el.querySelector('#t-fav').style.color = fav ? '#ffd36b' : '';
  const L = leagueBySlug(p.slug);
  const r = info.rec;
  el.querySelector('#t-hero').innerHTML = `<div class="hero" style="${info.color && info.color !== '#000000' ? `--hc:${info.color}55;` : ''}">
    <div class="tm" style="align-items:center">${logoImg(info.logo, 'logo', info.name, 200)}<div class="n" style="font-size:22px;margin-top:4px">${esc(info.name)}</div>
      <div class="rec" style="font-size:13px">${L.flag} ${esc(L.name)}${sira(info.standing) ? ' · <b style="color:var(--text)">' + sira(info.standing) + '</b>' : ''}</div>
      ${r && r.gp ? `<div class="rec">${r.gp} maç · ${r.w}G ${r.d}B ${r.l}M · ${r.gf}-${r.ga} · <b style="color:var(--a1)">${r.pts} puan</b></div>` : ''}
    </div>
    <div class="favrow"><button class="favb ${fav ? 'on' : ''}" id="t-fav2">${fav ? '★ Favorimde · bildirimler açık' : '☆ Favoriye ekle · maçlarını bildir'}</button></div></div>`;
  el.querySelector('#t-fav2').addEventListener('click', () => el.querySelector('#t-fav').click());
  el.querySelector('#t-title').innerHTML = `${esc(info.name)}<small>${L.flag} ${esc(L.name)}</small>`;
}

async function render() {
  const body = el.querySelector('#t-body');
  if (!info) return;
  if (tab === 'genel') body.innerHTML = genel();
  else if (tab === 'kadro') {
    if (!squad) { body.innerHTML = skeletonCards(3); try { squad = await getSquad(p.slug, p.id); } catch { squad = []; } if (!alive || tab !== 'kadro') return; }
    body.innerHTML = kadro();
  } else if (tab === 'fikstur') {
    if (!fixtures) { body.innerHTML = skeletonCards(3); try { fixtures = await getFixtures(p.slug, p.id); } catch { fixtures = []; } if (!alive || tab !== 'fikstur') return; }
    body.innerHTML = fikstur();
  } else if (tab === 'istat') {
    if (!squad) { body.innerHTML = skeletonCards(2); try { squad = await getSquad(p.slug, p.id); } catch { squad = []; } }
    if (!fixtures) { try { fixtures = await getFixtures(p.slug, p.id); } catch { fixtures = []; } }
    if (!alive || tab !== 'istat') return;
    body.innerHTML = istat();
  }
}

// ---------- GENEL ----------
function genel() {
  const row = (k, v) => (v ? `<tr><td class="dim">${k}</td><td style="text-align:right">${v}</td></tr>` : '');
  let w = '';
  if (wiki === undefined) w = `<div class="card"><h3>Kulüp bilgileri</h3><p class="p-txt" style="margin:0">Teknik direktör ve stadyum bilgisi yükleniyor…</p></div>`;
  else if (!wiki) w = `<div class="card"><h3>Kulüp bilgileri</h3><p class="p-txt" style="margin:0">Bu takım için teknik direktör ve stadyum bilgisi güvenilir biçimde eşleştirilemedi; yanlış bilgi göstermemek için boş bırakıldı.</p></div>`;
  else {
    const yil = (d) => (d ? d.slice(0, 4) : null);
    const tarih = (d) => (d && d.length >= 10 && !d.endsWith('-00') ? fmtDate(d + 'T12:00:00Z') : yil(d));
    w = `<div class="card"><h3>Kulüp bilgileri</h3><table class="tbl">
      ${row('Teknik direktör', wiki.coach ? `<b>${esc(wiki.coach.name)}</b>${wiki.coach.since ? `<br><small class="dim">göreve başlama: ${esc(tarih(wiki.coach.since))}</small>` : ''}` : '–')}
      ${row('Stadyum', wiki.stadium ? `${esc(wiki.stadium.name)}${wiki.stadium.cap ? `<br><small class="dim">${wiki.stadium.cap.toLocaleString('tr-TR')} kişilik</small>` : ''}` : '')}
      ${row('Kuruluş', yil(wiki.founded) ? esc(yil(wiki.founded)) : '')}
      ${row('Şehir', wiki.city ? esc(wiki.city) : '')}
      ${row('Resmi site', wiki.site ? `<a href="${esc(wiki.site)}" target="_blank" rel="noopener">${esc(wiki.site.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a>` : '')}
    </table>
    ${wiki.summary ? `<p class="p-txt" style="margin-top:10px">${esc(wiki.summary)}</p>` : ''}
    <div class="disc" style="font-size:11.5px;color:var(--muted);margin-top:6px">Kulüp bilgileri: Wikidata${wiki.summary ? ' ve Türkçe Vikipedi' : ''} (topluluk tarafından güncellenir; teknik direktör değişikliği birkaç gün gecikmeyle yansıyabilir).${wiki.trUrl ? ` <a href="${esc(wiki.trUrl)}" target="_blank" rel="noopener">Vikipedi’de aç</a>` : ''}</div></div>`;
  }
  let out = w;
  if (standing) {
    out += `<div class="card"><h3>Ligde durum</h3><div class="grid3">
      <div class="tile"><div class="k">Sıra</div><div class="v">${standing.rank}.</div></div>
      <div class="tile"><div class="k">Puan</div><div class="v">${standing.pts}</div></div>
      <div class="tile"><div class="k">Averaj</div><div class="v">${standing.gd > 0 ? '+' : ''}${standing.gd}</div></div></div>
      <p class="p-txt" style="margin:10px 0 0">${standing.gp} maç: ${standing.w} galibiyet, ${standing.d} beraberlik, ${standing.l} mağlubiyet · attığı ${standing.gf}, yediği ${standing.ga}.</p></div>`;
  }
  if (info.next) {
    out += `<div class="card"><h3>Sıradaki maç</h3><div class="lrow" style="grid-template-columns:1fr auto" data-tmatch="${esc(info.next.id)}"><div class="o">${esc(info.next.name)}<small>${esc(fmtDate(info.next.date, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(fmtTime(info.next.date))}</small></div><span style="color:var(--a1);font-weight:750;font-size:13px">Kahin analizi ›</span></div></div>`;
  }
  out += `<div class="foot">Takım, kadro ve fikstür: ESPN · Kulüp bilgileri: Wikidata / Vikipedi</div>`;
  return out;
}

// ---------- KADRO ----------
const GRUP = [['G', 'Kaleciler'], ['D', 'Defans'], ['M', 'Orta saha'], ['F', 'Forvet']];
function kadro() {
  if (!squad || !squad.length) return `<div class="card"><p class="p-txt" style="margin:0">Kadro bilgisi bulunamadı.</p></div>`;
  const grp = (pos) => (pos === 'G' ? 'G' : /^(D|CB|LB|RB)/.test(pos) ? 'D' : /^(M|DM|AM|CM)/.test(pos) ? 'M' : /^(F|ST|CF|W)/.test(pos) ? 'F' : 'M');
  let out = '';
  for (const [g, ad] of GRUP) {
    const L = squad.filter((x) => grp(x.pos) === g).sort((a, b) => (b.starts - a.starts) || ((+a.jersey || 99) - (+b.jersey || 99)));
    if (!L.length) continue;
    out += `<div class="card tight"><h3>${ad} <span class="hint">${L.length}</span></h3>
      <div class="kadro-h"><span>#</span><span>Oyuncu</span><span>Maç</span><span>Gol</span><span>Ast</span></div>
      ${L.map((x) => `<div class="kadro-r" data-player="${esc(x.id)}"><span class="no">${esc(x.jersey || '–')}</span>
        <span class="o">${esc(x.full || x.name)}${x.injured ? ' <i title="Sakat" style="font-style:normal">🩹</i>' : ''}<small>${[ulkeTR(x.nat), x.age ? x.age + ' yaş' : ''].filter(Boolean).map(esc).join(' · ')}</small></span>
        <span>${x.apps || 0}</span><span>${x.goals || 0}</span><span>${x.assists || 0}</span></div>`).join('')}</div>`;
  }
  return out + `<div class="foot">Bu sezon bu ligdeki istatistikler · Kaynak: ESPN · Oyuncuya dokun: profil</div>`;
}

// ---------- FİKSTÜR ----------
function fikstur() {
  if (!fixtures || !fixtures.length) return `<div class="card"><p class="p-txt" style="margin:0">Fikstür bulunamadı.</p></div>`;
  const now = Date.now();
  const gelecek = fixtures.filter((f) => !f.done && Date.parse(f.date) > now - 3 * 3600e3);
  const gecmis = fixtures.filter((f) => f.done).reverse();
  const sonuc = (f) => {
    const biz = f.home.id === String(p.id) ? f.home : f.away, rakip = f.home.id === String(p.id) ? f.away : f.home;
    if (biz.score == null || rakip.score == null) return '';
    return biz.score > rakip.score ? '<i class="pill w">G</i>' : biz.score === rakip.score ? '<i class="pill d">B</i>' : '<i class="pill l">M</i>';
  };
  const satir = (f) => `<div class="lrow" style="grid-template-columns:52px 1fr auto auto" data-tmatch="${esc(f.id)}">
    <span style="font-size:11.5px;color:var(--muted);font-weight:700">${esc(fmtDate(f.date, { day: 'numeric', month: 'short' }))}<br>${f.done ? '' : f.tbd ? 'saat ?' : esc(fmtTime(f.date))}</span>
    <div class="o" style="white-space:normal">${f.home.id === String(p.id) ? `<b>${esc(f.home.name)}</b>` : esc(f.home.name)} – ${f.away.id === String(p.id) ? `<b>${esc(f.away.name)}</b>` : esc(f.away.name)}</div>
    <div class="s">${f.done ? `${f.home.score}-${f.away.score}` : ''}</div><span>${f.done ? sonuc(f) : '›'}</span></div>`;
  let out = '';
  if (gelecek.length) out += `<div class="card"><h3>Gelecek maçlar <span class="hint">${gelecek.length}</span></h3>${gelecek.slice(0, 12).map(satir).join('')}</div>`;
  if (gecmis.length) out += `<div class="card"><h3>Oynanan maçlar <span class="hint">${gecmis.length}</span></h3>${gecmis.map(satir).join('')}</div>`;
  return out + `<div class="foot">${esc(leagueBySlug(p.slug).name)} fikstürü · Kaynak: ESPN · Maça dokun: Kahin analizi</div>`;
}

// ---------- İSTATİSTİK ----------
function istat() {
  const oyn = (fixtures || []).filter((f) => f.done && f.home.score != null);
  const id = String(p.id);
  let ic = { n: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 }, dis = { n: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
  let cs = 0, btts = 0, ust = 0;
  for (const f of oyn) {
    const ev = f.home.id === id, gf = ev ? f.home.score : f.away.score, ga = ev ? f.away.score : f.home.score;
    const o = ev ? ic : dis;
    o.n++; o.gf += gf; o.ga += ga; if (gf > ga) o.w++; else if (gf === ga) o.d++; else o.l++;
    if (ga === 0) cs++; if (gf > 0 && ga > 0) btts++; if (gf + ga > 2.5) ust++;
  }
  const n = oyn.length;
  const yz = (x) => (n ? '%' + Math.round((x / n) * 100) : '–');
  const satir = (ad, o) => `<tr><td class="dim">${ad}</td><td>${o.n}</td><td>${o.w}</td><td>${o.d}</td><td>${o.l}</td><td>${o.gf}-${o.ga}</td></tr>`;
  let out = `<div class="card"><h3>İç saha / Deplasman <span class="hint">${n} maç</span></h3><table class="tbl"><tr><th></th><th>O</th><th>G</th><th>B</th><th>M</th><th>Gol</th></tr>${satir('İç saha', ic)}${satir('Deplasman', dis)}</table></div>`;
  if (n) out += `<div class="card"><h3>Maç profili</h3><div class="grid3">
    <div class="tile"><div class="k">Gol yemedi</div><div class="v">${yz(cs)}</div><div class="s">${cs} maç</div></div>
    <div class="tile"><div class="k">KG Var</div><div class="v">${yz(btts)}</div><div class="s">${btts} maç</div></div>
    <div class="tile"><div class="k">2,5 Üst</div><div class="v">${yz(ust)}</div><div class="s">${ust} maç</div></div></div>
    <p class="p-txt" style="margin:10px 0 0">Maç başına attığı <b>${dec((ic.gf + dis.gf) / n)}</b>, yediği <b>${dec((ic.ga + dis.ga) / n)}</b> gol.</p></div>`;
  const s = squad || [];
  const top = (k, ad) => { const L = s.filter((x) => x[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 5); return L.length ? `<div class="card"><h3>${ad}</h3>${L.map((x, i) => `<div class="lrow" style="grid-template-columns:22px 1fr auto" data-player="${esc(x.id)}"><span class="dim">${i + 1}</span><div class="o">${esc(x.full || x.name)}</div><b>${x[k]}</b></div>`).join('')}</div>` : ''; };
  out += top('goals', 'Gol krallığı') + top('assists', 'Asist') + top('yc', 'Sarı kart');
  return out + `<div class="foot">Bu sezon bu ligdeki maçlardan hesaplandı · Kaynak: ESPN</div>`;
}

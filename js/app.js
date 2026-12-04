// Kahin — uygulama kabuğu: yönlendirme, sekme çubuğu, iOS tarzı geçişler ve kenardan kaydırarak geri.
import { icon } from './ui.js';
import * as Matches from './views/matches.js';
import * as Match from './views/match.js';
import * as WMatch from './views/wmatch.js';
import * as Table from './views/table.js';
import * as Karne from './views/karne.js';
import * as Kupon from './views/kupon.js';
import * as Team from './views/team.js';
import * as Player from './views/player.js';
import * as Search from './views/search.js';
import { gunlukYenile } from './bildirim.js';
import * as Settings from './views/settings.js';

const stack = document.getElementById('stack');
const tabbar = document.getElementById('tabbar');
const TABS = [
  { name: 'matches', label: 'Maçlar', icon: icon.ball, mod: Matches, hash: '#/' },
  { name: 'table', label: 'Puan', icon: icon.table, mod: Table, hash: '#/table' },
  { name: 'karne', label: 'Karne', icon: icon.chart, mod: Karne, hash: '#/karne' },
  { name: 'kupon', label: 'Kupon', icon: icon.ticket, mod: Kupon, hash: '#/kupon' },
  { name: 'settings', label: 'Ayarlar', icon: icon.gear, mod: Settings, hash: '#/settings' },
];
const roots = {};
let activeTab = null;
let pushed = null; // { el, mod, key }

tabbar.innerHTML = TABS.map((t) => `<button data-tab="${t.name}" aria-label="${t.label}">${t.icon}<span>${t.label}</span></button>`).join('');
tabbar.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  const t = TABS.find((x) => x.name === b.dataset.tab);
  if (t.name === activeTab && !pushed) { roots[t.name].el.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  if (pushed) { closePushed(false); }
  location.hash = t.hash;
});

function parse(hash) {
  const p = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (p[0] === 'm' && p[1] && p[2]) return { name: 'match', slug: decodeURIComponent(p[1]), id: p[2] };
  if (p[0] === 'w' && p[1]) return { name: 'wmatch', key: decodeURIComponent(p[1]) };
  if (p[0] === 't' && p[1] && p[2]) return { name: 'team', slug: decodeURIComponent(p[1]), id: p[2] };
  if (p[0] === 'p' && p[1]) return { name: 'player', id: p[1] };
  if (p[0] === 'ara') return { name: 'search' };
  if (p[0] === 'table' && p[1]) return { name: 'table', slug: decodeURIComponent(p[1]) };
  const t = TABS.find((x) => x.name === p[0]);
  return { name: t ? t.name : 'matches' };
}

function showRoot(name, animate = true) {
  for (const k of Object.keys(roots)) roots[k].el.style.display = k === name ? '' : 'none';
  if (!roots[name]) {
    const el = document.createElement('section');
    el.className = 'view';
    stack.appendChild(el);
    const t = TABS.find((x) => x.name === name);
    roots[name] = { el, mod: t.mod };
    t.mod.mount(el);
  } else {
    roots[name].el.style.display = '';
    roots[name].mod.onShow && roots[name].mod.onShow();
  }
  const el = roots[name].el;
  if (animate) { el.classList.remove('fade'); void el.offsetWidth; el.classList.add('fade'); }
  activeTab = name;
  [...tabbar.children].forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
}

function closePushed(animate = true) {
  if (!pushed) return;
  const p = pushed; pushed = null;
  p.mod.destroy && p.mod.destroy();
  const under = roots[activeTab] && roots[activeTab].el;
  if (animate && p.el.style.transform.includes('100%')) {
    // kaydırma hareketiyle zaten ekrandan çıktı
    if (under) { under.classList.remove('under'); under.classList.add('reveal'); setTimeout(() => under.classList.remove('reveal'), 360); }
    setTimeout(() => p.el.remove(), 200);
  } else if (animate) {
    p.el.classList.remove('enter'); p.el.classList.add('leave');
    if (under) { under.classList.remove('under'); under.classList.add('reveal'); setTimeout(() => under.classList.remove('reveal'), 360); }
    setTimeout(() => p.el.remove(), 340);
  } else {
    p.el.remove();
    if (under) under.classList.remove('under');
  }
}

function route() {
  const r = parse(location.hash);
  const PUSH = { match: Match, wmatch: WMatch, team: Team, player: Player, search: Search };
  if (PUSH[r.name]) {
    const Mod = PUSH[r.name];
    const key = r.name === 'match' ? r.slug + '/' + r.id : r.name === 'wmatch' ? 'w/' + r.key : r.name === 'team' ? 't/' + r.slug + '/' + r.id : r.name === 'player' ? 'p/' + r.id : 'ara';
    if (pushed && pushed.key === key) return;
    if (pushed) closePushed(false);
    if (!activeTab) showRoot('matches', false);
    const el = document.createElement('section');
    el.className = 'view pushed enter';
    stack.appendChild(el);
    const under = roots[activeTab].el;
    under.classList.remove('reveal'); under.classList.add('under');
    pushed = { el, mod: Mod, key };
    Mod.mount(el, r);
    enableSwipeBack(el);
    return;
  }
  if (r.slug && r.name === 'table') Table.setLeague && Table.setLeague(r.slug);
  if (pushed) {
    closePushed(true);
    if (r.name === activeTab) return;
  }
  showRoot(r.name, !!activeTab);
}

// iOS tarzı: ekranın sol kenarından sağa kaydırınca geri dön
function enableSwipeBack(el) {
  let sx = 0, sy = 0, dx = 0, active = false, decided = false;
  el.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    if (t.clientX > 28) return;
    sx = t.clientX; sy = t.clientY; dx = 0; active = true; decided = false;
    el.style.transition = 'none';
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (!active) return;
    const t = e.touches[0];
    dx = Math.max(0, t.clientX - sx);
    if (!decided) { if (Math.abs(t.clientY - sy) > 14 && dx < 14) { active = false; return; } if (dx > 8) decided = true; }
    if (decided) { el.style.animation = 'none'; el.style.transform = `translateX(${dx}px)`; el.style.boxShadow = '-20px 0 40px rgba(0,0,0,.5)'; }
  }, { passive: true });
  el.addEventListener('touchend', () => {
    if (!active) return;
    active = false;
    el.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1)';
    if (dx > Math.min(120, window.innerWidth * 0.3)) {
      el.style.transform = 'translateX(100%)';
      setTimeout(() => history.back(), 120);
    } else {
      el.style.transform = '';
    }
  });
}

let inAppNav = false;
window.addEventListener('hashchange', () => { inAppNav = true; route(); });
route();

// Uygulamanın kendi içinden geri (doğrudan bağlantıyla açıldıysa ana sayfaya)
window.kahinBack = () => { if (inAppNav && pushed) history.back(); else location.hash = '#/'; };

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// kişisel bildirim tercihlerini günde bir kez servise yeniden bildir
setTimeout(() => { try { gunlukYenile(); } catch {} }, 4000);

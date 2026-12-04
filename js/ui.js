// Kahin — ortak arayüz yardımcıları
import { DEFAULT_SETTINGS } from './config.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pct = (p, d = 0) => (p == null || isNaN(p) ? '–' : '%' + (p * 100).toFixed(d).replace('.', ','));
export const dec = (x, d = 2) => (x == null || isNaN(x) ? '–' : Number(x).toFixed(d).replace('.', ','));
export const fairOdds = (p) => (p > 0 ? dec(1 / p, 2) : '–');

const TZ = 'Europe/Istanbul';
export const fmtTime = (iso) => new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export const fmtDate = (iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, ...opts }).format(new Date(iso));
export const fmtDay = (iso) => new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
export const todayIst = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const addDays = (ymd, n) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// ---- ayarlar ----
const SKEY = 'kahin-settings';
export const settings = (() => {
  let s;
  try { s = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SKEY) || '{}') }; } catch { s = { ...DEFAULT_SETTINGS }; }
  return s;
})();
export function saveSettings(patch) { Object.assign(settings, patch); localStorage.setItem(SKEY, JSON.stringify(settings)); }

// ---- ikonlar (SF Symbols benzeri, el çizimi SVG) ----
export const icon = {
  ball: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7.2l4.2 3-1.6 5h-5.2l-1.6-5z"/><path d="M12 3v4.2M16.2 10.2l4.3-1.4M14.6 15.2l2.6 3.7M9.4 15.2l-2.6 3.7M7.8 10.2L3.5 8.8"/></svg>',
  table: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.5" y="4" width="17" height="16" rx="3"/><path d="M3.5 9h17M3.5 14h17M9 4v16"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7"/></svg>',
  chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5" stroke-linecap="round"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/></svg>',
  ticket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 6.5A1.5 1.5 0 015.5 5h13A1.5 1.5 0 0120 6.5V9a2.5 2.5 0 000 5v2.5a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 16.5V14a2.5 2.5 0 000-5z"/><path d="M14 5.5v13" stroke-dasharray="2 2.2"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 16V11a6 6 0 1112 0v5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 004 0"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

// Logolar www.espn.com üzerinden küçültülmüş olarak alınır (bazı ağlarda espncdn erişilemiyor).
// O da yüklenemezse takım adından üretilen renkli bir monogram gösterilir.
export function logoSrc(src, size = 96) {
  if (!src) return '';
  const m = String(src).match(/espncdn\.com(\/i\/[^?]+)/) || String(src).match(/espn\.com(\/i\/[^?]+)/);
  return m ? `https://www.espn.com/combiner/i?img=${m[1]}&w=${size}&h=${size}` : src;
}
export function logoImg(src, cls = 'logo', label = '', size = 96) {
  return `<img class="${cls}" src="${esc(logoSrc(src, size))}" alt="" data-label="${esc(label)}" loading="lazy" decoding="async" onerror="kahinLogoFail(this)">`;
}
// Logosu olmayan takımlar için baş harf arması (dünya listesindeki maçlar)
export function monoHTML(name, cls = 'logo') {
  const words = String(name || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean);
  const ini = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2)).toLocaleUpperCase('tr-TR');
  let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `<span class="${cls} mono" style="background:linear-gradient(135deg, hsl(${h} 65% 46%), hsl(${(h + 40) % 360} 70% 32%))">${esc(ini)}</span>`;
}
window.kahinLogoFail = (img) => {
  const label = img.dataset.label || '?';
  const words = label.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean);
  const ini = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2)).toLocaleUpperCase('tr-TR');
  let h = 0; for (const c of label) h = (h * 31 + c.charCodeAt(0)) % 360;
  const s = document.createElement('span');
  s.className = img.className + ' mono';
  s.textContent = ini;
  s.style.background = `linear-gradient(135deg, hsl(${h} 65% 46%), hsl(${(h + 40) % 360} 70% 32%))`;
  img.replaceWith(s);
};

export function formPills(form, max = 5) {
  if (!form) return '';
  const map = { W: ['G', 'w'], D: ['B', 'd'], L: ['M', 'l'] };
  // ESPN dizisi en yeni maçla başlar; ekranda eskiden yeniye (en yeni sağda) gösterilir
  return `<span class="pills" title="eskiden yeniye">${form.slice(0, max).split('').reverse().map((c) => { const m = map[c]; return m ? `<i class="pill ${m[1]}">${m[0]}</i>` : ''; }).join('')}</span>`;
}

export function ring(p, size = 64, stroke = 6, cls = '') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<svg class="ring ${cls}" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <defs><linearGradient id="rg${size}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--a1)"/><stop offset="1" stop-color="var(--a2)"/></linearGradient></defs>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="var(--track)" stroke-width="${stroke}" fill="none"/>
    <circle class="ring-fg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="url(#rg${size})" stroke-width="${stroke}" fill="none" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
}

export function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}

export function emptyState(title, text, emoji = '⚽') {
  return `<div class="empty"><div class="empty-emoji">${emoji}</div><div class="empty-title">${esc(title)}</div><div class="empty-text">${esc(text)}</div></div>`;
}

export function skeletonCards(n = 4) {
  return Array.from({ length: n }, () => '<div class="card sk"><div class="sk-line w60"></div><div class="sk-line w40"></div><div class="sk-line w80"></div></div>').join('');
}

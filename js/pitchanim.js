// Kahin — canlı saha animasyonu (Canvas). Top, maçtaki gerçek olay koordinatları üzerinden hareket eder.
import { TYPE_TR } from './live.js';

const HOME = [34, 225, 161], AWAY = [25, 182, 255];
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
// Maçkolik tarzı büyük olay yazıları (yalnızca gerçek olay geldiğinde)
const BUYUK = [
  [/^throw in$/i, 'TAÇ'], [/corner/i, 'KORNER'], [/^goal kick$/i, 'AUT'], [/^free kick$/i, 'SERBEST VURUŞ'],
  [/^foul$|dangerous play|handball/i, 'FAUL'], [/offside/i, 'OFSAYT'], [/penalty (awarded|won)/i, 'PENALTI!'],
  [/post|woodwork/i, 'DİREK!'], [/^save$|goalkeeper save|temp save/i, 'KURTARIŞ'], [/shot on target/i, 'İSABETLİ ŞUT'],
  [/shot blocked|blocked shot/i, 'ŞUT ENGELLENDİ'], [/shot off target|missed shot/i, 'ŞUT · AUTA'], [/video assistant/i, 'VAR'],
  [/start 2nd half/i, 'İKİNCİ YARI'], [/^halftime$|end half/i, 'DEVRE ARASI'], [/end regular|full time|end game/i, 'MAÇ SONU'], [/^kickoff$/i, 'BAŞLAMA VURUŞU'],
];
export const buyukYazi = (type) => { for (const [re, t] of BUYUK) if (re.test(type || '')) return t; return null; };
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export class PitchAnimator {
  constructor(canvas, { homeName, awayName, onPlay } = {}) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.homeName = homeName; this.awayName = awayName; this.onPlay = onPlay;
    this.queue = []; this.speed = 1; this.mode = 'live'; this.paused = false;
    this.ball = { x: 50, y: 50 }; this.seg = null; this.trail = []; this.ripples = []; this.particles = [];
    this.banner = null; this.overlay = null; this.attack = null; this.label = null; this.big = null;
    this.raf = 0; this.last = 0; this.alive = true;
    this.bg = document.createElement('canvas');
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }
  destroy() { this.alive = false; cancelAnimationFrame(this.raf); window.removeEventListener('resize', this._onResize); }

  resize() {
    const w = this.cv.parentElement.clientWidth;
    const h = Math.round(w * 0.66);
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.W = w; this.H = h; this.dpr = dpr;
    for (const c of [this.cv, this.bg]) { c.width = w * dpr; c.height = h * dpr; }
    this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    this.pad = Math.max(10, w * 0.035);
    this.drawPitch();
  }
  // saha koordinatı (0–100) → piksel
  px(x) { return this.pad + (x / 100) * (this.W - 2 * this.pad); }
  py(y) { return this.pad + (y / 100) * (this.H - 2 * this.pad); }

  drawPitch() {
    const g = this.bg.getContext('2d'), d = this.dpr;
    g.setTransform(d, 0, 0, d, 0, 0);
    const W = this.W, H = this.H;
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#0f3d2c'); grd.addColorStop(1, '#0b2f22');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    // biçilmiş çim şeritleri
    const n = 12, sw = (W - 2 * this.pad) / n;
    for (let i = 0; i < n; i++) if (i % 2) { g.fillStyle = 'rgba(255,255,255,0.025)'; g.fillRect(this.pad + i * sw, this.pad, sw, H - 2 * this.pad); }
    g.strokeStyle = 'rgba(255,255,255,0.32)'; g.lineWidth = 1.2;
    const X = (v) => this.px(v), Y = (v) => this.py(v);
    g.strokeRect(X(0), Y(0), X(100) - X(0), Y(100) - Y(0));
    g.beginPath(); g.moveTo(X(50), Y(0)); g.lineTo(X(50), Y(100)); g.stroke();
    const r = (X(100) - X(0)) * 0.087;
    g.beginPath(); g.arc(X(50), Y(50), r, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.arc(X(50), Y(50), 2, 0, Math.PI * 2); g.fill();
    // ceza sahaları (Opta: 17 x 21–79), kale alanı (5,8 x 36,8–63,2)
    for (const side of [0, 1]) {
      const bx = side ? X(100 - 17) : X(0), bw = X(17) - X(0);
      g.strokeRect(bx, Y(21.1), bw, Y(78.9) - Y(21.1));
      const sx = side ? X(100 - 5.8) : X(0), swd = X(5.8) - X(0);
      g.strokeRect(sx, Y(36.8), swd, Y(63.2) - Y(36.8));
      g.beginPath(); g.arc(side ? X(88.5) : X(11.5), Y(50), 1.8, 0, Math.PI * 2); g.fill();
      // kale
      g.fillStyle = 'rgba(255,255,255,0.18)';
      const gx = side ? X(100) : X(0) - this.pad * 0.45;
      g.fillRect(gx, Y(44.2), this.pad * 0.45, Y(55.8) - Y(44.2));
      g.fillStyle = 'rgba(255,255,255,0.4)';
      // yay
      g.beginPath();
      if (side) g.arc(X(88.5), Y(50), r, Math.PI * 0.69, Math.PI * 1.31); else g.arc(X(11.5), Y(50), r, -Math.PI * 0.31, Math.PI * 0.31);
      g.stroke();
    }
    // köşe yayları
    for (const [cx, cy, a0] of [[0, 0, 0], [100, 0, Math.PI / 2], [100, 100, Math.PI], [0, 100, -Math.PI / 2]]) {
      g.beginPath(); g.arc(X(cx), Y(cy), 6, a0, a0 + Math.PI / 2); g.stroke();
    }
  }

  // ---------- kuyruk ----------
  setSpeed(s) { this.speed = s; }
  clear() { this.queue = []; this.seg = null; this.trail = []; this.overlay = null; }
  enqueue(plays) { this.queue.push(...plays); }
  get pending() { return this.queue.length; }

  dur(ms) {
    // canlıda birikme olursa hızlan (geride kalmamak için)
    const catchUp = this.mode === 'live' ? Math.max(1, this.queue.length / 12) : 1;
    return ms / (this.speed * catchUp);
  }

  next(now) {
    const p = this.queue.shift();
    if (!p) return false;
    this.lastAt = now; this.lastType = p.type;
    this.onPlay && this.onPlay(p);
    const col = p.home == null ? [255, 255, 255] : p.home ? HOME : AWAY;
    if (p.goal) {
      // gol kutlaması hızdan bağımsız: canlıda 2,6 sn, tekrarda 1,8 sn
      this.overlay = { kind: 'goal', p, t0: now, dur: this.mode === 'live' ? 2600 : 1800 };
      const gx = p.home ? 100 : 0;
      if (p.x != null) this.move(p.x, p.y, now, 200, col, p, false);
      this.burst(this.px(gx), this.py(50), col);
      this.seg = { from: { ...this.ball }, to: { x: gx + (p.home ? 1 : -1), y: p.y2 != null ? p.y2 : 50 }, t0: now, d: this.dur(500), col, p, shot: true };
      return true;
    }
    if (p.red || p.yellow || /substitution|halftime|start 2nd|kickoff|var|end regular|full time/i.test(p.type)) {
      this.overlay = { kind: p.red ? 'red' : p.yellow ? 'yellow' : 'info', p, t0: now, dur: Math.max(900, this.dur(1500)) };
    }
    const by = !p.goal && !p.red && !p.yellow && buyukYazi(p.type);
    if (by) this.showBig(by, p.home, now, by === 'FAUL' && p.home != null ? `faul yapan: ${p.home ? this.homeName : this.awayName}` : by === 'OFSAYT' && p.home != null ? `${p.home ? this.homeName : this.awayName} ofsaytta` : null);
    if (p.x == null) { this.seg = { idle: true, t0: now, d: this.dur(p.red || p.yellow ? 1300 : by ? 900 : 250) }; return true; }
    const target = p.x2 != null ? { x: p.x2, y: p.y2 } : { x: p.x, y: p.y };
    // önce olay noktasına, sonra hedefe
    const gap = Math.hypot(this.ball.x - p.x, this.ball.y - p.y);
    if (gap > 2) this.trail.push({ x1: this.ball.x, y1: this.ball.y, x2: p.x, y2: p.y, col, t: now, faint: true });
    this.ball = { x: p.x, y: p.y };
    this.ripples.push({ x: p.x, y: p.y, t: now, col });
    const dist = Math.hypot(target.x - p.x, (target.y - p.y) * 0.65);
    const base = p.shot ? 650 : p.type === 'Pass' || p.type === 'Cross' ? 420 + dist * 11 : 380;
    this.seg = { from: { x: p.x, y: p.y }, to: target, t0: now, d: this.dur(base), col, p, shot: p.shot };
    this.label = { text: p.player, col, t: now };
    // atak durumu (olayı yapan takıma göre)
    if (p.home != null && !/foul|offside|handball|dangerous/i.test(p.type)) {
      const adv = p.home ? target.x : 100 - target.x;
      const box = adv > 83 && target.y > 21 && target.y < 79;
      this.attack = { home: p.home, level: box || p.shot ? 2 : adv > 60 ? 1 : 0, t: now };
    }
    return true;
  }
  move(x, y) { this.ball = { x, y }; }
  // Ekranın ortasında büyük olay yazısı (TAÇ, KORNER, AUT, ŞUT…); tekrar modunda hızla kısalır
  showBig(text, home, now = performance.now(), sub = null) {
    const team = home == null ? '' : home ? this.homeName : this.awayName;
    this.big = { text, sub: sub != null ? sub : team, home, t0: now, dur: Math.max(650, Math.min(1700, 1700 / Math.max(1, this.speed / 2))) };
  }

  burst(cx, cy, col) {
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, v = 1.5 + Math.random() * 4.5;
      this.particles.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, life: 1, col: Math.random() < 0.3 ? [255, 205, 86] : col, s: 2 + Math.random() * 3 });
    }
  }

  // ---------- çizim döngüsü ----------
  loop(now) {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.loop);
    if (document.hidden) return;
    const rawDt = now - (this.last || now);
    const dt = Math.min(64, rawDt); this.last = now;
    // tanı: kare hızı ve takılan kareler (>50 ms)
    this.frames = (this.frames || 0) + 1; if (rawDt > 50 && rawDt < 2000) this.janks = (this.janks || 0) + 1;
    if (!this.fpsT) this.fpsT = now;
    if (now - this.fpsT >= 1000) { this.fps = Math.round((this.frames * 1000) / (now - this.fpsT)); this.frames = 0; this.fpsT = now; }
    if (!this.paused) {
      const busy = this.seg && now - this.seg.t0 < this.seg.d;
      const blocked = this.overlay && this.overlay.kind === 'goal' && now - this.overlay.t0 < this.overlay.dur;
      if (!busy && !blocked) {
        if (this.seg && !this.seg.idle) { this.ball = { ...this.seg.to }; this.trail.push({ x1: this.seg.from.x, y1: this.seg.from.y, x2: this.seg.to.x, y2: this.seg.to.y, col: this.seg.col, t: now, shot: this.seg.shot }); }
        this.seg = null;
        this.next(now);
      }
    }
    this.draw(now, dt);
  }

  draw(now, dt) {
    const c = this.ctx, d = this.dpr;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.bg, 0, 0);
    c.setTransform(d, 0, 0, d, 0, 0);
    // atak bölgesi gölgesi
    if (this.attack) {
      const a = this.attack, col = a.home ? HOME : AWAY;
      const from = a.home ? (a.level === 2 ? 83 : a.level === 1 ? 60 : 50) : (a.level === 2 ? 17 : a.level === 1 ? 40 : 50);
      const to = a.home ? 100 : 0;
      const x1 = this.px(Math.min(from, to)), x2 = this.px(Math.max(from, to));
      const g = c.createLinearGradient(this.px(from), 0, this.px(to), 0);
      const k = a.level === 2 ? 0.34 : a.level === 1 ? 0.2 : 0.1;
      const pulse = a.level === 2 ? 0.6 + 0.4 * Math.sin(now / 160) : 1;
      g.addColorStop(0, rgba(col, 0)); g.addColorStop(1, rgba(col, k * pulse));
      c.fillStyle = g; c.fillRect(x1, this.py(0), x2 - x1, this.py(100) - this.py(0));
      this.drawArrows(a, now);
    }
    // iz
    const keep = 900 / Math.max(0.5, this.speed);
    this.trail = this.trail.filter((s) => now - s.t < keep * (s.shot ? 3 : 1)).slice(-9);
    for (const s of this.trail) {
      const age = (now - s.t) / (keep * (s.shot ? 3 : 1));
      c.strokeStyle = rgba(s.col, (s.faint ? 0.18 : s.shot ? 0.85 : 0.55) * (1 - age));
      c.lineWidth = s.shot ? 2.5 : 1.6; c.setLineDash(s.faint ? [3, 4] : []);
      c.beginPath(); c.moveTo(this.px(s.x1), this.py(s.y1)); c.lineTo(this.px(s.x2), this.py(s.y2)); c.stroke();
    }
    c.setLineDash([]);
    // dalgacıklar
    this.ripples = this.ripples.filter((r) => now - r.t < 700);
    for (const r of this.ripples) {
      const t = (now - r.t) / 700;
      c.strokeStyle = rgba(r.col, 0.6 * (1 - t)); c.lineWidth = 1.5;
      c.beginPath(); c.arc(this.px(r.x), this.py(r.y), 4 + t * 14, 0, Math.PI * 2); c.stroke();
    }
    // top
    let bx = this.ball.x, by = this.ball.y, lift = 0;
    if (this.seg && !this.seg.idle) {
      const t = Math.min(1, (now - this.seg.t0) / this.seg.d), e = ease(t);
      bx = this.seg.from.x + (this.seg.to.x - this.seg.from.x) * e;
      by = this.seg.from.y + (this.seg.to.y - this.seg.from.y) * e;
      const dist = Math.hypot(this.seg.to.x - this.seg.from.x, this.seg.to.y - this.seg.from.y);
      lift = Math.sin(Math.PI * t) * Math.min(6, dist * 0.12); // uzun toplarda havalanma
      // aktif pas çizgisi
      c.strokeStyle = rgba(this.seg.col, this.seg.shot ? 0.9 : 0.5); c.lineWidth = this.seg.shot ? 2.5 : 1.6;
      c.beginPath(); c.moveTo(this.px(this.seg.from.x), this.py(this.seg.from.y)); c.lineTo(this.px(bx), this.py(by)); c.stroke();
      if (this.seg.shot) { c.shadowColor = rgba(this.seg.col, 1); c.shadowBlur = 14; }
    }
    const X = this.px(bx), Y = this.py(by);
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(X + lift * 0.4, Y + 3 + lift * 0.3, 5, 2.6, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(X, Y - lift, 4.6, 0, Math.PI * 2); c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1; c.stroke();
    // oyuncu etiketi
    if (this.label && this.label.text && now - this.label.t < 2200 / Math.max(1, this.speed / 3)) {
      c.font = '700 11px -apple-system, system-ui, sans-serif';
      const tw = c.measureText(this.label.text).width;
      let lx = X - tw / 2 - 7, ly = Y - lift - 26;
      lx = Math.max(4, Math.min(this.W - tw - 18, lx)); if (ly < 4) ly = Y + 10;
      c.fillStyle = 'rgba(5,10,18,0.78)'; roundRect(c, lx, ly, tw + 14, 18, 9); c.fill();
      c.fillStyle = rgba(this.label.col, 1); c.beginPath(); c.arc(lx + 7, ly + 9, 2.5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.fillText(this.label.text, lx + 11, ly + 13);
    }
    // atak etiketi
    if (this.attack) {
      const a = this.attack, col = a.home ? HOME : AWAY;
      const txt = ['TOP KONTROLÜ', 'ATAK', 'TEHLİKELİ ATAK'][a.level];
      const team = a.home ? this.homeName : this.awayName;
      c.font = '800 10px -apple-system, system-ui, sans-serif';
      const t1 = c.measureText(txt).width;
      c.font = '650 10px -apple-system, system-ui, sans-serif';
      const t2 = c.measureText(team).width;
      const w = Math.max(t1, t2) + 20, x = a.home ? this.W - w - 6 : 6, y = 6;
      c.fillStyle = 'rgba(5,10,18,0.72)'; roundRect(c, x, y, w, 34, 9); c.fill();
      c.fillStyle = rgba(col, 1); roundRect(c, a.home ? x + w - 4 : x, y, 4, 34, 2); c.fill();
      c.font = '800 10px -apple-system, system-ui, sans-serif'; c.fillStyle = a.level === 2 ? '#ffcd56' : rgba(col, 1); c.fillText(txt, x + 10, y + 14);
      c.font = '650 10px -apple-system, system-ui, sans-serif'; c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillText(team, x + 10, y + 27);
    }
    // canlıda olay yoksa: maçın durduğunu göster (donmuş görünmesin)
    if (this.mode === 'live' && (this.lastAt || this.statsInfo) && !this.seg && !this.overlay && (!this.lastAt || now - this.lastAt > 4500)) {
      const t = this.lastType || '';
      const si = this.statsInfo;
      // istatistik modunda gösterge 4 sn'de bir değişir: topa sahip olan / son dakikalardaki şutlar
      const alt = si && si.last5 && Math.floor(now / 4000) % 2 === 1;
      const msg = si && si.text ? si.text : alt ? `Son ${Math.min(5, si.last5.span)} dk şut: ${this.homeName} ${si.last5.h} · ${this.awayName} ${si.last5.a}`
        : si && si.recent != null && si.recent !== si.poss ? `Son 3 dk ${si.recent >= 0.5 ? this.homeName : this.awayName} topa sahip · %${Math.round(Math.max(si.recent, 1 - si.recent) * 100)}` : si && si.poss ? `${si.poss >= 0.5 ? this.homeName : this.awayName} topa sahip · %${Math.round(Math.max(si.poss, 1 - si.poss) * 100)}` : /out|throw/i.test(t) ? 'Top oyun dışında' : /corner/i.test(t) ? 'Korner hazırlığı' : /foul|free kick|offside|handball/i.test(t) ? 'Serbest vuruş hazırlığı'
        : /goal kick/i.test(t) ? 'Kale vuruşu hazırlığı' : /substitution/i.test(t) ? 'Oyuncu değişikliği' : /delay|injury/i.test(t) ? 'Oyun durdu' : /halftime|end/i.test(t) ? 'Devre arası' : 'Oyun sürüyor';
      c.font = '700 11px -apple-system, system-ui, sans-serif';
      const w = c.measureText(msg).width + 26, x = (this.W - w) / 2, y = this.H - 30;
      const a = 0.55 + 0.25 * Math.sin(now / 400);
      c.fillStyle = `rgba(5,10,18,${0.7})`; roundRect(c, x, y, w, 22, 11); c.fill();
      c.fillStyle = `rgba(255,205,86,${a})`; c.beginPath(); c.arc(x + 11, y + 11, 3, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillText(msg, x + 18, y + 15);
      // top nefes alır
      const r = 6 + 4 * ((now / 1200) % 1);
      c.strokeStyle = `rgba(255,255,255,${0.4 * (1 - ((now / 1200) % 1))})`; c.lineWidth = 1.2; c.beginPath(); c.arc(X, Y, r, 0, Math.PI * 2); c.stroke();
    }
    // parçacıklar
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const p of this.particles) {
      p.x += p.vx * dt / 16; p.y += p.vy * dt / 16; p.vy += 0.08 * dt / 16; p.life -= 0.012 * dt / 16;
      c.fillStyle = rgba(p.col, Math.max(0, p.life)); c.fillRect(p.x, p.y, p.s, p.s);
    }
    this.drawBig(now);
    // kaplamalar
    if (this.overlay) {
      const o = this.overlay, t = (now - o.t0) / o.dur;
      if (t >= 1) this.overlay = null;
      else this.drawOverlay(o, t);
    }
  }

  // Atak yönü: hücum eden takımın renginde, rakip kaleye doğru akan büyük oklar (›››)
  drawArrows(a, now) {
    const c = this.ctx, col = a.home ? HOME : AWAY, dir = a.home ? 1 : -1;
    const n = a.level === 2 ? 4 : a.level === 1 ? 3 : 2;
    const size = Math.min(this.H * 0.16, 30) * (a.level === 2 ? 1.15 : 1);
    const cy = this.py(50);
    const span = this.px(a.home ? 92 : 8) - this.px(a.home ? 52 : 48);
    const start = this.px(a.home ? 52 : 48);
    const phase = ((now / (a.level === 2 ? 520 : 800)) % 1);
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let i = 0; i < n; i++) {
      const f = (i + phase) / n;
      const x = start + span * f;
      const alpha = Math.sin(Math.PI * f) * (a.level === 2 ? 0.75 : a.level === 1 ? 0.55 : 0.32);
      c.strokeStyle = rgba(a.level === 2 ? [255, 205, 86] : col, alpha);
      c.lineWidth = size * 0.28;
      c.beginPath();
      c.moveTo(x - dir * size * 0.45, cy - size * 0.6);
      c.lineTo(x + dir * size * 0.25, cy);
      c.lineTo(x - dir * size * 0.45, cy + size * 0.6);
      c.stroke();
    }
    c.restore();
  }

  drawBig(now) {
    const b = this.big; if (!b) return;
    const t = (now - b.t0) / b.dur;
    if (t >= 1) { this.big = null; return; }
    const c = this.ctx, W = this.W, H = this.H;
    const fade = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
    const s = 0.85 + 0.15 * Math.min(1, t / 0.15);
    const col = b.home == null ? [255, 255, 255] : b.home ? HOME : AWAY;
    c.save(); c.globalAlpha = fade; c.translate(W / 2, H * 0.3); c.scale(s, s); c.textAlign = 'center';
    let fs = Math.round(Math.min(W * 0.1, 40));
    c.font = `900 ${fs}px -apple-system, system-ui, sans-serif`;
    let tw = c.measureText(b.text).width;
    if (tw > W * 0.78) { fs = Math.floor(fs * (W * 0.78) / tw); c.font = `900 ${fs}px -apple-system, system-ui, sans-serif`; tw = c.measureText(b.text).width; }
    c.fillStyle = 'rgba(5,10,18,0.84)'; roundRect(c, -tw / 2 - 18, -fs * 0.95, tw + 36, fs * 1.3 + (b.sub ? 18 : 0), 14); c.fill();
    c.fillStyle = rgba(col, 1); roundRect(c, -tw / 2 - 18, -fs * 0.95, tw + 36, 4, 2); c.fill();
    c.fillStyle = '#fff'; c.shadowColor = rgba(col, 0.8); c.shadowBlur = 16;
    c.fillText(b.text, 0, 0); c.shadowBlur = 0;
    if (b.sub) { c.font = '700 12px -apple-system, system-ui, sans-serif'; c.fillStyle = rgba(col, 1); c.fillText(b.sub, 0, fs * 0.42 + 6); }
    c.restore(); c.textAlign = 'left';
  }

  drawOverlay(o, t) {
    const c = this.ctx, W = this.W, H = this.H;
    const fade = t < 0.12 ? t / 0.12 : t > 0.85 ? (1 - t) / 0.15 : 1;
    const col = o.p.home == null ? [255, 255, 255] : o.p.home ? HOME : AWAY;
    if (o.kind === 'goal') {
      c.fillStyle = `rgba(3,6,12,${0.55 * fade})`; c.fillRect(0, 0, W, H);
      const s = 1 + 0.15 * Math.sin(Math.min(1, t * 3) * Math.PI);
      c.save(); c.translate(W / 2, H / 2 - 8); c.scale(s, s);
      c.textAlign = 'center';
      c.font = `900 ${Math.round(W * 0.13)}px -apple-system, system-ui, sans-serif`;
      c.fillStyle = rgba([255, 205, 86], fade); c.shadowColor = rgba(col, 0.9); c.shadowBlur = 24;
      c.fillText('GOL!', 0, 0); c.shadowBlur = 0;
      c.font = '750 14px -apple-system, system-ui, sans-serif'; c.fillStyle = `rgba(255,255,255,${fade})`;
      c.fillText((o.p.home ? this.homeName : this.awayName) + (o.p.player ? ' · ' + o.p.player + (o.p.ownGoal ? ' (kendi kalesine)' : '') : ''), 0, 26);
      if (o.p.hs != null) { c.font = '850 18px -apple-system, system-ui, sans-serif'; c.fillText(`${o.p.hs} - ${o.p.as}`, 0, 50); }
      c.restore(); c.textAlign = 'left';
      return;
    }
    // kart / bilgi kutucuğu
    const title = TYPE_TR[o.p.type] || o.p.type;
    const sub = o.p.player || (o.p.home == null ? '' : o.p.home ? this.homeName : this.awayName);
    c.font = '800 13px -apple-system, system-ui, sans-serif';
    const w = Math.max(c.measureText(title).width, c.measureText(sub).width) + (o.kind === 'info' ? 28 : 48);
    const x = (W - w) / 2, y = H - 52 + (1 - fade) * 10;
    c.globalAlpha = fade;
    c.fillStyle = 'rgba(5,10,18,0.85)'; roundRect(c, x, y, w, 42, 12); c.fill();
    let tx = x + 14;
    if (o.kind !== 'info') { c.fillStyle = o.kind === 'red' ? '#ff4d5e' : '#ffd23f'; roundRect(c, x + 14, y + 10, 15, 21, 3); c.fill(); tx = x + 38; }
    c.fillStyle = '#fff'; c.font = '800 13px -apple-system, system-ui, sans-serif'; c.fillText(title, tx, y + 18);
    c.fillStyle = 'rgba(255,255,255,0.7)'; c.font = '600 11.5px -apple-system, system-ui, sans-serif'; c.fillText(sub, tx, y + 33);
    c.globalAlpha = 1;
  }
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

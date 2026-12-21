/**
 * Renderer: summer festival night (brief Look identity). Shells are glowing dots with a tail,
 * bursts are drawn with additive blending (no outlines), a city skyline sits at the bottom and
 * the stars twinkle. Everything is drawn in code. It only reads the state, so Math.random and
 * Math.sin are fine here (they never touch the rules).
 *
 * The simulation runs in 40 ms ticks, but shell positions and ring radii are closed-form in
 * time, so the screen is drawn at the real time between ticks (smooth at any refresh rate).
 */
import { onField, reachOf, shellPos, shellRadius, type GameState, type Kind, type SimEvent } from '../rules/index.ts';
import { LAG } from './cues.ts';

export const LOOK = {
  bg: '#1A0F2E', panel: '#2A1B47', ink: '#FFF4E0', gold: '#FFB627', pink: '#FF4D8D',
  skyline: '#0F0820', smoke: '#8A7AA6', spent: '#8A8496',
};
const TITLE = '"Bungee", "Arial Black", system-ui, sans-serif';
/** screen pixels kept free above (HUD) and below (skyline) the field */
const TOP = 122, BOTTOM = 70;
const BURST_S = 0.6;
const BURST_COLORS = [LOOK.gold, LOOK.ink, LOOK.pink] as const;

/** A burst waiting for its start (t < 0, the launch lag) or growing (0..0.6 s) and fading. */
interface Fx { kind: Kind; x: number; y: number; n: number; shell: number; reach: number; t: number; started: boolean; color: string }
interface Smoke { x: number; y: number; t: number; started: boolean }
interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; c: string; size: number }
interface Floater { x: number; y: number; txt: string; life: number; max: number; c: string; size: number }
interface Streak { x: number; y: number; t: number }
interface Ripple { x: number; y: number; t: number }
interface End { perfect: boolean; points: number; lit: number; t: number; done: boolean }
/** A shell left unlit when its sky ended: it dims and sinks instead of vanishing (screen px). */
interface Leftover { kind: Kind; vx: number; vy: number; x: number; y: number; r: number; i: number; t: number }

/** Seconds a new sky's shells take to rise from the skyline, and the most a shell waits to launch. */
const RISE_S = 0.45, RISE_STAGGER = 0.35, FADE_S = 0.9;

const INTRO_TEXT: Record<string, string> = {
  peony: 'BIG PEONY: a bigger ring',
  crossette: 'CROSSETTE: bursts in a +',
  dud: 'DUD: smoke blocks the chain',
};

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private W = 0; private H = 0; private dpr = 1;
  private k = 1; private ox = 0; private oy = 0;
  private t = 0;
  private fx: Fx[] = [];
  private smokes: Smoke[] = [];
  private sparks: Spark[] = [];
  private floaters: Floater[] = [];
  private streaks: Streak[] = [];
  private ripples: Ripple[] = [];
  private ends: End[] = [];
  private leftovers: Leftover[] = [];
  /** shells drawn last frame, so the next sky can take them over as leftovers */
  private visible: Leftover[] = [];
  /** real seconds since the current sky appeared (drives the launch from the skyline) */
  private arrive = 99;
  /** shells of the current sky that already left by the top or bottom (shown falling once) */
  private lost = new Set<number>();
  private shake = 0;
  private flash = 0;
  /** chain number on screen (grows as the bursts start) and its pop animation */
  private shown = 0;
  private pop = 0;
  private counterLife = 0;
  private perfectLife = 0;
  private perfectPts = 0;
  /** shell the ghost demo makes pulse (index), or null */
  pulse: number | null = null;
  /** true while the ghost demo plays (it has its own hand, so no hint) */
  demo = false;
  private stars: { x: number; y: number; r: number; p: number }[] = [];
  private towers: { x: number; w: number; h: number; win: number }[] = [];

  constructor(private cv: HTMLCanvasElement) {
    this.ctx = cv.getContext('2d', { alpha: false })!;
    let seed = 12345;
    const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = 0; i < 70; i++) this.stars.push({ x: rnd(), y: rnd() * 0.78, r: 0.5 + rnd() * 1.3, p: rnd() * 6.28 });
    for (let x = 0; x < 1;) {
      const w = 0.04 + rnd() * 0.07, h = 0.35 + rnd() * 0.65;
      this.towers.push({ x, w, h, win: Math.floor(rnd() * 1000) });
      x += w * (0.85 + rnd() * 0.2);
    }
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 2.5);
    this.W = this.cv.clientWidth; this.H = this.cv.clientHeight;
    this.cv.width = Math.round(this.W * this.dpr); this.cv.height = Math.round(this.H * this.dpr);
  }

  private fit(s: GameState) {
    const fw = s.rules.fieldW, fh = s.rules.fieldH;
    this.k = Math.min(this.W / fw, Math.max(50, this.H - TOP - BOTTOM) / fh);
    this.ox = (this.W - fw * this.k) / 2;
    this.oy = TOP + (this.H - TOP - BOTTOM - fh * this.k) / 2;
  }

  reset(_s: GameState) {
    this.fx = []; this.smokes = []; this.sparks = []; this.floaters = []; this.streaks = []; this.ripples = []; this.ends = [];
    this.shake = 0; this.flash = 0; this.shown = 0; this.pop = 0; this.counterLife = 0; this.perfectLife = 0;
    this.pulse = null;
  }

  /** Big "GO!" when the real game starts right after the demo. */
  go() {
    this.floaters.push({ x: this.W / 2, y: this.H * 0.42, txt: 'GO!', life: 1.1, max: 1.1, c: LOOK.gold, size: 120 });
  }

  /** Field point (integers, clamped to the field) under a screen point. */
  fieldAt(clientX: number, clientY: number, s: GameState): { x: number; y: number } {
    this.fit(s);
    const x = Math.round((clientX - this.ox) / this.k), y = Math.round((clientY - this.oy) / this.k);
    return { x: Math.max(0, Math.min(s.rules.fieldW, x)), y: Math.max(0, Math.min(s.rules.fieldH, y)) };
  }

  /** Screen point of a field point (for the demo hand). */
  screenOf(s: GameState, x: number, y: number): { x: number; y: number } {
    this.fit(s);
    return { x: x * this.k + this.ox, y: y * this.k + this.oy };
  }

  /** A tap that hit nothing: a faint ripple, no penalty. */
  miss(x: number, y: number) {
    this.ripples.push({ x, y, t: 0 });
  }

  onEvents(evs: SimEvent[], s: GameState) {
    const r = s.rules;
    for (const e of evs) {
      switch (e.type) {
        case 'sky': {
          this.shown = 0; this.counterLife = 0;
          // no hard cut: the unlit shells of the last sky dim and sink, the new ones launch up
          this.leftovers = this.visible.map(v => ({ ...v, t: 0 }));
          this.visible = [];
          this.lost.clear();
          this.arrive = 0;
          for (const kind of ['peony', 'crossette', 'dud'] as const) {
            if (e.n === r.intro[kind] && !this.demo) {
              this.floaters.push({ x: this.W / 2, y: this.oy + 70, txt: INTRO_TEXT[kind]!, life: 2.4, max: 2.4, c: LOOK.ink, size: 20 });
            }
          }
          break;
        }
        case 'tap':
          this.streaks.push({ x: e.x, y: e.y, t: 0 });
          this.shown = 0; this.counterLife = 1; this.perfectLife = 0;
          break;
        case 'burst': {
          const sky = s.sky.def;
          this.fx.push({
            kind: e.kind, x: e.x, y: e.y, n: e.n, shell: e.shell, t: -LAG, started: false,
            reach: reachOf(e.kind, sky.index, r), color: BURST_COLORS[e.shell % 3]!,
          });
          break;
        }
        case 'dud': this.smokes.push({ x: e.x, y: e.y, t: -LAG, started: false }); break;
        case 'chainEnd': this.ends.push({ perfect: e.perfect, points: e.points, lit: e.lit, t: -LAG - BURST_S * 0.1, done: false }); break;
      }
    }
  }

  private spark(x: number, y: number, n: number, speed: number, c: string, size = 3) {
    for (let i = 0; i < n && this.sparks.length < 1100; i++) {
      const a = Math.random() * 6.2832, v = speed * (0.35 + Math.random() * 0.65);
      const life = 0.55 + Math.random() * 0.6;
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, c, size: size * (0.6 + Math.random() * 0.8) });
    }
  }

  private startFx(f: Fx, s: GameState) {
    f.started = true;
    this.shown = Math.max(this.shown, f.n);
    this.pop = 1; this.counterLife = 1;
    const big = f.kind === 'peony';
    if (f.kind === 'crossette') {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) this.spark(f.x + dx * 6, f.y + dy * 6, 5, 90, f.color, 3);
    } else {
      this.spark(f.x, f.y, big ? 26 : 16, (f.reach * 0.9), f.color, big ? 3.6 : 3);
      this.spark(f.x, f.y, big ? 10 : 6, f.reach * 0.55, LOOK.ink, 2.4);
    }
    void s;
  }

  private endFx(e: End) {
    e.done = true;
    const cx = this.W / 2, cy = this.H * 0.42;
    if (e.perfect) {
      this.perfectLife = 1; this.perfectPts = e.points; this.flash = 0.35; this.shake = 0.6;
      for (const c of [LOOK.gold, LOOK.pink, LOOK.ink]) this.spark(cx / this.k - this.ox / this.k, (cy - this.oy) / this.k, 30, 420, c, 4);
    } else if (e.lit > 0) {
      this.floaters.push({ x: cx, y: cy + 70, txt: `+${e.points}`, life: 1.2, max: 1.2, c: LOOK.gold, size: 44 });
    } else {
      this.floaters.push({ x: cx, y: cy + 40, txt: 'DUD!', life: 1.2, max: 1.2, c: LOOK.smoke, size: 56 });
    }
  }

  draw(s: GameState, dtS: number, accMs = 0) {
    const c = this.ctx;
    this.t += dtS;
    this.fit(s);
    const k = this.k, ox = this.ox, oy = this.oy;
    this.shake = Math.max(0, this.shake - dtS * 2.2);
    this.flash = Math.max(0, this.flash - dtS * 1.4);
    this.pop = Math.max(0, this.pop - dtS * 4);
    if (s.phase !== 'chain') this.counterLife = Math.max(0, this.counterLife - dtS * 0.9);
    this.perfectLife = Math.max(0, this.perfectLife - dtS * 0.55);

    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.globalCompositeOperation = 'source-over';
    this.drawBackdrop(c);

    const sx = this.shake > 0 ? (Math.random() - 0.5) * 14 * this.shake : 0, sy = this.shake > 0 ? (Math.random() - 0.5) * 14 * this.shake : 0;
    c.setTransform(this.dpr, 0, 0, this.dpr, sx * this.dpr, sy * this.dpr);

    // advance effects in real time
    for (const f of this.fx) { f.t += dtS; if (!f.started && f.t >= 0) this.startFx(f, s); }
    for (const m of this.smokes) { m.t += dtS; if (!m.started && m.t >= 0) { m.started = true; this.counterLife = Math.max(this.counterLife, 0.4); } }
    for (const e of this.ends) { e.t += dtS; if (!e.done && e.t >= 0) this.endFx(e); }
    this.fx = this.fx.filter(f => f.t < BURST_S + 0.5);
    this.smokes = this.smokes.filter(m => m.t < 1.6);
    this.ends = this.ends.filter(e => !e.done);
    for (const p of this.sparks) { p.life -= dtS; p.x += p.vx * dtS; p.y += p.vy * dtS; p.vy += 120 * dtS; p.vx *= 0.985; }
    this.sparks = this.sparks.filter(p => p.life > 0);
    for (const q of this.streaks) q.t += dtS;
    this.streaks = this.streaks.filter(q => q.t < LAG + 0.05);
    for (const q of this.ripples) q.t += dtS;
    this.ripples = this.ripples.filter(q => q.t < 0.5);
    for (const f of this.floaters) f.life -= dtS;
    this.floaters = this.floaters.filter(f => f.life > 0);
    this.arrive += dtS;
    for (const l of this.leftovers) l.t += dtS;
    this.leftovers = this.leftovers.filter(l => l.t < FADE_S);

    const skyMs = s.sky.ms + accMs;
    const defs = s.sky.def.shells, rt = s.sky.sh;
    const y0 = this.H - 40;
    this.visible = [];

    // ---- additive pass: glows, rings, sparks
    c.globalCompositeOperation = 'lighter';
    for (const l of this.leftovers) {
      const a = 1 - l.t / FADE_S;
      c.globalAlpha = a * a * 0.8;
      if (l.kind === 'dud') continue;
      // spent: grey, nose down, falling straight along the line it points (off screen is fine)
      this.drawShell(c, l.kind, 0, 1, l.x, l.y + l.t * 120 + l.t * l.t * 260, l.r * (0.6 + 0.4 * a), l.i, true);
    }
    c.globalAlpha = 1;
    for (let i = 0; i < defs.length; i++) {
      if (rt[i]!.state !== 0) continue;
      const d = defs[i]!;
      const p = shellPos(d, skyMs, s.rules);
      const x = p.x * k + ox, y = p.y * k + oy, r = shellRadius(d.kind, s.rules) * k;
      if (!onField(p.x, p.y, s.rules)) { // left by the top or bottom: it goes dark and falls
        if (!this.lost.has(i)) { this.lost.add(i); this.leftovers.push({ kind: d.kind, vx: d.vx, vy: d.vy, x, y, r, i, t: 0 }); }
        continue;
      }
      this.visible.push({ kind: d.kind, vx: d.vx, vy: d.vy, x, y, r, i, t: 0 });
      // launch from the skyline: a rising spark with a trail, the shell shows when it arrives
      const delay = ((i * 37) % 11) / 11 * RISE_STAGGER;
      const a = Math.min(1, Math.max(0, (this.arrive - delay) / RISE_S));
      if (a < 1) {
        if (a <= 0) continue;
        const e = 1 - (1 - a) * (1 - a), hy = y0 + (y - y0) * e;
        const g = c.createLinearGradient(x, hy, x, hy + 90);
        g.addColorStop(0, 'rgba(255,244,224,.85)'); g.addColorStop(1, 'rgba(255,182,39,0)');
        c.strokeStyle = g; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x, hy); c.lineTo(x, hy + 90); c.stroke();
        c.fillStyle = LOOK.ink; c.beginPath(); c.arc(x, hy, 2.5, 0, 6.2832); c.fill();
        continue;
      }
      if (d.kind === 'dud') continue;
      this.drawShell(c, d.kind, d.vx, d.vy, x, y, r, i);
    }
    for (const q of this.streaks) { // launch trail from the skyline up to the tapped shell
      const a = Math.min(1, q.t / LAG), bx = q.x * k + ox, by = q.y * k + oy, y0 = this.H - 40;
      const hy = y0 + (by - y0) * a, tail = Math.max(y0, hy + 50 * k * 2);
      const g = c.createLinearGradient(bx, hy, bx, tail);
      g.addColorStop(0, 'rgba(255,244,224,.9)'); g.addColorStop(1, 'rgba(255,182,39,0)');
      c.strokeStyle = g; c.lineWidth = 3; c.beginPath(); c.moveTo(bx, hy); c.lineTo(bx, tail); c.stroke();
    }
    for (const f of this.fx) if (f.started) this.drawBurst(c, f);
    for (const p of this.sparks) {
      const a = Math.max(0, p.life / p.max);
      c.globalAlpha = a;
      c.fillStyle = p.c;
      const px = p.x * k + ox, py = p.y * k + oy, sz = p.size * (0.5 + a * 0.7);
      c.fillRect(px - sz / 2, py - sz / 2, sz, sz);
    }
    c.globalAlpha = 1;
    if (this.flash > 0) { c.fillStyle = `rgba(255,77,141,${this.flash * 0.35})`; c.fillRect(-20, -20, this.W + 40, this.H + 40); }

    // ---- normal pass: duds, smoke, hints, text
    c.globalCompositeOperation = 'source-over';
    for (let i = 0; i < defs.length; i++) {
      if (defs[i]!.kind !== 'dud' || rt[i]!.state !== 0 || this.lost.has(i)) continue;
      if (this.arrive < ((i * 37) % 11) / 11 * RISE_STAGGER + RISE_S) continue; // still rising
      const p = shellPos(defs[i]!, skyMs, s.rules);
      this.drawDud(c, p.x * k + ox, p.y * k + oy, shellRadius('dud', s.rules) * k);
    }
    for (const m of this.smokes) if (m.started) this.drawSmoke(c, m);
    if (this.pulse !== null && rt[this.pulse] && rt[this.pulse]!.state === 0) {
      const p = shellPos(defs[this.pulse]!, skyMs, s.rules), ph = (this.t * 1.6) % 1;
      const r0 = shellRadius(defs[this.pulse]!.kind, s.rules) * k;
      c.strokeStyle = LOOK.ink; c.lineWidth = 3;
      for (let j = 0; j < 2; j++) {
        const q = (ph + j * 0.5) % 1;
        c.globalAlpha = (1 - q) * 0.9;
        c.beginPath(); c.arc(p.x * k + ox, p.y * k + oy, r0 * 1.8 + q * 34, 0, 6.2832); c.stroke();
      }
      c.globalAlpha = 1;
    }
    for (const q of this.ripples) {
      c.globalAlpha = (1 - q.t / 0.5) * 0.35; c.strokeStyle = LOOK.ink; c.lineWidth = 2;
      c.beginPath(); c.arc(q.x * k + ox, q.y * k + oy, 8 + q.t * 70, 0, 6.2832); c.stroke();
    }
    c.globalAlpha = 1;
    this.drawCounter(c);
    for (const f of this.floaters) {
      const a = Math.min(1, f.life / (f.max * 0.4)), grow = 1 + (1 - f.life / f.max) * 0.18;
      c.globalAlpha = a;
      this.text(c, f.txt, f.x, f.y, f.size * grow, f.c);
    }
    c.globalAlpha = 1;
  }

  private text(c: CanvasRenderingContext2D, txt: string, x: number, y: number, size: number, color: string, glow = LOOK.pink) {
    c.font = `${size}px ${TITLE}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = glow; c.shadowBlur = size * 0.35;
    c.fillStyle = color;
    c.fillText(txt, x, y);
    c.shadowBlur = 0;
  }

  /** Big centred chain counter "×N" and the PERFECT ×2 banner. */
  private drawCounter(c: CanvasRenderingContext2D) {
    const cx = this.W / 2, cy = this.H * 0.42;
    if (this.shown > 0 && this.counterLife > 0) {
      const size = Math.min(210, 84 + this.shown * 7) * (1 + this.pop * 0.18);
      c.globalAlpha = Math.min(1, this.counterLife * 1.4) * 0.92;
      this.text(c, `×${this.shown}`, cx, cy, size, LOOK.gold);
      c.globalAlpha = 1;
    }
    if (this.perfectLife > 0) {
      const a = Math.min(1, this.perfectLife * 2), up = (1 - this.perfectLife) * 30;
      c.globalAlpha = a;
      this.text(c, 'PERFECT ×2', cx, cy + 98 - up, Math.min(58, this.W * 0.14), LOOK.pink, LOOK.gold);
      this.text(c, `+${this.perfectPts}`, cx, cy + 150 - up, 40, LOOK.ink);
      c.globalAlpha = 1;
    }
  }

  private drawBackdrop(c: CanvasRenderingContext2D) {
    const W = this.W, H = this.H;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, LOOK.bg); g.addColorStop(0.62, LOOK.panel); g.addColorStop(1, '#4B2455');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const glow = c.createRadialGradient(W / 2, H, 10, W / 2, H, H * 0.55);
    glow.addColorStop(0, 'rgba(255,77,141,.28)'); glow.addColorStop(1, 'rgba(255,77,141,0)');
    c.fillStyle = glow; c.fillRect(0, 0, W, H);
    for (const st of this.stars) {
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(this.t * 1.3 + st.p));
      c.globalAlpha = tw * 0.9; c.fillStyle = LOOK.ink;
      c.beginPath(); c.arc(st.x * W, st.y * H, st.r, 0, 6.2832); c.fill();
    }
    c.globalAlpha = 1;
    // city skyline silhouette with a few lit windows
    const base = H + 2, maxH = Math.min(120, H * 0.15);
    c.fillStyle = LOOK.skyline;
    for (const b of this.towers) c.fillRect(b.x * W, base - b.h * maxH, b.w * W + 1, b.h * maxH);
    c.fillStyle = LOOK.gold;
    for (const b of this.towers) {
      const bh = b.h * maxH, cols = Math.max(1, Math.floor((b.w * W) / 9)), rows = Math.floor(bh / 11);
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        const on = ((b.win * 31 + r * 17 + q * 7) % 5) === 0;
        if (!on) continue;
        c.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(this.t * 0.8 + r + q * 2 + b.win));
        c.fillRect(b.x * W + 3 + q * 9, base - bh + 4 + r * 11, 3, 4);
      }
    }
    c.globalAlpha = 1;
  }

  /** Glowing dot with a tail pointing against its drift. */
  private drawShell(c: CanvasRenderingContext2D, kind: Kind, vx: number, vy: number, x: number, y: number, r: number, i: number, spent = false) {
    const sp = Math.sqrt(vx * vx + vy * vy) || 1, dx = -vx / sp, dy = -vy / sp;
    const col = spent ? LOOK.spent : kind === 'peony' ? LOOK.pink : LOOK.gold;
    const rgb = spent ? '138,132,150' : kind === 'peony' ? '255,77,141' : '255,182,39';
    for (let j = 5; j >= 1; j--) {
      c.globalAlpha = 0.16 * (6 - j) / 5;
      c.fillStyle = col;
      c.beginPath(); c.arc(x + dx * j * r * 0.75, y + dy * j * r * 0.75, r * (0.85 - j * 0.1), 0, 6.2832); c.fill();
    }
    const pulse = 1 + 0.12 * Math.sin(this.t * 4 + i);
    const g = c.createRadialGradient(x, y, 0, x, y, r * 2.8 * pulse);
    g.addColorStop(0, `rgba(${rgb},.55)`); g.addColorStop(1, `rgba(${rgb},0)`);
    c.globalAlpha = 1; c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r * 2.8 * pulse, 0, 6.2832); c.fill();
    c.fillStyle = col; c.beginPath(); c.arc(x, y, r * 0.8, 0, 6.2832); c.fill();
    c.fillStyle = spent ? LOOK.spent : LOOK.ink; c.beginPath(); c.arc(x, y, r * 0.42, 0, 6.2832); c.fill();
    if (kind === 'crossette' && !spent) { // a tiny + marks it
      c.strokeStyle = LOOK.ink; c.lineWidth = Math.max(1.5, r * 0.16);
      c.beginPath(); c.moveTo(x - r * 1.5, y); c.lineTo(x + r * 1.5, y); c.moveTo(x, y - r * 1.5); c.lineTo(x, y + r * 1.5); c.stroke();
    }
    c.globalAlpha = 1;
  }

  private drawDud(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
    c.fillStyle = '#5B4A78';
    c.beginPath(); c.arc(x, y, r * 0.85, 0, 6.2832); c.fill();
    c.fillStyle = '#34264F';
    c.beginPath(); c.arc(x + r * 0.2, y + r * 0.15, r * 0.5, 0, 6.2832); c.fill();
    c.strokeStyle = LOOK.smoke; c.lineWidth = 1.5; c.globalAlpha = 0.7;
    c.setLineDash([3, 4]); c.beginPath(); c.arc(x, y, r * 1.35, 0, 6.2832); c.stroke(); c.setLineDash([]);
    c.globalAlpha = 1;
  }

  private drawSmoke(c: CanvasRenderingContext2D, m: Smoke) {
    const k = this.k, x = m.x * k + this.ox, y = m.y * k + this.oy, a = Math.max(0, 1 - m.t / 1.5);
    for (let j = 0; j < 5; j++) {
      const ang = j * 1.26, rr = 8 + m.t * 26, dx = Math.cos(ang) * rr * 0.5, dy = Math.sin(ang) * rr * 0.4 - m.t * 22;
      c.globalAlpha = a * 0.5; c.fillStyle = LOOK.smoke;
      c.beginPath(); c.arc(x + dx, y + dy, 7 + m.t * 16 + j, 0, 6.2832); c.fill();
    }
    c.globalAlpha = 1;
  }

  private drawBurst(c: CanvasRenderingContext2D, f: Fx) {
    const k = this.k, x = f.x * k + this.ox, y = f.y * k + this.oy;
    const grow = Math.min(1, f.t / BURST_S), fade = f.t < BURST_S ? 1 : Math.max(0, 1 - (f.t - BURST_S) / 0.5);
    const reach = f.reach * k * grow;
    const rgb = f.color === LOOK.gold ? '255,182,39' : f.color === LOOK.pink ? '255,77,141' : '255,244,224';
    if (f.kind === 'crossette') {
      const half = 6 * k + 4;
      c.lineCap = 'round';
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const g = c.createLinearGradient(x, y, x + dx * reach, y + dy * reach);
        g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(1, `rgba(${rgb},${0.95 * fade})`);
        c.strokeStyle = g; c.lineWidth = half;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + dx * reach, y + dy * reach); c.stroke();
        c.fillStyle = `rgba(255,244,224,${fade})`;
        c.beginPath(); c.arc(x + dx * reach, y + dy * reach, half * 0.6, 0, 6.2832); c.fill();
      }
      return;
    }
    if (reach < 1) return;
    const g = c.createRadialGradient(x, y, reach * 0.55, x, y, reach);
    g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(1, `rgba(${rgb},${0.34 * fade})`);
    c.fillStyle = g; c.beginPath(); c.arc(x, y, reach, 0, 6.2832); c.fill();
    c.strokeStyle = `rgba(${rgb},${0.9 * fade})`; c.lineWidth = f.kind === 'peony' ? 7 : 5;
    c.beginPath(); c.arc(x, y, reach, 0, 6.2832); c.stroke();
    c.strokeStyle = `rgba(255,244,224,${0.55 * fade})`; c.lineWidth = 2;
    c.beginPath(); c.arc(x, y, reach * 0.97, 0, 6.2832); c.stroke();
  }
}

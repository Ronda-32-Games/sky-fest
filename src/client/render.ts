/**
 * Renderer: crisp polar morning (brief Look identity). Penguins, seals, walruses, bears,
 * whales, ice and water
 * are drawn in code. It only reads the state, so Math.random is fine here.
 */
import { blockedAt, cellsOf, DX, DY, type GameState, type Piece, type SimEvent } from '../rules/index.ts';

export const LOOK = {
  sky: '#CFEFFF', panel: '#FFFFFF', ink: '#12324F', primary: '#FF7A2F', accent: '#2F6FED',
  sea: '#2F6FED', seaDeep: '#1D4FB8', ice: '#F4FCFF', iceEdge: '#9FDDF5', seal: '#8FA6B8',
};
const TITLE = '"Lilita One", "Nunito", system-ui, sans-serif';
const FLOE = { top: 240, size: 660 };
/** Colours of the big animals (round = corner radius in cells). */
const BIG = {
  seal: { body: '#8FA6B8', belly: '#C9D6E0', dark: '#5E7487', nose: '#12324F', round: 0.4 },
  walrus: { body: '#B07A55', belly: '#D6A57E', dark: '#7E5236', nose: '#5A3620', round: 0.38 },
  bear: { body: '#FFF6E6', belly: '#FFFFFF', dark: '#E9DCC2', nose: '#12324F', round: 0.42 },
  whale: { body: '#3D5A99', belly: '#BCD3F2', dark: '#2A4073', nose: '#12324F', round: 0.45 },
} as const;

interface Dive { p: Piece; n: number; t: number; dur: number; splashed: boolean }
interface Bonk { dist: number; t: number }
interface Drop { x: number; y: number; vx: number; vy: number; life: number; c: string; size: number }
interface Ring { x: number; y: number; t: number }
interface Floater { x: number; y: number; txt: string; life: number; c: string; size: number }

export function geom(n: number) {
  const cell = Math.min(104, Math.floor(FLOE.size / n));
  return { cell, x0: 360 - (n * cell) / 2, y0: FLOE.top + (FLOE.size - n * cell) / 2 };
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private W = 0; private H = 0; private dpr = 1;
  private k = 1; private ox = 0; private oy = 0;
  private t = 0;
  private dives: Dive[] = [];
  private bonks = new Map<number, Bonk>();
  private drops: Drop[] = [];
  private rings: Ring[] = [];
  private floaters: Floater[] = [];
  private floeIn = 0;
  private shake = 0;
  /** penguin that hops before the first tap */
  private hint: number | null = null;
  /** true while the ghost demo plays (it has its own finger, so no hint) */
  demo = false;

  constructor(private cv: HTMLCanvasElement) {
    this.ctx = cv.getContext('2d', { alpha: false })!;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 2.5);
    this.W = this.cv.clientWidth; this.H = this.cv.clientHeight;
    this.cv.width = Math.round(this.W * this.dpr); this.cv.height = Math.round(this.H * this.dpr);
  }

  private fit(s: GameState) {
    this.k = Math.min(this.W / s.rules.fieldW, this.H / s.rules.fieldH);
    this.ox = (this.W / this.k - s.rules.fieldW) / 2;
    this.oy = (this.H / this.k - s.rules.fieldH) / 2;
  }

  reset(_s: GameState) {
    this.dives = []; this.bonks.clear(); this.drops = []; this.rings = []; this.floaters = [];
    this.floeIn = 1; this.shake = 0; this.hint = null;
  }

  /** Big "GO!" when the real game starts right after the demo. */
  go() {
    this.floaters.push({ x: 360, y: FLOE.top + FLOE.size / 2, txt: 'GO!', life: 1, c: LOOK.primary, size: 120 });
  }

  /** Floe cell under a screen point, or null. */
  cellAt(clientX: number, clientY: number, s: GameState): { x: number; y: number } | null {
    this.fit(s);
    const fx = clientX / this.k - this.ox, fy = clientY / this.k - this.oy;
    const g = geom(s.n);
    const x = Math.floor((fx - g.x0) / g.cell), y = Math.floor((fy - g.y0) / g.cell);
    return x >= 0 && y >= 0 && x < s.n && y < s.n ? { x, y } : null;
  }

  /** Screen point of a cell centre (for the tutorial finger). */
  screenOf(s: GameState, x: number, y: number): { x: number; y: number } {
    this.fit(s);
    const g = geom(s.n);
    return { x: (g.x0 + (x + 0.5) * g.cell + this.ox) * this.k, y: (g.y0 + (y + 0.5) * g.cell + this.oy) * this.k };
  }

  onEvents(evs: SimEvent[], s: GameState) {
    for (const e of evs) {
      switch (e.type) {
        case 'dive': {
          const g = geom(e.n);
          const toEdge = e.piece.dir === 0 ? e.piece.y + 1 : e.piece.dir === 1 ? e.n - e.piece.x : e.piece.dir === 2 ? e.n - e.piece.y : e.piece.x + 1;
          const px = (toEdge + 0.6) * g.cell;
          this.dives.push({ p: e.piece, n: e.n, t: 0, dur: Math.max(0.12, px / 1500), splashed: false });
          this.hint = null;
          break;
        }
        case 'bonk': {
          this.bonks.set(e.piece.id, { dist: e.dist, t: 0 });
          this.floaters.push({ x: 360 + (Math.random() - 0.5) * 220, y: 150 + Math.random() * 30, txt: '-3 s', life: 1, c: '#E8323C', size: 54 });
          this.shake = 0.5;
          this.hint = null;
          break;
        }
        case 'clear': {
          this.floaters.push({ x: 360, y: FLOE.top + FLOE.size / 2, txt: 'FLOE CLEAR!', life: 1.3, c: LOOK.primary, size: 62 });
          this.floaters.push({ x: 360, y: FLOE.top + FLOE.size / 2 + 66, txt: `+${e.bonus}`, life: 1.3, c: LOOK.accent, size: 40 });
          break;
        }
        case 'floe': this.floeIn = 1; break;
      }
    }
    void s;
  }

  private splash(x: number, y: number) {
    this.rings.push({ x, y, t: 0 });
    for (let i = 0; i < 12; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 260 + Math.random() * 260;
      this.drops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.6 + Math.random() * 0.3, c: i % 3 ? '#FFFFFF' : '#9FDDF5', size: 6 + Math.random() * 5 });
    }
  }

  draw(s: GameState, dtS: number) {
    const c = this.ctx;
    this.t += dtS;
    this.fit(s);
    this.floeIn = Math.max(0, this.floeIn - dtS * 3);
    this.shake = Math.max(0, this.shake - dtS * 2.5);

    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const grd = c.createLinearGradient(0, 0, 0, this.H);
    grd.addColorStop(0, LOOK.sky); grd.addColorStop(0.16, '#8FD4FA'); grd.addColorStop(0.5, LOOK.sea); grd.addColorStop(1, LOOK.seaDeep);
    c.fillStyle = grd; c.fillRect(0, 0, this.W, this.H);
    const sh = this.shake * this.shake * 12;
    c.setTransform(this.dpr * this.k, 0, 0, this.dpr * this.k, this.dpr * this.k * (this.ox + (Math.random() - 0.5) * sh), this.dpr * this.k * (this.oy + (Math.random() - 0.5) * sh));

    this.waves(s);
    this.floe(s, dtS);
    this.diving(dtS);
    this.effects(dtS);
  }

  private waves(s: GameState) {
    const c = this.ctx;
    c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 4; c.lineCap = 'round';
    for (let row = 0; row < 14; row++) {
      const y = 200 + row * 80, off = ((this.t * 30 + row * 57) % 160);
      for (let x = -160 + off; x < s.rules.fieldW + 160; x += 160) {
        c.beginPath(); c.arc(x, y, 22, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
      }
    }
  }

  private floe(s: GameState, dtS: number) {
    const c = this.ctx, g = geom(s.n);
    const slide = this.floeIn * this.floeIn * 700;
    c.save();
    c.translate(slide, Math.sin(this.t * 1.6) * 3);
    const pad = 18, w = s.n * g.cell;
    // shadow in the water
    c.fillStyle = 'rgba(18,50,79,0.25)';
    c.beginPath(); c.roundRect(g.x0 - pad + 6, g.y0 - pad + 16, w + pad * 2, w + pad * 2, 34); c.fill();
    // slab side, then top
    c.fillStyle = LOOK.iceEdge; c.strokeStyle = LOOK.ink; c.lineWidth = 4;
    c.beginPath(); c.roundRect(g.x0 - pad, g.y0 - pad + 10, w + pad * 2, w + pad * 2, 34); c.fill(); c.stroke();
    c.fillStyle = LOOK.ice;
    c.beginPath(); c.roundRect(g.x0 - pad, g.y0 - pad, w + pad * 2, w + pad * 2, 34); c.fill(); c.stroke();
    // grid of faint cracks
    c.strokeStyle = 'rgba(47,111,237,0.10)'; c.lineWidth = 2;
    for (let i = 1; i < s.n; i++) {
      c.beginPath(); c.moveTo(g.x0 + i * g.cell, g.y0 + 6); c.lineTo(g.x0 + i * g.cell, g.y0 + w - 6); c.stroke();
      c.beginPath(); c.moveTo(g.x0 + 6, g.y0 + i * g.cell); c.lineTo(g.x0 + w - 6, g.y0 + i * g.cell); c.stroke();
    }
    // the hopping hint penguin before the first tap
    if (s.taps === 0 && !s.ended && !this.demo) {
      if (this.hint === null || !s.pieces.some(p => p.id === this.hint)) {
        const free = s.pieces.filter(p => p.kind === 'penguin' && !blockedAt(s, p));
        this.hint = free.length ? free[Math.floor(free.length / 2)]!.id : null;
      }
    } else this.hint = null;

    const sorted = s.pieces.slice().sort((a, b) => a.y - b.y);
    for (const p of sorted) {
      let ox = 0, oy = 0;
      const b = this.bonks.get(p.id);
      if (b) {
        b.t += dtS;
        const T = 0.32, u = Math.min(1, b.t / T);
        const reach = (b.dist + 0.25) * g.cell;
        const d = u < 0.4 ? reach * (u / 0.4) : reach * (1 - (u - 0.4) / 0.6);
        ox = DX[p.dir] * d; oy = DY[p.dir] * d;
        if (u >= 1) this.bonks.delete(p.id);
        if (b.t - dtS < T * 0.4 && b.t >= T * 0.4) {
          const hx = g.x0 + (p.x + 0.5) * g.cell + ox + DX[p.dir] * g.cell * 0.4, hy = g.y0 + (p.y + 0.5) * g.cell + oy + DY[p.dir] * g.cell * 0.4;
          for (let i = 0; i < 6; i++) this.drops.push({ x: hx, y: hy, vx: (Math.random() - 0.5) * 400, vy: (Math.random() - 0.5) * 400, life: 0.4, c: '#FFD23F', size: 7 });
        }
      }
      if (p.id === this.hint) oy -= Math.abs(Math.sin(this.t * 7)) * g.cell * 0.18;
      this.piece(p, g, ox, oy, p.id === this.hint, b ? 1 : 0);
    }
    c.restore();
    if (this.hint !== null) {
      const p = s.pieces.find(q => q.id === this.hint);
      if (p) this.hand(g.x0 + (p.x + 0.85) * g.cell, g.y0 + (p.y + 1.05) * g.cell + Math.sin(this.t * 7) * 6);
    }
  }

  /** Draws a penguin or a seal at its cells, offset by (ox, oy). */
  private piece(p: Piece, g: { cell: number; x0: number; y0: number }, ox: number, oy: number, glow: boolean, hurt: number) {
    const c = this.ctx, cell = g.cell;
    const cells = cellsOf(p);
    const hx = g.x0 + (p.x + 0.5) * cell + ox, hy = g.y0 + (p.y + 0.5) * cell + oy;
    if (p.kind !== 'penguin') {
      // body box over all its cells
      const xs = cells.map(([x]) => x), ys = cells.map(([, y]) => y);
      const bx = g.x0 + Math.min(...xs) * cell + ox, by = g.y0 + Math.min(...ys) * cell + oy;
      const bw = (Math.max(...xs) - Math.min(...xs) + 1) * cell, bh = (Math.max(...ys) - Math.min(...ys) + 1) * cell;
      const cx = bx + bw / 2, cy = by + bh / 2;
      const ins = cell * 0.1;
      const style = BIG[p.kind];
      c.fillStyle = 'rgba(18,50,79,0.2)';
      c.beginPath(); c.roundRect(bx + ins, by + ins + cell * 0.12, bw - ins * 2, bh - ins * 2, cell * style.round); c.fill();
      // tail fluke of the whale / flippers of the seal, behind the body
      if (p.kind === 'whale' || p.kind === 'seal') {
        const [tx, ty] = cells[cells.length - 1]!;
        const fx = g.x0 + (tx + 0.5) * cell + ox - DX[p.dir] * cell * 0.3, fy = g.y0 + (ty + 0.5) * cell + oy - DY[p.dir] * cell * 0.3;
        c.save(); c.translate(fx, fy); c.rotate((p.dir * Math.PI) / 2);
        c.fillStyle = style.dark; c.strokeStyle = LOOK.ink; c.lineWidth = 3;
        const w = cell * (p.kind === 'whale' ? 0.42 : 0.26);
        c.beginPath(); c.moveTo(0, -w * 0.3); c.quadraticCurveTo(-w * 1.3, w * 0.2, -w * 1.1, w * 0.8); c.quadraticCurveTo(0, w * 0.4, w * 1.1, w * 0.8); c.quadraticCurveTo(w * 1.3, w * 0.2, 0, -w * 0.3); c.fill(); c.stroke();
        c.restore();
      }
      c.fillStyle = style.body; c.strokeStyle = LOOK.ink; c.lineWidth = 4;
      c.beginPath(); c.roundRect(bx + ins, by + ins, bw - ins * 2, bh - ins * 2, cell * style.round); c.fill(); c.stroke();
      // belly patch
      c.fillStyle = style.belly;
      c.beginPath(); c.ellipse(cx - DX[p.dir] * cell * 0.15, cy - DY[p.dir] * cell * 0.15, bw / 2 - cell * 0.3, bh / 2 - cell * 0.3, 0, 0, Math.PI * 2); c.fill();
      if (p.kind === 'bear') {
        // ears on the head side
        const ex = cx + DX[p.dir] * (bw / 2 - ins * 1.5), ey = cy + DY[p.dir] * (bh / 2 - ins * 1.5);
        for (const sgn of [-1, 1]) {
          const px = ex + DY[p.dir] * sgn * cell * 0.55, py = ey - DX[p.dir] * sgn * cell * 0.55;
          c.fillStyle = style.body; c.beginPath(); c.arc(px, py, cell * 0.2, 0, Math.PI * 2); c.fill(); c.stroke();
          c.fillStyle = '#F4B6C2'; c.beginPath(); c.arc(px, py, cell * 0.09, 0, Math.PI * 2); c.fill();
        }
      }
      if (p.kind === 'whale') {
        // spout over the blowhole
        const sx = cx + DX[p.dir] * cell * 0.2, sy = cy + DY[p.dir] * cell * 0.2 - cell * 0.1;
        const k = 0.5 + 0.5 * Math.sin(this.t * 3 + p.id);
        c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 4; c.lineCap = 'round';
        for (const sgn of [-1, 0, 1]) { c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx + sgn * cell * 0.25, sy - cell * (0.3 + 0.15 * k), sx + sgn * cell * 0.4, sy - cell * 0.15); c.stroke(); }
      }
      // face near the head edge
      const hr = cell * (p.kind === 'bear' ? 0.5 : 0.36);
      const fx = p.kind === 'bear' ? cx + DX[p.dir] * bw * 0.18 : hx, fy = p.kind === 'bear' ? cy + DY[p.dir] * bh * 0.18 : hy;
      this.face(fx, fy, hr, p.dir, null, hurt, style.nose);
      if (p.kind === 'walrus') {
        // tusks and whiskers
        c.fillStyle = '#FFFFFF'; c.strokeStyle = LOOK.ink; c.lineWidth = 2;
        for (const sgn of [-1, 1]) {
          const tx = fx + DY[p.dir] * sgn * hr * 0.3 + DX[p.dir] * hr * 0.5, ty = fy - DX[p.dir] * sgn * hr * 0.3 + DY[p.dir] * hr * 0.5 + hr * 0.3;
          c.beginPath(); c.moveTo(tx - 3, ty); c.lineTo(tx + 3, ty); c.lineTo(tx + DX[p.dir] * hr * 0.4, ty + hr * 0.55 + DY[p.dir] * hr * 0.2); c.closePath(); c.fill(); c.stroke();
        }
      }
      const ax = (Math.abs(DX[p.dir]) ? cx - DX[p.dir] * bw * 0.22 : cx), ay = (Math.abs(DY[p.dir]) ? cy - DY[p.dir] * bh * 0.22 : cy + cell * 0.2);
      // arrow on the second cell (whale middle, walrus other half), bear and seal on the body
      const mid = p.kind === 'whale' || p.kind === 'walrus';
      this.arrow(mid ? g.x0 + (cells[1]![0] + 0.5) * cell + ox : ax, mid ? g.y0 + (cells[1]![1] + 0.5) * cell + oy : ay, p.dir, cell * 0.38, glow);
      return;
    }
    const r = cell * 0.42;
    c.fillStyle = 'rgba(18,50,79,0.2)';
    c.beginPath(); c.ellipse(hx, hy + r * 0.85, r * 0.9, r * 0.35, 0, 0, Math.PI * 2); c.fill();
    // feet
    c.fillStyle = LOOK.primary;
    c.beginPath(); c.ellipse(hx - r * 0.38, hy + r * 0.88, r * 0.28, r * 0.16, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(hx + r * 0.38, hy + r * 0.88, r * 0.28, r * 0.16, 0, 0, Math.PI * 2); c.fill();
    // body and belly
    c.fillStyle = LOOK.ink;
    c.beginPath(); c.ellipse(hx, hy, r * 0.88, r, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#FFFFFF';
    c.beginPath(); c.ellipse(hx, hy + r * 0.2, r * 0.6, r * 0.72, 0, 0, Math.PI * 2); c.fill();
    this.face(hx, hy - r * 0.48, r * 0.6, p.dir, null, hurt);
    // the arrow is what players read: as big as the belly allows
    this.arrow(hx, hy + r * 0.36, p.dir, r * 0.56, glow);
  }

  /** Eyes and beak looking towards dir. */
  private face(x: number, y: number, r: number, dir: number, skin: string | null, hurt: number, nose: string | null = null) {
    const c = this.ctx;
    const lx = DX[dir as 0] * r * 0.25, ly = DY[dir as 0] * r * 0.2;
    if (skin) { c.fillStyle = skin; c.beginPath(); c.arc(x, y, r * 0.95, 0, Math.PI * 2); c.fill(); c.strokeStyle = LOOK.ink; c.lineWidth = 3; c.stroke(); }
    for (const sx of [-1, 1]) {
      c.fillStyle = '#FFFFFF';
      c.beginPath(); c.arc(x + sx * r * 0.36 + lx * 0.5, y + ly * 0.5, r * 0.24, 0, Math.PI * 2); c.fill();
      c.fillStyle = LOOK.ink;
      if (hurt) { c.font = `${Math.round(r * 0.4)}px ${TITLE}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('x', x + sx * r * 0.36, y); }
      else { c.beginPath(); c.arc(x + sx * r * 0.36 + lx, y + ly, r * 0.12, 0, Math.PI * 2); c.fill(); }
    }
    if (nose) { c.fillStyle = nose; c.beginPath(); c.ellipse(x + lx * 1.4, y + r * 0.35 + ly * 1.2, r * 0.2, r * 0.14, 0, 0, Math.PI * 2); c.fill(); return; }
    c.fillStyle = LOOK.primary;
    c.beginPath();
    const bx = x + lx * 1.4, by = y + r * 0.3 + ly * 1.2;
    c.moveTo(bx - r * 0.2, by - r * 0.06); c.lineTo(bx + r * 0.2, by - r * 0.06); c.lineTo(bx + DX[dir as 0] * r * 0.25, by + r * 0.2 + DY[dir as 0] * r * 0.15);
    c.closePath(); c.fill();
  }

  /** Direction chevron (the thing players read). */
  private arrow(x: number, y: number, dir: number, size: number, glow: boolean) {
    const c = this.ctx;
    c.save(); c.translate(x, y); c.rotate((dir * Math.PI) / 2);
    if (glow) { c.shadowColor = LOOK.primary; c.shadowBlur = 18; }
    c.fillStyle = LOOK.primary; c.strokeStyle = LOOK.ink; c.lineWidth = Math.max(3, size * 0.16); c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(0, -size); c.lineTo(size * 0.95, size * 0.2); c.lineTo(size * 0.35, size * 0.2); c.lineTo(size * 0.35, size * 0.85);
    c.lineTo(-size * 0.35, size * 0.85); c.lineTo(-size * 0.35, size * 0.2); c.lineTo(-size * 0.95, size * 0.2); c.closePath();
    c.fill(); c.shadowBlur = 0; c.stroke();
    c.restore();
  }

  private diving(dtS: number) {
    for (const d of this.dives) {
      d.t += dtS;
      const g = geom(d.n);
      const u = Math.min(1, d.t / d.dur);
      const toEdge = d.p.dir === 0 ? d.p.y + 1 : d.p.dir === 1 ? d.n - d.p.x : d.p.dir === 2 ? d.n - d.p.y : d.p.x + 1;
      const dist = (toEdge + 0.6) * g.cell * u * u;
      const ox = DX[d.p.dir] * dist, oy = DY[d.p.dir] * dist;
      if (u < 1) this.piece(d.p, g, ox, oy, false, 0);
      else if (!d.splashed) {
        d.splashed = true;
        this.splash(g.x0 + (d.p.x + 0.5) * g.cell + ox, g.y0 + (d.p.y + 0.5) * g.cell + oy);
      }
    }
    this.dives = this.dives.filter(d => !d.splashed);
  }

  private hand(x: number, y: number) {
    const c = this.ctx;
    c.save(); c.translate(x, y); c.rotate(-0.4);
    c.fillStyle = '#FFFFFF'; c.strokeStyle = LOOK.ink; c.lineWidth = 3;
    c.beginPath(); c.roundRect(-9, -34, 18, 40, 9); c.fill(); c.stroke();
    c.beginPath(); c.roundRect(-16, 0, 32, 34, 12); c.fill(); c.stroke();
    c.restore();
  }

  private effects(dtS: number) {
    const c = this.ctx;
    for (const r of this.rings) {
      r.t += dtS;
      c.globalAlpha = Math.max(0, 1 - r.t / 0.6);
      c.strokeStyle = '#FFFFFF'; c.lineWidth = 5;
      c.beginPath(); c.ellipse(r.x, r.y, 20 + r.t * 120, 8 + r.t * 40, 0, 0, Math.PI * 2); c.stroke();
    }
    this.rings = this.rings.filter(r => r.t < 0.6);
    for (const p of this.drops) {
      p.life -= dtS; p.x += p.vx * dtS; p.y += p.vy * dtS; p.vy += 1200 * dtS;
      c.globalAlpha = Math.max(0, Math.min(1, p.life * 2.5));
      c.fillStyle = p.c; c.beginPath(); c.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2); c.fill();
    }
    this.drops = this.drops.filter(p => p.life > 0);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const f of this.floaters) {
      f.life -= dtS; f.y -= 50 * dtS;
      c.globalAlpha = Math.max(0, Math.min(1, f.life * 2));
      c.font = `${f.size}px ${TITLE}`;
      c.lineWidth = 9; c.strokeStyle = LOOK.ink; c.strokeText(f.txt, f.x, f.y);
      c.fillStyle = f.c; c.fillText(f.txt, f.x, f.y);
    }
    this.floaters = this.floaters.filter(f => f.life > 0);
    c.globalAlpha = 1;
  }
}

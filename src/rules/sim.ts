/**
 * The game. Fixed 1/60 s steps (ticks). The only input is "tapped cell (x, y) at
 * tick N", encoded as tick * 64 + y * 8 + x, so a run is (seed, taps). The phone
 * plays it and the server replays it with this same file.
 *
 * Rules:
 * - An ice floe of n x n cells holds animals, each facing a direction:
 *   penguin (1 cell), seal (2 in a line along its way), walrus (2 side by side, across
 *   its way), polar bear (2x2) and whale (3 in a line).
 * - Tap an animal: if no other animal is between any of its cells and the edge in its
 *   direction, it dives into the sea (10 points per cell). Otherwise it bonks and stays:
 *   the round ends 3 s earlier.
 * - Empty floe: +50 and the next, bigger floe comes in. Round: 60 s minus crashes.
 * - Floes are built in reverse removal order, so every floe can be emptied.
 *
 * Integers only: identical in every JavaScript engine.
 */
import type { Rules } from './config.ts';
import { mix, mulberry32, type Rng } from './rng.ts';

export type Dir = 0 | 1 | 2 | 3; // 0 up, 1 right, 2 down, 3 left
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

export type Kind = 'penguin' | 'seal' | 'walrus' | 'bear' | 'whale';
export const KINDS: readonly Kind[] = ['penguin', 'seal', 'walrus', 'bear', 'whale'];

/** Cells of each animal facing up, relative to its head cell (y grows downwards). */
export const SHAPES: Record<Kind, readonly (readonly [number, number])[]> = {
  penguin: [[0, 0]],
  seal: [[0, 0], [0, 1]],
  walrus: [[0, 0], [1, 0]],
  bear: [[0, 0], [1, 0], [0, 1], [1, 1]],
  whale: [[0, 0], [0, 1], [0, 2]],
};

export interface Piece {
  id: number;
  kind: Kind;
  /** head cell: the shape's (0, 0) */
  x: number;
  y: number;
  dir: Dir;
}

export type SimEvent =
  | { type: 'dive'; piece: Piece; points: number; n: number }
  | { type: 'bonk'; piece: Piece; dist: number; blocker: number }
  | { type: 'clear'; floe: number; bonus: number }
  | { type: 'floe'; floe: number; n: number }
  | { type: 'end'; cause: 'time' };

export interface GameState {
  readonly rules: Rules;
  readonly seed: number;
  tick: number;
  /** index of the current floe (0-based) */
  floeNo: number;
  n: number;
  pieces: Piece[];
  /** cell → piece id (0 = empty), n x n */
  board: number[];
  endTick: number;
  score: number;
  floes: number;
  animals: number;
  crashes: number;
  taps: number;
  nextId: number;
  ended: boolean;
  endCause: 'time' | null;
  checksum: number;
  /** null = do not keep events (server) */
  events: SimEvent[] | null;
}

function hashInt(h: number, v: number): number {
  h = Math.imul(h ^ (v & 0xff), 16777619);
  h = Math.imul(h ^ ((v >>> 8) & 0xff), 16777619);
  h = Math.imul(h ^ ((v >>> 16) & 0xff), 16777619);
  return Math.imul(h ^ (v >>> 24), 16777619) >>> 0;
}

function emit(s: GameState, e: SimEvent) {
  if (s.events) s.events.push(e);
}

/** Rotates an up-facing offset to face dir (clockwise quarter turns). */
function rot(dx: number, dy: number, dir: Dir): [number, number] {
  switch (dir) {
    case 0: return [dx, dy];
    case 1: return [-dy, dx];
    case 2: return [-dx, -dy];
    default: return [dy, -dx];
  }
}

/** Cells of a piece, head first. */
export function cellsOf(p: Piece): [number, number][] {
  return SHAPES[p.kind].map(([dx, dy]) => { const [rx, ry] = rot(dx, dy, p.dir); return [p.x + rx, p.y + ry]; });
}

/** Cells between the piece and the edge in its direction (its own cells excluded). */
export function pathOf(p: Piece, n: number): [number, number][] {
  const own = new Set(cellsOf(p).map(([x, y]) => y * 64 + x));
  const seen = new Set<number>();
  const out: [number, number][] = [];
  for (const [cx, cy] of cellsOf(p)) {
    let x = cx + DX[p.dir], y = cy + DY[p.dir];
    while (x >= 0 && y >= 0 && x < n && y < n) {
      const k = y * 64 + x;
      if (!own.has(k) && !seen.has(k)) { seen.add(k); out.push([x, y]); }
      x += DX[p.dir]; y += DY[p.dir];
    }
  }
  return out;
}

export interface FloeSpec { n: number; penguin: number; seal: number; walrus: number; bear: number; whale: number }

export function specFor(floeNo: number, r: Rules): FloeSpec {
  return r.floes[Math.min(floeNo, r.floes.length - 1)]! as FloeSpec;
}

export const pieceCount = (spec: FloeSpec) => KINDS.reduce((n, k) => n + spec[k], 0);

/**
 * Builds a floe in reverse removal order: each new piece's path to the edge avoids all
 * pieces placed before it (those leave after it), so removing them newest-first always
 * works. Big animals go first (they leave last), and placements that block earlier
 * pieces' paths are preferred, to make chains.
 */
export function makeFloe(spec: FloeSpec, rnd: Rng, firstId: number): Piece[] {
  const n = spec.n;
  const occ = new Array<number>(n * n).fill(0);
  /** how many earlier pieces have each cell on their way out */
  const cover = new Array<number>(n * n).fill(0);
  const placed: Piece[] = [];
  const queue: Kind[] = [];
  for (const k of ['whale', 'bear', 'walrus', 'seal'] as Kind[]) for (let i = 0; i < spec[k]; i++) queue.push(k);
  // big ones mostly first (they leave last), penguins spread in between
  for (let i = 0; i < spec.penguin; i++) queue.splice(Math.floor(rnd() * (queue.length + 1) * 0.3) + Math.floor(queue.length * 0.7 * (i / Math.max(1, spec.penguin))), 0, 'penguin');
  let id = firstId;
  for (const kind of queue) {
    let best: Piece | null = null, bestScore = -1;
    for (let tries = 0; tries < 60; tries++) {
      const dir = Math.floor(rnd() * 4) as Dir;
      const p: Piece = { id, kind, x: Math.floor(rnd() * n), y: Math.floor(rnd() * n), dir };
      const cells = cellsOf(p);
      let ok = true, blocks = 0;
      for (const [cx, cy] of cells) {
        if (cx < 0 || cy < 0 || cx >= n || cy >= n || occ[cy * n + cx]) { ok = false; break; }
        blocks += cover[cy * n + cx]!;
      }
      if (!ok) continue;
      // its way out must avoid every piece placed before it
      for (const [cx, cy] of cells) {
        let x = cx + DX[dir], y = cy + DY[dir];
        while (ok && x >= 0 && y >= 0 && x < n && y < n) { if (occ[y * n + x]) ok = false; x += DX[dir]; y += DY[dir]; }
        if (!ok) break;
      }
      if (!ok) continue;
      const score = blocks * 4 + Math.floor(rnd() * 3);
      if (score > bestScore) { best = p; bestScore = score; }
    }
    id++;
    if (!best) continue;
    for (const [cx, cy] of cellsOf(best)) occ[cy * n + cx] = best.id;
    for (const [cx, cy] of pathOf(best, n)) cover[cy * n + cx]!++;
    placed.push(best);
  }
  // shuffle ids so the build order does not show in the array order
  return placed.sort((a, b) => ((mix(a.id, 7) >>> 0) - (mix(b.id, 7) >>> 0)));
}

function loadFloe(s: GameState) {
  const spec = specFor(s.floeNo, s.rules);
  const rnd = mulberry32(mix(s.seed, s.floeNo + 1));
  s.n = spec.n;
  s.pieces = makeFloe(spec, rnd, s.nextId);
  s.nextId += pieceCount(spec);
  s.board = new Array<number>(s.n * s.n).fill(0);
  for (const p of s.pieces) for (const [x, y] of cellsOf(p)) s.board[y * s.n + x] = p.id;
  emit(s, { type: 'floe', floe: s.floeNo, n: s.n });
}

export function newGame(seed: number, rules: Rules, withEvents = false): GameState {
  const s: GameState = {
    rules, seed: seed >>> 0, tick: 0, floeNo: 0, n: 0, pieces: [], board: [],
    endTick: rules.maxRunTicks, score: 0, floes: 0, animals: 0, crashes: 0, taps: 0, nextId: 1,
    ended: false, endCause: null, checksum: hashInt(0x811c9dc5, seed >>> 0),
    events: withEvents ? [] : null,
  };
  loadFloe(s);
  return s;
}

/** Piece at a cell, or null. */
export function pieceAt(s: GameState, x: number, y: number): Piece | null {
  if (x < 0 || y < 0 || x >= s.n || y >= s.n) return null;
  const id = s.board[y * s.n + x]!;
  return id ? s.pieces.find(p => p.id === id) ?? null : null;
}

/** Free cells before the nearest blocker (and its id), or null if the way out is clear. */
export function blockedAt(s: GameState, p: Piece): { dist: number; blocker: number } | null {
  let best: { dist: number; blocker: number } | null = null;
  for (const [cx, cy] of cellsOf(p)) {
    let x = cx + DX[p.dir], y = cy + DY[p.dir], d = 0;
    while (x >= 0 && y >= 0 && x < s.n && y < s.n) {
      const id = s.board[y * s.n + x]!;
      if (id && id !== p.id) { if (!best || d < best.dist) best = { dist: d, blocker: id }; break; }
      if (!id) d++;
      x += DX[p.dir]; y += DY[p.dir];
    }
  }
  return best;
}

/** Tap a cell (x, y). false = no effect (empty cell or ended). */
export function tap(s: GameState, x: number, y: number): boolean {
  if (s.ended) return false;
  const p = pieceAt(s, x, y);
  if (!p) return false;
  const r = s.rules;
  s.taps++;
  s.checksum = hashInt(hashInt(s.checksum, s.tick), y * 8 + x);
  const block = blockedAt(s, p);
  if (block) {
    s.crashes++;
    s.endTick -= r.crashTicks;
    emit(s, { type: 'bonk', piece: { ...p }, dist: block.dist, blocker: block.blocker });
    if (s.tick >= s.endTick) finish(s);
    return true;
  }
  const points = SHAPES[p.kind].length * r.cellPoints;
  for (const [cx, cy] of cellsOf(p)) s.board[cy * s.n + cx] = 0;
  s.pieces = s.pieces.filter(q => q.id !== p.id);
  s.score += points;
  s.animals++;
  emit(s, { type: 'dive', piece: { ...p }, points, n: s.n });
  if (!s.pieces.length) {
    s.score += r.floeBonus;
    s.floes++;
    s.checksum = hashInt(hashInt(s.checksum, s.tick), s.score);
    emit(s, { type: 'clear', floe: s.floeNo, bonus: r.floeBonus });
    s.floeNo++;
    loadFloe(s);
  }
  return true;
}

function finish(s: GameState) {
  s.ended = true;
  s.endCause = 'time';
  s.checksum = hashInt(hashInt(s.checksum, s.score), s.tick);
  emit(s, { type: 'end', cause: 'time' });
}

/** Advance one tick. */
export function step(s: GameState): void {
  if (s.ended) return;
  s.tick++;
  if (s.tick >= s.endTick) finish(s);
}

/** Seconds left in the round (for the HUD). */
export function secondsLeft(s: GameState): number {
  return Math.max(0, Math.ceil((s.endTick - s.tick) / s.rules.tickHz));
}

export interface Result {
  rulesVersion: string;
  seed: number;
  /** the score */
  score: number;
  /** floes emptied (tie-break) */
  floes: number;
  animals: number;
  crashes: number;
  taps: number;
  cause: 'time';
  ticks: number;
  checksum: number;
}

export function resultOf(s: GameState): Result {
  return {
    rulesVersion: s.rules.rulesVersion, seed: s.seed, score: s.score, floes: s.floes, animals: s.animals,
    crashes: s.crashes, taps: s.taps, cause: 'time', ticks: s.tick, checksum: s.checksum >>> 0,
  };
}

/** Ranking: score, then floes emptied. */
export function compareResults(a: Pick<Result, 'score' | 'floes'>, b: Pick<Result, 'score' | 'floes'>): number {
  return b.score - a.score || b.floes - a.floes;
}

// ---- tap encoding (S8) ---------------------------------------------------
export const TAP_CELLS = 64;
export const encodeTap = (tick: number, x: number, y: number) => tick * TAP_CELLS + y * 8 + x;
export const decodeTap = (v: number) => ({ tick: Math.floor(v / TAP_CELLS), x: v % 8, y: Math.floor((v % TAP_CELLS) / 8) });

/** Pieces that can dive right now. */
export function freePieces(s: GameState): Piece[] {
  return s.pieces.filter(p => !blockedAt(s, p));
}

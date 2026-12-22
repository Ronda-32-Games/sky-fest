/**
 * The game. Fixed steps of tickMs (40 ms, integer milliseconds). A run is (seed, taps),
 * a tap being [roundMs, x, y]: the phone plays it and the server replays it with this file.
 *
 * Rules:
 * - A round is 60 s of back-to-back skies. Each sky is a field of shells drifting slowly
 *   (straight lines the way they point; the sides wrap around, a shell that leaves by the top or bottom is lost). ONE tap per sky: it bursts the nearest shell within
 *   touchR; a tap on empty sky does nothing (not even recorded).
 * - A burst grows a ring to its radius over burstMs; every shell the ring reaches bursts
 *   too (chain). Shell types: normal; peony (ring 1.6x); crossette (a + of 4 short arms
 *   instead of a ring); dud (turns to smoke, never propagates, counts 0).
 *   Sky 1 has normals only; peony from sky 3, crossette from sky 5, dud from sky 7.
 * - The chain ends when no burst is active. After gapMs the next sky starts. The 60 s
 *   clock keeps running during the chain; a chain started before 60 s still finishes.
 * - Points per sky = shells lit, x2 when lit >= the sky's par (solver: best tap over all
 *   shells at sampled times in the first parWindowMs of the sky).
 *
 * Determinism: only + - * / and Math.sqrt/abs/min/max/floor/round, integer state. Shell
 * positions are closed-form integers (milli-units), so they are identical in every engine.
 */
import type { Rules } from './config.ts';
import { mix, mulberry32 } from './rng.ts';

export type Kind = 'normal' | 'peony' | 'crossette' | 'dud';
export const KINDS: readonly Kind[] = ['normal', 'peony', 'crossette', 'dud'];

export interface ShellDef {
  id: number;
  kind: Kind;
  /** start position and velocity (integers: field units, units per second) */
  x0: number; y0: number; vx: number; vy: number;
}

export interface SkyDef {
  /** 0-based sky number inside the round */
  index: number;
  seed: number;
  shells: ShellDef[];
}

export type Tap = [roundMs: number, x: number, y: number];

export type SimEvent =
  | { type: 'sky'; n: number; shells: number }
  | { type: 'tap'; shell: number; x: number; y: number }
  | { type: 'burst'; shell: number; kind: Kind; x: number; y: number; n: number }
  | { type: 'dud'; shell: number; x: number; y: number }
  | { type: 'chainEnd'; lit: number; par: number; perfect: boolean; points: number; dud: boolean }
  | { type: 'end' };

// ---- sky generator ------------------------------------------------------
export function specOf(index: number, r: Rules) {
  return r.skies[Math.min(index, r.skies.length - 1)]!;
}

/** Normal ring radius of a sky. */
export const ringOf = (index: number, r: Rules): number => specOf(index, r).ring;

/** Burst reach of a kind: ring radius, or arm length for the crossette. */
export function reachOf(kind: Kind, index: number, r: Rules): number {
  const ring = ringOf(index, r);
  // crossette arms run across the whole screen
  return kind === 'peony' ? ring * r.peonyMul : kind === 'crossette' ? Math.max(r.fieldW, r.fieldH) : ring;
}

/** Draw radius of a shell (peony is bigger). */
export const shellRadius = (kind: Kind, r: Rules): number => (kind === 'peony' ? r.shellR * r.peonyMul : r.shellR);

export function makeSky(seed: number, index: number, r: Rules): SkyDef {
  const spec = specOf(index, r);
  const sd = mix(seed >>> 0, index + 1) >>> 0;
  const rnd = mulberry32(sd);
  const lo = r.margin, hiX = r.fieldW - r.margin, hiY = r.fieldH - r.margin;
  const xs: number[] = [], ys: number[] = [];
  const free = (x: number, y: number) => {
    for (let j = 0; j < xs.length; j++) {
      const dx = xs[j]! - x, dy = ys[j]! - y;
      if (dx * dx + dy * dy < r.minSep * r.minSep) return false;
    }
    return true;
  };
  const near = spec.ring * 0.9;
  for (let i = 0; i < spec.n; i++) {
    let x = 0, y = 0, ok = false;
    for (let tries = 0; tries < 120 && !ok; tries++) {
      if (i > 0 && tries < 60 && rnd() < r.near) {
        const j = Math.floor(rnd() * i);
        const dx = (rnd() * 2 - 1) * near, dy = (rnd() * 2 - 1) * near;
        if (dx * dx + dy * dy > near * near) continue;
        x = Math.round(xs[j]! + dx); y = Math.round(ys[j]! + dy);
      } else {
        x = lo + Math.floor(rnd() * (hiX - lo + 1)); y = lo + Math.floor(rnd() * (hiY - lo + 1));
      }
      ok = x >= lo && x <= hiX && y >= lo && y <= hiY && free(x, y);
    }
    xs.push(x); ys.push(y);
  }
  const k1 = index + 1;
  const kinds: Kind[] = [];
  for (let i = 0; i < spec.n; i++) {
    const v = rnd();
    let acc = 0, kind: Kind = 'normal';
    if (k1 >= r.intro.dud) { acc += r.mix.dud; if (v < acc) kind = 'dud'; }
    if (kind === 'normal' && k1 >= r.intro.crossette) { acc += r.mix.crossette; if (v < acc) kind = 'crossette'; }
    if (kind === 'normal' && k1 >= r.intro.peony) { acc += r.mix.peony; if (v < acc) kind = 'peony'; }
    kinds.push(kind);
  }
  // the sky that introduces a type always shows one
  for (const t of ['peony', 'crossette', 'dud'] as const) {
    if (k1 === r.intro[t] && !kinds.includes(t)) kinds[Math.floor(rnd() * spec.n)] = t;
  }
  const span = r.speedMax - r.speedMin + 1;
  const shells: ShellDef[] = [];
  for (let i = 0; i < spec.n; i++) {
    const vx = (rnd() < 0.5 ? -1 : 1) * (r.speedMin + Math.floor(rnd() * span));
    const vy = (rnd() < 0.5 ? -1 : 1) * (r.speedMin + Math.floor(rnd() * span));
    shells.push({ id: i, kind: kinds[i]!, x0: xs[i]!, y0: ys[i]!, vx, vy });
  }
  return { index, seed: sd, shells };
}

/** One axis of a shell at sky time t (ms): straight line the way it points, no bounce. Integer milli-units inside. */
function axis(p0: number, v: number, t: number): number {
  return (p0 * 1000 + v * t) / 1000;
}

/** The x axis wraps: a shell that leaves by one side comes back in on the other. */
function axisWrap(p0: number, v: number, t: number, w: number): number {
  const len = w * 1000;
  let u = (p0 * 1000 + v * t) % len;
  if (u < 0) u += len;
  return u / 1000;
}

/** A shell whose centre left by the top or the bottom is lost: it can no longer be tapped or lit. */
export function onField(x: number, y: number, r: Rules): boolean {
  return x >= 0 && x <= r.fieldW && y >= 0 && y <= r.fieldH;
}

/** Position of a shell at `skyMs` since the sky started (while it has not burst). */
export function shellPos(sh: ShellDef, skyMs: number, r: Rules): { x: number; y: number } {
  return {
    x: axisWrap(sh.x0, sh.vx, skyMs, r.fieldW),
    y: axis(sh.y0, sh.vy, skyMs),
  };
}

// ---- one sky ------------------------------------------------------------
/** 0 live, 1 burst (lit), 2 smoke (dud) */
export interface ShellRt { state: 0 | 1 | 2; fx: number; fy: number; at: number }
export interface Burst { shell: number; kind: Kind; cx: number; cy: number; t0: number; reach: number }

export interface SkyRun {
  def: SkyDef;
  rules: Rules;
  /** ms since the sky started */
  ms: number;
  sh: ShellRt[];
  bursts: Burst[];
  lit: number;
  tapped: boolean;
  /** index of the shell the tap burst */
  target: number;
  dud: boolean;
  events: SimEvent[] | null;
  px: number[]; py: number[];
}

export function newSkyRun(def: SkyDef, rules: Rules, ms = 0, events: SimEvent[] | null = null): SkyRun {
  const n = def.shells.length;
  return {
    def, rules, ms, bursts: [], lit: 0, tapped: false, target: -1, dud: false, events,
    sh: def.shells.map(() => ({ state: 0, fx: 0, fy: 0, at: 0 }) as ShellRt),
    px: new Array<number>(n).fill(0), py: new Array<number>(n).fill(0),
  };
}

function burstShell(run: SkyRun, i: number, x: number, y: number) {
  const sh = run.sh[i]!, def = run.def.shells[i]!;
  sh.fx = x; sh.fy = y; sh.at = run.ms;
  if (def.kind === 'dud') {
    sh.state = 2; run.dud = true;
    if (run.events) run.events.push({ type: 'dud', shell: i, x, y });
    return;
  }
  sh.state = 1; run.lit++;
  run.bursts.push({ shell: i, kind: def.kind, cx: x, cy: y, t0: run.ms, reach: reachOf(def.kind, run.def.index, run.rules) });
  if (run.events) run.events.push({ type: 'burst', shell: i, kind: def.kind, x, y, n: run.lit });
}

/** Taps (x, y): bursts the nearest live shell within touchR. false = empty sky or already tapped. */
export function skyTap(run: SkyRun, x: number, y: number): boolean {
  if (run.tapped) return false;
  const r = run.rules;
  let best = -1, bestD = r.touchR * r.touchR;
  for (let i = 0; i < run.sh.length; i++) {
    if (run.sh[i]!.state !== 0) continue;
    const p = shellPos(run.def.shells[i]!, run.ms, r);
    if (!onField(p.x, p.y, r)) continue;
    const dx = p.x - x, dy = p.y - y, d = dx * dx + dy * dy;
    if (d <= bestD && (best < 0 || d < bestD)) { best = i; bestD = d; }
  }
  if (best < 0) return false;
  run.tapped = true; run.target = best;
  const p = shellPos(run.def.shells[best]!, run.ms, r);
  if (run.events) run.events.push({ type: 'tap', shell: best, x: p.x, y: p.y });
  burstShell(run, best, p.x, p.y);
  return true;
}

/** True when every live shell that can burn has left the field: the sky can give nothing more. */
export function skyLost(run: SkyRun): boolean {
  const shells = run.def.shells;
  for (let i = 0; i < shells.length; i++) {
    if (run.sh[i]!.state !== 0 || shells[i]!.kind === 'dud') continue;
    const p = shellPos(shells[i]!, run.ms, run.rules);
    if (onField(p.x, p.y, run.rules)) return false;
  }
  return true;
}

/** True once a tap was made and no burst is active. */
export function chainOver(run: SkyRun): boolean {
  return run.tapped && run.bursts.length === 0;
}

/** Advance the sky one tick: shells drift (closed form) and active bursts reach shells. */
export function skyStep(run: SkyRun): void {
  const r = run.rules;
  run.ms += r.tickMs;
  const bs = run.bursts;
  if (!bs.length) return;
  const n = run.sh.length, shells = run.def.shells;
  for (let i = 0; i < n; i++) {
    if (run.sh[i]!.state !== 0) continue;
    const d = shells[i]!;
    run.px[i] = axisWrap(d.x0, d.vx, run.ms, r.fieldW);
    run.py[i] = axis(d.y0, d.vy, run.ms);
  }
  const count = bs.length;
  for (let b = 0; b < count; b++) {
    const B = bs[b]!;
    const reach = (B.reach * (run.ms - B.t0)) / r.burstMs;
    const rr = reach * reach, half = r.crossetteHalf;
    for (let i = 0; i < n; i++) {
      if (run.sh[i]!.state !== 0 || !onField(run.px[i]!, run.py[i]!, r)) continue;
      const dx = run.px[i]! - B.cx, dy = run.py[i]! - B.cy;
      let hit: boolean;
      if (B.kind === 'crossette') {
        const ax = Math.abs(dx), ay = Math.abs(dy);
        hit = (ax <= reach && ay <= half) || (ay <= reach && ax <= half);
      } else {
        hit = dx * dx + dy * dy <= rr;
      }
      if (hit) burstShell(run, i, run.px[i]!, run.py[i]!);
    }
  }
  run.bursts = run.bursts.filter(B => run.ms - B.t0 < r.burstMs);
}

// ---- solver (par) -------------------------------------------------------
export interface ParInfo {
  par: number;
  /** the tap that reaches par: sky time (ms) and rounded field position */
  ms: number; x: number; y: number;
  /** index of the shell it bursts */
  shell: number;
}

/** Lit shells if the tap (x, y) is made at sky time `ms`. */
export function lightsFor(def: SkyDef, rules: Rules, ms: number, x: number, y: number): number {
  const run = newSkyRun(def, rules, ms, null);
  if (!skyTap(run, x, y)) return 0;
  let guard = 0;
  while (!chainOver(run) && guard++ < 5000) skyStep(run);
  return run.lit;
}

/**
 * Par = the best a tap can do: for every shell at sampled times (every parStepMs over the first
 * parWindowMs of the sky) simulate the tap and keep the max lit. The first best wins (time, then shell).
 */
/** The sky times (ms) the solver tries. */
export function parTimes(rules: Rules): number[] {
  const ts: number[] = [];
  for (let t = 0; t < rules.parWindowMs; t += rules.parStepMs) ts.push(t);
  return ts;
}

export function solveSky(def: SkyDef, rules: Rules, times?: readonly number[]): ParInfo {
  const ts = times ? [...times] : parTimes(rules);
  const best: ParInfo = { par: 0, ms: 0, x: 0, y: 0, shell: -1 };
  for (const t of ts) {
    for (let i = 0; i < def.shells.length; i++) {
      if (def.shells[i]!.kind === 'dud') continue;
      const p = shellPos(def.shells[i]!, t, rules);
      const x = Math.round(p.x), y = Math.round(p.y);
      const run = newSkyRun(def, rules, t, null);
      if (!skyTap(run, x, y)) continue;
      let guard = 0;
      while (!chainOver(run) && guard++ < 5000) skyStep(run);
      if (run.lit > best.par) { best.par = run.lit; best.ms = t; best.x = x; best.y = y; best.shell = run.target; }
    }
  }
  return best;
}

// ---- the round ----------------------------------------------------------
export type Phase = 'aim' | 'chain' | 'gap';

export interface GameState {
  readonly rules: Rules;
  readonly seed: number;
  /** round clock (ms) */
  ms: number;
  /** 0-based sky number */
  skyNo: number;
  sky: SkyRun;
  phase: Phase;
  gapLeft: number;
  parInfo: ParInfo | null;
  /** pars stored by the server per sky (Daily); a sky without one uses the solver */
  pars: readonly number[] | null;
  score: number;
  perfects: number;
  /** shells lit in the whole round */
  lit: number;
  /** skies where a tap was made */
  skies: number;
  bestChain: number;
  taps: number;
  ended: boolean;
  checksum: number;
  /** null = do not keep events (server) */
  events: SimEvent[] | null;
}

function hashInt(h: number, v: number): number {
  v = v | 0;
  h = Math.imul(h ^ (v & 0xff), 16777619);
  h = Math.imul(h ^ ((v >>> 8) & 0xff), 16777619);
  h = Math.imul(h ^ ((v >>> 16) & 0xff), 16777619);
  return Math.imul(h ^ (v >>> 24), 16777619) >>> 0;
}

function emit(s: GameState, e: SimEvent) {
  if (s.events) s.events.push(e);
}

function startSky(s: GameState) {
  const def = makeSky(s.seed, s.skyNo, s.rules);
  s.sky = newSkyRun(def, s.rules, 0, s.events);
  s.parInfo = null;
  s.phase = 'aim';
  emit(s, { type: 'sky', n: s.skyNo + 1, shells: def.shells.length });
}

export function newGame(seed: number, rules: Rules, withEvents = false, pars: readonly number[] | null = null): GameState {
  const events: SimEvent[] | null = withEvents ? [] : null;
  const def = makeSky(seed >>> 0, 0, rules);
  const s: GameState = {
    rules, seed: seed >>> 0, ms: 0, skyNo: 0, sky: newSkyRun(def, rules, 0, events), phase: 'aim', gapLeft: 0,
    parInfo: null, pars, score: 0, perfects: 0, lit: 0, skies: 0, bestChain: 0, taps: 0, ended: false,
    checksum: hashInt(0x811c9dc5, seed >>> 0), events,
  };
  emit(s, { type: 'sky', n: 1, shells: def.shells.length });
  return s;
}

/** Par of the current sky (cached; the HUD asks at the start of each sky). */
export function getPar(s: GameState): ParInfo {
  const stored = s.pars?.[s.skyNo];
  if (stored !== undefined) s.parInfo ??= { par: stored, ms: 0, x: 0, y: 0, shell: -1 };
  s.parInfo ??= solveSky(s.sky.def, s.rules);
  return s.parInfo;
}

function endSky(s: GameState) {
  const r = s.rules, run = s.sky, lit = run.lit;
  const burnable = run.def.shells.filter(d => d.kind !== 'dud').length;
  let perfect = false;
  if (lit > 0) perfect = lit >= burnable || lit >= getPar(s).par;
  const points = lit * (perfect ? r.perfectMul : 1);
  s.score += points; s.lit += lit; s.skies++;
  if (perfect) s.perfects++;
  if (lit > s.bestChain) s.bestChain = lit;
  s.checksum = hashInt(hashInt(hashInt(s.checksum, s.ms), lit), points);
  emit(s, { type: 'chainEnd', lit, par: s.parInfo?.par ?? 0, perfect, points, dud: run.dud });
  s.phase = 'gap';
  s.gapLeft = r.gapMs;
}

function finish(s: GameState) {
  s.ended = true;
  s.checksum = hashInt(hashInt(s.checksum, s.score), s.ms);
  emit(s, { type: 'end' });
}

/** Tap (x, y) in field units. false = no effect (empty sky, chain running, ended). */
export function tap(s: GameState, x: number, y: number): boolean {
  if (s.ended || s.phase !== 'aim') return false;
  if (!skyTap(s.sky, x, y)) return false;
  s.taps++;
  s.checksum = hashInt(hashInt(hashInt(s.checksum, s.ms), x), y);
  s.phase = 'chain';
  if (chainOver(s.sky)) endSky(s); // a dud tap ends the chain at once
  return true;
}

/** Advance one tick. */
export function step(s: GameState): void {
  if (s.ended) return;
  const r = s.rules;
  s.ms += r.tickMs;
  skyStep(s.sky);
  if (s.phase === 'chain' && chainOver(s.sky)) endSky(s);
  else if (s.phase === 'aim' && skyLost(s.sky)) { s.phase = 'gap'; s.gapLeft = r.gapMs; } // nothing left to tap: 0 points
  else if (s.phase === 'gap') {
    s.gapLeft -= r.tickMs;
    if (s.gapLeft <= 0 && s.ms < r.roundMs) { s.skyNo++; startSky(s); }
  }
  if (s.ms >= r.roundMs && s.phase !== 'chain') finish(s);
  else if (s.ms >= r.roundMs + r.overrunMs) finish(s);
}

/** Seconds left of the 60 s clock (for the HUD). */
export function secondsLeft(s: GameState): number {
  return Math.max(0, Math.ceil((s.rules.roundMs - s.ms) / 1000));
}

export interface Result {
  rulesVersion: string;
  seed: number;
  /** the score */
  score: number;
  /** skies where the chain reached the par (tie-break) */
  perfects: number;
  /** shells lit in the whole round */
  lit: number;
  /** skies played (a tap was made) */
  skies: number;
  bestChain: number;
  taps: number;
  cause: 'time';
  /** round clock when it ended (ms) */
  ms: number;
  checksum: number;
}

export function resultOf(s: GameState): Result {
  return {
    rulesVersion: s.rules.rulesVersion, seed: s.seed, score: s.score, perfects: s.perfects, lit: s.lit,
    skies: s.skies, bestChain: s.bestChain, taps: s.taps, cause: 'time', ms: s.ms, checksum: s.checksum >>> 0,
  };
}

/** Ranking: score, then perfect skies. */
export function compareResults(a: Pick<Result, 'score' | 'perfects'>, b: Pick<Result, 'score' | 'perfects'>): number {
  return b.score - a.score || b.perfects - a.perfects;
}

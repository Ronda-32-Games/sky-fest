/**
 * Automatic player for tests: realistic runs (right picks, wrong picks that bonk,
 * thinking time) without a phone.
 */
import { encodeTap, freePieces, newGame, step, tap } from '../src/rules/sim.ts';
import { type Rules, RULES, mulberry32 } from '../src/rules/index.ts';

export interface BotOpts {
  /** 0..1: chance of picking a piece that can dive (else any piece) */
  skill: number;
  /** ticks it waits between taps */
  delay: number;
  rngSeed: number;
}

export function playBot(seed: number, o: BotOpts, rules: Rules = RULES): number[] {
  const s = newGame(seed, rules);
  const rnd = mulberry32(o.rngSeed);
  const taps: number[] = [];
  let wait = o.delay;
  while (!s.ended) {
    if (wait > 0) wait--;
    else {
      const free = freePieces(s);
      const pool = free.length && rnd() < o.skill ? free : s.pieces;
      const p = pool[Math.floor(rnd() * pool.length)]!;
      const t = s.tick;
      if (tap(s, p.x, p.y)) taps.push(encodeTap(t, p.x, p.y));
      wait = o.delay;
    }
    step(s);
  }
  return taps;
}

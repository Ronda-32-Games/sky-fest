/**
 * Automatic player for tests: realistic runs (good picks, random picks, thinking time)
 * without a phone. A "good pick" taps the shell the solver found for the sky, at its time.
 */
import { getPar, newGame, shellPos, step, tap, type Tap } from '../src/rules/sim.ts';
import { type Rules, RULES, mulberry32 } from '../src/rules/index.ts';

export interface BotOpts {
  /** 0..1: chance per sky of the solver's tap (else a random live shell) */
  skill: number;
  /** ticks it waits at the start of each sky before tapping */
  delay: number;
  rngSeed: number;
}

export function playBot(seed: number, o: BotOpts, rules: Rules = RULES): Tap[] {
  const s = newGame(seed, rules);
  const rnd = mulberry32(o.rngSeed);
  const taps: Tap[] = [];
  let decided = -1, good = false;
  while (!s.ended) {
    if (s.phase === 'aim') {
      if (decided !== s.skyNo) { decided = s.skyNo; good = rnd() < o.skill; }
      const par = good ? getPar(s) : null;
      if (s.sky.ms >= Math.max(o.delay * rules.tickMs, par?.ms ?? 0)) {
        const live = s.sky.def.shells.filter((d, i) => s.sky.sh[i]!.state === 0 && d.kind !== 'dud');
        const pick = par ? s.sky.def.shells[par.shell] : live[Math.floor(rnd() * live.length)];
        if (pick) {
          const p = shellPos(pick, s.sky.ms, rules);
          const x = Math.round(p.x), y = Math.round(p.y), t = s.ms;
          if (tap(s, x, y)) taps.push([t, x, y]);
        }
      }
    }
    step(s);
  }
  return taps;
}

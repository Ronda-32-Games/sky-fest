/**
 * Ghost demo before the first game (same idea as Sum 32).
 * A ghost plays one sky alone with the real engine: the best shell pulses with a hand hint,
 * the ghost taps it, and the chain reaches the par (PERFECT ×2).
 * Taps on the sky do nothing (it is a demo, not a game): its button skips it, and reads
 * "Play!" when the demo is over. It does not come back (kept on the phone and the server),
 * except with ?tutorial or startapp=tutorial.
 *
 * The tap is found with the solver, so the demo keeps working when the rules change.
 */
import { getPar, makeSky, newGame, RULES, shellPos, solveSky, step, tap, type GameState, type Rules } from '../rules/index.ts';

export const TUTORIAL_SEED = 3;
export const tutorialRules = (): Rules => RULES;

export interface TutorialPlan {
  seed: number;
  rules: Rules;
  /** sky time (ms) of the ghost's tap and the shell it bursts */
  tapMs: number;
  shell: number;
  x: number;
  y: number;
  par: number;
}

/** Sky times where the ghost may tap: late enough for the player to see the pulse first. */
const FROM_MS = 1200;

function planFor(seed: number): TutorialPlan | null {
  const rules = tutorialRules();
  const def = makeSky(seed, 0, rules);
  const times: number[] = [];
  for (let t = FROM_MS; t < rules.parWindowMs; t += rules.parStepMs) times.push(t);
  const best = solveSky(def, rules, times);
  if (best.par < 5 || best.par < solveSky(def, rules).par) return null; // a juicy chain that really is the par
  return { seed, rules, tapMs: best.ms, shell: best.shell, x: best.x, y: best.y, par: best.par };
}

/** Tutorial plan; if the usual seed does not give a good chain (new rules), try others. */
export function planTutorial(): TutorialPlan | null {
  for (const seed of [TUTORIAL_SEED, 7, 1, 11, 21, 5, 9, 13, 17, 25]) {
    const p = planFor(seed);
    if (p) return p;
  }
  return null;
}

const END_HOLD_MS = 900;

/** What the game needs to run it frame by frame. */
export class TutorialRun {
  readonly s: GameState;
  caption = 'Tap the glowing shell…';
  /** ms to the ghost's tap (to animate the hand); null once it tapped */
  nextTapIn: number | null;
  tapFlash = 0;
  done = false;
  private tapped = false;
  private hold = 0;

  constructor(readonly plan: TutorialPlan) {
    this.s = newGame(plan.seed, plan.rules, true);
    getPar(this.s);
    this.nextTapIn = plan.tapMs;
  }

  /** Shell to pulse (index), or null once it was tapped. */
  get pulse(): number | null { return this.tapped ? null : this.plan.shell; }

  /** Field position of the shell the hand points at. */
  get target(): { x: number; y: number } {
    return shellPos(this.s.sky.def.shells[this.plan.shell]!, this.s.sky.ms, this.plan.rules);
  }

  /** One tick: taps when due, advances and updates the caption. */
  tick() {
    if (this.done) return;
    const s = this.s, r = this.plan.rules;
    if (!this.tapped && s.phase === 'aim' && s.sky.ms === this.plan.tapMs) {
      tap(s, this.plan.x, this.plan.y);
      this.tapped = true;
      this.tapFlash = 18;
      this.caption = 'Boom! Every shell the ring touches bursts too.';
    }
    step(s);
    if (this.tapFlash > 0) this.tapFlash--;
    this.nextTapIn = this.tapped ? null : this.plan.tapMs - s.sky.ms;
    if (this.tapped && s.phase !== 'chain') {
      if (this.hold === 0) this.caption = s.perfects > 0 ? `PERFECT ×2! Reach the par to double a sky.` : 'Reach the par to double a sky.';
      this.hold += r.tickMs;
      if (this.hold >= END_HOLD_MS) { this.done = true; this.caption = 'Your turn! Press Play.'; }
    }
  }
}

/**
 * Ghost tutorial before the first game (same idea as Sum 32, TASK-067 / DEC-058).
 * A ghost plays alone with the real engine:
 *   1. taps a penguin with a clear path: it dives;
 *   2. taps a blocked one: bonk, -3 s;
 *   3. taps another free one.
 * Taps on the floe do nothing (it is a demo, not a game); its button skips it, and
 * reads "Play!" when the demo is over. It does not come back (kept on the phone and the
 * server), except with ?tutorial or startapp=tutorial.
 *
 * The taps are found by simulating, so the tutorial keeps working when the rules change.
 */
import { blockedAt, freePieces, newGame, RULES, step, tap, type GameState, type Rules } from '../rules/index.ts';

export const TUTORIAL_SEED = 3;
export const tutorialRules = (): Rules => RULES;

export interface TutorialStep { tick: number; x: number; y: number; caption: string; after: string }
export interface TutorialPlan { seed: number; rules: Rules; steps: TutorialStep[]; endTick: number }

/** Plays the steps and returns the state right before tick `upTo` (no tap at upTo). */
function playTo(seed: number, rules: Rules, steps: TutorialStep[], upTo: number): GameState {
  const s = newGame(seed, rules, true);
  let i = 0;
  while (s.tick < upTo && !s.ended) {
    if (i < steps.length && steps[i]!.tick === s.tick) { tap(s, steps[i]!.x, steps[i]!.y); i++; }
    step(s);
  }
  return s;
}

function planFor(seed: number): TutorialPlan | null {
  const rules = tutorialRules();
  const steps: TutorialStep[] = [];
  const a = 60;
  const fa = freePieces(playTo(seed, rules, steps, a)).find(p => p.kind === 'penguin');
  if (!fa) return null;
  steps.push({ tick: a, x: fa.x, y: fa.y, caption: 'Tap a penguin with a clear way out…', after: 'Splash! It slides into the sea.' });
  const b = a + 150;
  const sb = playTo(seed, rules, steps, b);
  const blocked = sb.pieces.find(p => p.kind === 'penguin' && blockedAt(sb, p));
  if (!blocked) return null;
  steps.push({ tick: b, x: blocked.x, y: blocked.y, caption: 'This one has someone in the way…', after: 'Bonk! A crash costs 3 seconds.' });
  const c = b + 150;
  const fc = freePieces(playTo(seed, rules, steps, c))[0];
  if (!fc) return null;
  steps.push({ tick: c, x: fc.x, y: fc.y, caption: 'Read the floe, then tap…', after: 'Empty floes in 60 seconds. No crashes!' });
  return { seed, rules, steps, endTick: c + 120 };
}

/** What the game needs to run it frame by frame. */
export class TutorialRun {
  readonly s: GameState;
  private i = 0;
  caption = '';
  /** ms to the ghost's next tap (to animate the finger); null if none left */
  nextTapIn: number | null = null;
  /** cell of the next tap (to place the finger) */
  next: { x: number; y: number };
  tapFlash = 0;
  done = false;

  constructor(readonly plan: TutorialPlan) {
    this.s = newGame(plan.seed, plan.rules, true);
    this.caption = plan.steps[0]!.caption;
    this.next = { x: plan.steps[0]!.x, y: plan.steps[0]!.y };
  }

  /** One tick: taps when due, advances and updates the caption. */
  tick() {
    const s = this.s, st = this.plan.steps[this.i];
    if (this.done) return;
    if (st && s.tick === st.tick) {
      tap(s, st.x, st.y);
      this.tapFlash = 18;
      this.caption = st.after;
      this.i++;
    }
    step(s);
    if (this.tapFlash > 0) this.tapFlash--;
    const nx = this.plan.steps[this.i];
    if (nx) this.next = { x: nx.x, y: nx.y };
    const prev = this.plan.steps[this.i - 1];
    if (nx && prev && nx.tick - s.tick === 60 && nx.tick - prev.tick > 90) this.caption = nx.caption;
    this.nextTapIn = nx ? ((nx.tick - s.tick) * 1000) / s.rules.tickHz : null;
    if (!nx && s.tick >= this.plan.endTick) { this.done = true; this.caption = 'Your turn! Press Play.'; }
  }
}

/** Tutorial plan; if the usual seed does not give the steps (new rules), try others. */
export function planTutorial(): TutorialPlan | null {
  for (const seed of [TUTORIAL_SEED, 7, 1, 11, 21, 5, 9, 13, 17, 25]) {
    const p = planFor(seed);
    if (p) return p;
  }
  return null;
}

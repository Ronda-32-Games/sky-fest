/**
 * Validator: replays the run with the same rules the phone ran.
 * Used by the server (to accept a score) and by the client (self-test).
 *
 * Guarantees: the score comes from that seed and those taps. An invented or
 * edited score, or one from another seed, does not pass.
 * Does NOT guarantee alone that a person made the taps: the start token and
 * the server's duration check cover that (src/server).
 */
import { maxTicks, type Rules, RULES } from './config.ts';
import { decodeTap, newGame, type Result, resultOf, step, tap, TAP_CELLS } from './sim.ts';

export interface RunInput {
  seed: number;
  /** encoded taps (tick * 64 + y * 8 + x) that had an effect, increasing */
  taps: number[];
}

export interface Claim {
  score: number;
  floes: number;
  checksum?: number;
}

export type ValidateFail =
  | 'bad_seed' | 'bad_taps' | 'too_many_taps' | 'taps_not_increasing' | 'tap_out_of_range'
  | 'tap_without_effect' | 'taps_after_end' | 'claim_mismatch';

export type ValidateOutcome =
  | { ok: true; result: Result; checksumMatch: boolean | null }
  | { ok: false; reason: ValidateFail; result?: Result };

/** Checks the input shape before simulating (cheap, drops junk). */
export function checkShape(input: unknown, rules: Rules = RULES): ValidateFail | null {
  const i = input as RunInput;
  if (!i || typeof i.seed !== 'number' || !Number.isInteger(i.seed) || i.seed < 0 || i.seed > 0xffffffff) return 'bad_seed';
  if (!Array.isArray(i.taps)) return 'bad_taps';
  if (i.taps.length > rules.maxTaps) return 'too_many_taps';
  const limit = maxTicks(rules) * TAP_CELLS;
  let prev = -1;
  for (const t of i.taps) {
    if (typeof t !== 'number' || !Number.isInteger(t)) return 'bad_taps';
    if (t < 0 || t >= limit) return 'tap_out_of_range';
    if (t <= prev) return 'taps_not_increasing';
    prev = t;
  }
  return null;
}

/** Replays the run. A tap without effect invalidates it: the client only sends effective taps. */
export function replay(input: RunInput, rules: Rules = RULES): ValidateOutcome {
  const s = newGame(input.seed, rules, false);
  const taps = input.taps;
  let i = 0;
  while (!s.ended) {
    while (i < taps.length && decodeTap(taps[i]!).tick === s.tick) {
      const d = decodeTap(taps[i]!);
      if (!tap(s, d.x, d.y)) return { ok: false, reason: 'tap_without_effect', result: resultOf(s) };
      i++;
    }
    step(s);
  }
  if (i < taps.length) return { ok: false, reason: 'taps_after_end', result: resultOf(s) };
  return { ok: true, result: resultOf(s), checksumMatch: null };
}

export function validate(input: unknown, claim?: Claim, rules: Rules = RULES): ValidateOutcome {
  const bad = checkShape(input, rules);
  if (bad) return { ok: false, reason: bad };
  const out = replay(input as RunInput, rules);
  if (!out.ok || !claim) return out;
  const r = out.result;
  if (r.score !== claim.score || r.floes !== claim.floes) {
    return { ok: false, reason: 'claim_mismatch', result: r };
  }
  return { ok: true, result: r, checksumMatch: claim.checksum === undefined ? null : claim.checksum === r.checksum };
}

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
import { newGame, type Result, resultOf, step, tap, type Tap } from './sim.ts';

export interface RunInput {
  seed: number;
  /** taps that had an effect, [roundMs, x, y], strictly increasing in roundMs */
  taps: Tap[];
}

export interface Claim {
  score: number;
  perfects: number;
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
  const limit = maxTicks(rules) * rules.tickMs;
  let prev = -1;
  for (const t of i.taps) {
    if (!Array.isArray(t) || t.length !== 3) return 'bad_taps';
    const [ms, x, y] = t as [number, number, number];
    if (!Number.isInteger(ms) || !Number.isInteger(x) || !Number.isInteger(y)) return 'bad_taps';
    if (ms < 0 || ms >= limit || ms % rules.tickMs !== 0) return 'tap_out_of_range';
    if (x < 0 || x > rules.fieldW || y < 0 || y > rules.fieldH) return 'tap_out_of_range';
    if (ms <= prev) return 'taps_not_increasing';
    prev = ms;
  }
  return null;
}

/** Replays the run. A tap without effect invalidates it: the client only sends effective taps. */
/** `pars`: par per sky stored by the server (Daily), so the solver does not run again; a gap falls back to it. */
export function replay(input: RunInput, rules: Rules = RULES, pars: readonly number[] | null = null): ValidateOutcome {
  const s = newGame(input.seed, rules, false, pars);
  const taps = input.taps;
  let i = 0;
  while (!s.ended) {
    while (i < taps.length && taps[i]![0] === s.ms) {
      const [, x, y] = taps[i]!;
      if (!tap(s, x, y)) return { ok: false, reason: 'tap_without_effect', result: resultOf(s) };
      i++;
    }
    step(s);
  }
  if (i < taps.length) return { ok: false, reason: 'taps_after_end', result: resultOf(s) };
  return { ok: true, result: resultOf(s), checksumMatch: null };
}

export function validate(input: unknown, claim?: Claim, rules: Rules = RULES, pars: readonly number[] | null = null): ValidateOutcome {
  const bad = checkShape(input, rules);
  if (bad) return { ok: false, reason: bad };
  const out = replay(input as RunInput, rules, pars);
  if (!out.ok || !claim) return out;
  const r = out.result;
  if (r.score !== claim.score || r.perfects !== claim.perfects) {
    return { ok: false, reason: 'claim_mismatch', result: r };
  }
  return { ok: true, result: r, checksumMatch: claim.checksum === undefined ? null : claim.checksum === r.checksum };
}

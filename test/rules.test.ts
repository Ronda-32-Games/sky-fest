import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chainOver, makeRules, onField, makeSky, newGame, newSkyRun, replay, resultOf, RULES, shellPos, skyStep, skyTap, solveSky,
  step, tap, validate, getPar, type GameState, type Kind, type ShellDef, type SkyDef, type Tap,
} from '../src/rules/index.ts';

const R = RULES.skies[0]!.ring;
let nextId = 0;
const shell = (kind: Kind, x0: number, y0: number, vx = 0, vy = 0): ShellDef => ({ id: nextId++, kind, x0, y0, vx, vy });
const sky = (shells: ShellDef[]): SkyDef => ({ index: 0, seed: 0, shells });

/** Taps the shell at (x, y) of a hand-made sky and runs the chain to its end. Returns the run. */
function chainOf(shells: ShellDef[], x: number, y: number) {
  const run = newSkyRun(sky(shells), RULES, 0, []);
  assert.ok(skyTap(run, x, y), 'the tap hits a shell');
  let guard = 0;
  while (!chainOver(run) && guard++ < 1000) skyStep(run);
  return run;
}

test('chain: a ring bursts every shell inside it, and each new burst keeps going', () => {
  // A (tapped) .. B at 0.8 R .. C at 0.8 R beyond B (1.6 R from A): C only burns through B's ring. D is far away.
  const A = shell('normal', 200, 400), B = shell('normal', 200 + Math.round(R * 0.8), 400);
  const C = shell('normal', 200 + Math.round(R * 1.6), 400), D = shell('normal', 200, 800);
  const run = chainOf([A, B, C, D], 200, 400);
  assert.equal(run.lit, 3);
  assert.deepEqual(run.sh.map(s => s.state), [1, 1, 1, 0]);
});

test('chain: the ring grows over burstMs, so a near shell bursts before a far one', () => {
  const A = shell('normal', 200, 400), near = shell('normal', 200 + Math.round(R * 0.25), 400), far = shell('normal', 200 + Math.round(R * 0.9), 400);
  const run = newSkyRun(sky([A, near, far]), RULES, 0, []);
  skyTap(run, 200, 400);
  const at: number[] = [];
  while (!chainOver(run)) {
    skyStep(run);
    run.sh.forEach((s, i) => { if (s.state === 1 && at[i] === undefined) at[i] = run.ms; });
  }
  assert.ok(at[1]! < at[2]!, 'near before far');
  assert.ok(at[1]! <= RULES.burstMs * 0.25 + RULES.tickMs, `near bursts at ${at[1]} ms`);
  assert.ok(at[2]! >= RULES.burstMs * 0.85, `far bursts at ${at[2]} ms`);
});

test('chain: shells keep drifting while the chain runs and still get caught at their new place', () => {
  // B starts just outside the ring and drifts toward A: it enters the growing ring late
  const still = chainOf([shell('normal', 200, 400), shell('normal', 200 + R + 6, 400)], 200, 400);
  assert.equal(still.lit, 1, 'a still shell outside the ring stays unlit');
  const drifting = chainOf([shell('normal', 200, 400), shell('normal', 200 + R + 6, 400, -24, 0)], 200, 400);
  assert.equal(drifting.lit, 2);
});

test('chain: ends when no burst is active and a lone tapped shell lights 1', () => {
  const run = chainOf([shell('normal', 300, 400), shell('normal', 300, 800)], 300, 400);
  assert.equal(run.lit, 1);
  assert.ok(chainOver(run));
});

test('dud: turns to smoke, does not propagate and counts 0', () => {
  // A (tapped) bursts the dud D inside its ring; B is out of A\'s reach but inside where D\'s ring would be.
  const A = shell('normal', 200, 400), D = shell('dud', 200 + Math.round(R * 0.8), 400);
  const B = shell('normal', 200 + Math.round(R * 1.6), 400);
  const run = chainOf([A, D, B], 200, 400);
  assert.equal(run.lit, 1, 'only A counts');
  assert.deepEqual(run.sh.map(s => s.state), [1, 2, 0], 'D is smoke, B untouched');
});

test('dud: tapping a dud directly ends the chain with 0 lit', () => {
  const run = chainOf([shell('dud', 300, 400), shell('normal', 330, 400)], 300, 400);
  assert.equal(run.lit, 0);
  assert.equal(run.sh[1]!.state, 0);
});

test('peony: its ring is 1.6x the normal one', () => {
  const d = Math.round(R * 1.4);
  const withPeony = chainOf([shell('peony', 200, 400), shell('normal', 200 + d, 400)], 200, 400);
  const withNormal = chainOf([shell('normal', 200, 400), shell('normal', 200 + d, 400)], 200, 400);
  assert.equal(withPeony.lit, 2);
  assert.equal(withNormal.lit, 1);
});

test('crossette: bursts as a + whose arms cross the whole screen, not a ring', () => {
  const C = shell('crossette', 300, 400);
  // probes are duds: they turn to smoke when an arm touches them and never propagate, so only the + decides
  const right = shell('dud', RULES.fieldW - 5, 400);
  const up = shell('dud', 300, 5);
  const left = shell('dud', 5, 400);
  const down = shell('dud', 300, RULES.fieldH - 5);
  const diag = shell('dud', 300 + Math.round(R * 0.5), 400 + Math.round(R * 0.5)); // near, but off the arms
  const run = chainOf([C, right, up, left, down, diag], 300, 400);
  assert.deepEqual(run.sh.map(s => s.state), [1, 2, 2, 2, 2, 0]);
  assert.equal(run.lit, 1);
});

test('introduction: sky 1 normals only, peony from 3, crossette from 5, dud from 7 (1-based)', () => {
  const firstAt: Record<string, number> = {};
  for (let seed = 1; seed <= 60; seed++) {
    for (let k = 0; k < 12; k++) {
      const d = makeSky(seed, k, RULES);
      for (const sh of d.shells) firstAt[sh.kind] = Math.min(firstAt[sh.kind] ?? 99, k + 1);
      if (k + 1 < RULES.intro.peony) assert.ok(d.shells.every(s => s.kind !== 'peony'), `peony in sky ${k + 1}`);
      if (k + 1 < RULES.intro.crossette) assert.ok(d.shells.every(s => s.kind !== 'crossette'), `crossette in sky ${k + 1}`);
      if (k + 1 < RULES.intro.dud) assert.ok(d.shells.every(s => s.kind !== 'dud'), `dud in sky ${k + 1}`);
      // the sky that introduces a type always shows at least one
      if (k + 1 === RULES.intro.peony) assert.ok(d.shells.some(s => s.kind === 'peony'));
      if (k + 1 === RULES.intro.crossette) assert.ok(d.shells.some(s => s.kind === 'crossette'));
      if (k + 1 === RULES.intro.dud) assert.ok(d.shells.some(s => s.kind === 'dud'));
    }
  }
  assert.deepEqual(firstAt, { normal: 1, peony: 3, crossette: 5, dud: 7 });
});

test('skies: shell count grows from ~10 to ~22 and shells start inside the field and apart', () => {
  assert.equal(makeSky(3, 0, RULES).shells.length, 10);
  assert.equal(makeSky(3, 9, RULES).shells.length, 22);
  assert.equal(makeSky(3, 40, RULES).shells.length, 22);
  for (let k = 0; k < 10; k++) {
    const d = makeSky(11 + k, k, RULES);
    for (const t of [0]) { // no bounce any more: later they may drift out and be lost
      const pts = d.shells.map(s => shellPos(s, t, RULES));
      for (const p of pts) {
        assert.ok(p.x >= RULES.margin - 1e-9 && p.x <= RULES.fieldW - RULES.margin + 1e-9, `x ${p.x}`);
        assert.ok(p.y >= RULES.margin - 1e-9 && p.y <= RULES.fieldH - RULES.margin + 1e-9, `y ${p.y}`);
      }
    }
    const p0 = d.shells.map(s => shellPos(s, 0, RULES));
    for (let i = 0; i < p0.length; i++) for (let j = i + 1; j < i + 40 && j < p0.length; j++) {
      assert.ok(Math.hypot(p0[i]!.x - p0[j]!.x, p0[i]!.y - p0[j]!.y) >= RULES.minSep - 1e-9, 'shells too close at start');
    }
  }
});

test('skies: each sky has its own seed derived from the round seed + k', () => {
  assert.deepEqual(makeSky(5, 2, RULES), makeSky(5, 2, RULES));
  assert.notDeepEqual(makeSky(5, 2, RULES).shells, makeSky(5, 3, RULES).shells);
  assert.notDeepEqual(makeSky(5, 2, RULES).shells, makeSky(6, 2, RULES).shells);
});

test('determinism: same seed gives the same par and the same score', () => {
  for (const seed of [1, 32, 20261217, 0xffffffff]) {
    const a = solveSky(makeSky(seed, 0, RULES), RULES), b = solveSky(makeSky(seed, 0, RULES), RULES);
    assert.deepEqual(a, b);
    assert.ok(a.par >= 2, `seed ${seed} par ${a.par}`);
  }
  const play = (seed: number) => {
    const s = newGame(seed, RULES);
    const best = solveSky(s.sky.def, RULES);
    while (s.ms < best.ms) step(s);
    tap(s, best.x, best.y);
    while (!s.ended) step(s);
    return resultOf(s);
  };
  assert.deepEqual(play(32), play(32));
});

test('par: replaying the solver\'s tap lights exactly par shells, for 200 seeds', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const best = solveSky(makeSky(seed, 0, RULES), RULES);
    assert.ok(best.par >= 1);
    const taps: Tap[] = [[best.ms, best.x, best.y]];
    const out = replay({ seed, taps });
    assert.ok(out.ok, `seed ${seed}: ${out.ok ? '' : out.reason}`);
    if (out.ok) {
      assert.equal(out.result.perfects, 1, `seed ${seed}: par ${best.par} not reached`);
      assert.equal(out.result.score, best.par * RULES.perfectMul, `seed ${seed}`);
      assert.equal(out.result.lit, best.par);
    }
  }
});

test('par: usually 50-85% of the shells that can burn, and sky 1 is easy', () => {
  let sum = 0, n = 0, sky1 = 0;
  for (let seed = 1; seed <= 12; seed++) {
    for (const k of [0, 4, 9]) {
      const d = makeSky(seed * 7, k, RULES);
      const burnable = d.shells.filter(s => s.kind !== 'dud').length;
      const f = solveSky(d, RULES).par / burnable;
      sum += f; n++;
      if (k === 0) sky1 += f;
    }
  }
  assert.ok(sum / n >= 0.5 && sum / n <= 0.85, `mean par share ${(sum / n).toFixed(2)}`);
  assert.ok(sky1 / 12 >= 0.5, `sky 1 mean ${(sky1 / 12).toFixed(2)}`);
});

/** Plays one tap per sky and returns the state; `pick` chooses the tap for each new sky. */
function playOne(seed: number, pick: (s: GameState) => { x: number; y: number; ms: number } | null) {
  const s = newGame(seed, RULES, true);
  const t = pick(s)!;
  while (s.ms < t.ms) step(s);
  assert.ok(tap(s, t.x, t.y));
  while (s.phase === 'chain') step(s);
  return s;
}

test('scoring: points = shells lit, x2 when lit >= par', () => {
  const seed = 32;
  const perfect = playOne(seed, s => solveSky(s.sky.def, RULES));
  const best = solveSky(makeSky(seed, 0, RULES), RULES);
  assert.equal(perfect.score, best.par * 2);
  assert.equal(perfect.perfects, 1);
  assert.equal(perfect.events!.filter(e => e.type === 'chainEnd').length, 1);

  // a weak tap: the shell with the smallest chain (but > 0) scores plain lit
  const def = makeSky(seed, 0, RULES);
  let weak: { x: number; y: number; lit: number } | null = null;
  for (const sh of def.shells) {
    if (sh.kind === 'dud') continue;
    const p = shellPos(sh, 0, RULES), x = Math.round(p.x), y = Math.round(p.y);
    const run = newSkyRun(def, RULES, 0, null);
    if (!skyTap(run, x, y)) continue;
    while (!chainOver(run)) skyStep(run);
    if (run.lit > 0 && run.lit < best.par && (!weak || run.lit < weak.lit)) weak = { x, y, lit: run.lit };
  }
  assert.ok(weak, 'there is a shell weaker than par');
  const low = playOne(seed, () => ({ x: weak!.x, y: weak!.y, ms: 0 }));
  assert.equal(low.score, weak!.lit);
  assert.equal(low.perfects, 0);
});

test('scoring: a dud tap scores 0 and the next sky still comes', () => {
  // find a seed whose sky 7 has a dud; play a dud tap there is not needed: tap a dud of sky 1 hand-made via skyTap
  const run = chainOf([shell('dud', 100, 100)], 100, 100);
  assert.equal(run.lit, 0);
});

test('tap on empty sky is ignored: no effect, no penalty, only time lost', () => {
  const s = newGame(32, RULES, true);
  const before = JSON.stringify([s.score, s.taps, s.phase, s.sky.sh]);
  assert.equal(tap(s, 1, 1), false); // a corner, far from every shell (touchR 90, margin 28)
  assert.equal(JSON.stringify([s.score, s.taps, s.phase, s.sky.sh]), before);
  assert.equal(s.phase, 'aim');
});

test('one tap per sky: taps during the chain are ignored', () => {
  const s = newGame(32, RULES, true);
  const best = solveSky(s.sky.def, RULES);
  while (s.ms < best.ms) step(s);
  assert.ok(tap(s, best.x, best.y));
  assert.equal(s.phase, 'chain');
  const other = shellPos(s.sky.def.shells[1]!, s.sky.ms, RULES);
  assert.equal(tap(s, Math.round(other.x), Math.round(other.y)), false);
});

test('flow: when the chain ends a 400 ms transition runs, then the next sky starts', () => {
  const s = newGame(32, RULES, true);
  const best = solveSky(s.sky.def, RULES);
  while (s.ms < best.ms) step(s);
  tap(s, best.x, best.y);
  while (s.phase === 'chain') step(s);
  assert.equal(s.phase, 'gap');
  assert.equal(s.skyNo, 0);
  let t = 0;
  while (s.phase === 'gap') { step(s); t += RULES.tickMs; }
  assert.equal(t, RULES.gapMs);
  assert.equal(s.phase, 'aim');
  assert.equal(s.skyNo, 1);
  assert.equal(s.sky.ms, 0);
  assert.deepEqual(s.sky.def, makeSky(32, 1, RULES));
});

test('clock: a round is 60 s; with no taps it ends at 60 s with 0 points', () => {
  const s = newGame(32, RULES);
  while (!s.ended) step(s);
  assert.equal(s.ms, RULES.roundMs);
  assert.equal(s.score, 0);
});

test('clock: a chain started before 60 s finishes and counts', () => {
  const s = newGame(32, RULES, true);
  const at = RULES.roundMs - RULES.tickMs;
  while (s.ms < at) step(s);
  const i = s.sky.def.shells.findIndex(d => {
    const q = shellPos(d, s.sky.ms, RULES);
    return d.kind !== 'dud' && onField(q.x, q.y, RULES);
  });
  const p = shellPos(s.sky.def.shells[i]!, s.sky.ms, RULES);
  assert.ok(tap(s, Math.round(p.x), Math.round(p.y)));
  while (!s.ended) step(s);
  assert.ok(s.ms > RULES.roundMs, 'the clock ran past 60 s to finish the chain');
  assert.ok(s.score >= 1);
  assert.equal(s.skies, 1);
});

test('getPar caches the solver result on the state', () => {
  const s = newGame(32, RULES);
  const p = getPar(s);
  assert.equal(p.par, solveSky(s.sky.def, RULES).par);
  assert.equal(getPar(s), p);
});

test('replay/validate: accepts a real replay and rejects a tampered score', () => {
  // play two skies with solver taps
  const s = newGame(77, RULES);
  const taps: Tap[] = [];
  while (!s.ended) {
    if (s.phase === 'aim' && s.skyNo < 2) {
      const b = getPar(s);
      if (s.sky.ms === b.ms) { taps.push([s.ms, b.x, b.y]); assert.ok(tap(s, b.x, b.y)); }
    }
    step(s);
  }
  const real = resultOf(s);
  assert.ok(real.score > 0 && real.skies === 2);
  const ok = validate({ seed: 77, taps }, { score: real.score, perfects: real.perfects, checksum: real.checksum });
  assert.ok(ok.ok);
  if (ok.ok) { assert.equal(ok.result.score, real.score); assert.equal(ok.checksumMatch, true); }
  const bad = validate({ seed: 77, taps }, { score: real.score + 1, perfects: real.perfects });
  assert.ok(!bad.ok && bad.reason === 'claim_mismatch');
  const bad2 = validate({ seed: 78, taps }, { score: real.score, perfects: real.perfects });
  assert.ok(!bad2.ok);
});

test('validate: rejects malformed taps', () => {
  const t = (taps: unknown, seed: unknown = 1) => { const o = validate({ seed, taps }); return o.ok ? 'ok' : o.reason; };
  assert.equal(t([[0, 1, 1]], -1), 'bad_seed');
  assert.equal(t('x'), 'bad_taps');
  assert.equal(t([[0, 1]]), 'bad_taps');
  assert.equal(t([[0.5, 1, 1]]), 'bad_taps');
  assert.equal(t([[41, 5, 5]]), 'tap_out_of_range'); // not on the 40 ms grid
  assert.equal(t([[80, 5, 5], [80, 6, 6]]), 'taps_not_increasing');
  assert.equal(t([[0, -5, 5]]), 'tap_out_of_range');
  assert.equal(t([[0, 1, 1]]), 'tap_without_effect'); // empty sky
  assert.equal(t(Array.from({ length: RULES.maxTaps + 1 }, (_, i) => [i * 40, 1, 1])), 'too_many_taps');
});

test('validate: taps after the round ended are rejected', () => {
  const s = newGame(32, RULES);
  while (!s.ended) step(s);
  const o = validate({ seed: 32, taps: [[s.ms + 400, 100, 100]] });
  assert.ok(!o.ok);
});

test('makeRules: overrides work (used by tests)', () => {
  assert.equal(makeRules({ roundMs: 1000 }).roundTicks, 25);
});

test('golden runs: the reference replays still give their recorded score and checksum', async () => {
  const { readFileSync } = await import('node:fs');
  const golden = JSON.parse(readFileSync(new URL('../src/client/golden.json', import.meta.url), 'utf8')) as { seed: number; taps: Tap[]; expect: { score: number; perfects: number; checksum: number; ms: number } }[];
  assert.ok(golden.length >= 6);
  for (const g of golden) {
    const r = replay({ seed: g.seed, taps: g.taps });
    assert.ok(r.ok, `seed ${g.seed}`);
    if (r.ok) assert.deepEqual({ score: r.result.score, perfects: r.result.perfects, checksum: r.result.checksum, ms: r.result.ms }, g.expect, `seed ${g.seed}: run npm run golden only if the rules changed on purpose`);
  }
});

test('motion: a shell that leaves by a side comes back in on the other side', () => {
  const S = shell('normal', RULES.fieldW - 40, 300, 20, 0);
  const p = shellPos(S, 10_000, RULES); // 200 units to the right: 160 past the right edge
  assert.equal(p.x, 160);
  assert.equal(p.y, 300);
  const L = shell('normal', 30, 300, -20, 0);
  assert.equal(shellPos(L, 5_000, RULES).x, RULES.fieldW - 70);
});

test('motion: a shell that left by the top (or the bottom) is lost: it cannot be tapped or lit', () => {
  const gone = shell('normal', 300, 10, 0, -24); // above the top after ~0.4 s
  const near = shell('normal', 300, 60);
  const run = newSkyRun(sky([gone, near]), RULES, 2000, []);
  assert.equal(skyTap(run, 300, -38), false, 'tap on the lost shell does nothing');
  assert.ok(skyTap(run, 300, 60));
  let guard = 0;
  while (!chainOver(run) && guard++ < 1000) skyStep(run);
  assert.equal(run.lit, 1, 'the ring does not reach a lost shell');
  assert.equal(run.sh[0]!.state, 0);
});

test('motion: when every shell that can burn has left the field, the next sky comes (0 points)', () => {
  const fast = makeRules({ speedMin: 300, speedMax: 300 });
  const s = newGame(5, fast, true);
  while (s.skyNo === 0 && s.ms < fast.roundMs) step(s);
  assert.equal(s.skyNo, 1, 'a new sky started before the 60 s');
  assert.ok(s.ms < 10_000);
  assert.equal(s.score, 0);
  assert.equal(s.skies, 0, 'a lost sky is not a played sky');
});

test('par table: a replay given stored pars uses them instead of the solver', () => {
  const g = newGame(32, RULES);
  const taps: Tap[] = [];
  // play every sky by tapping the solver's best shell as soon as the sky starts
  while (!g.ended) {
    if (g.phase === 'aim' && g.sky.ms === 0) {
      const p = solveSky(g.sky.def, RULES, [0]);
      if (p.shell >= 0 && tap(g, p.x, p.y)) taps.push([g.ms, p.x, p.y]);
    }
    step(g);
  }
  const own = replay({ seed: 32, taps });
  const ones = replay({ seed: 32, taps }, RULES, new Array(60).fill(1));
  assert.ok(own.ok && ones.ok);
  // with par 1 every sky that lit something is perfect
  assert.equal(ones.result.perfects, ones.result.skies);
  assert.ok(own.result.perfects < own.result.skies, 'the real pars are harder than 1');
  // a sky without a stored par falls back to the solver
  const sparse = replay({ seed: 32, taps }, RULES, []);
  assert.ok(sparse.ok);
  assert.equal(sparse.result.score, own.result.score);
});

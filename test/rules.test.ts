import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blockedAt, cellsOf, encodeTap, freePieces, makeRules, newGame, replay, resultOf, RULES, specFor, step, tap,
  validate, type GameState, type Piece,
} from '../src/rules/index.ts';
import { playBot } from '../tools/bot.ts';

const run = (s: GameState, ticks: number) => { for (let i = 0; i < ticks && !s.ended; i++) step(s); };

/** Puts a hand-made floe on the state. */
function setFloe(s: GameState, n: number, pieces: Piece[]) {
  s.n = n; s.pieces = pieces; s.board = Array(n * n).fill(0);
  for (const p of pieces) for (const [x, y] of cellsOf(p)) s.board[y * n + x] = p.id;
}

test('S3: every floe of 200 seeds can be emptied by removing free pieces', () => {
  const long = makeRules({ roundSeconds: 3600 });
  for (let seed = 1; seed <= 200; seed++) {
    const s = newGame(seed, long);
    while (s.floes < long.floes.length && !s.ended) {
      const free = freePieces(s);
      assert.ok(free.length > 0, `seed ${seed} floe ${s.floeNo}: stuck with ${s.pieces.length} pieces`);
      tap(s, free[0]!.x, free[0]!.y);
    }
    assert.equal(s.crashes, 0);
  }
});

test('S1/S2: floes grow up to 8x8 and add seals', () => {
  assert.equal(specFor(0, RULES).n, 5);
  assert.equal(specFor(99, RULES).n, 8);
  const s = newGame(9, makeRules({ roundSeconds: 3600 }));
  let sawSeal = false;
  while (s.floes < 6) {
    if (s.pieces.some(p => p.kind === 'seal')) sawSeal = true;
    const f = freePieces(s)[0]!;
    tap(s, f.x, f.y);
  }
  assert.ok(sawSeal);
});

test('S3: same seed, same floes; another seed differs', () => {
  const a = newGame(5, RULES), b = newGame(5, RULES), c = newGame(6, RULES);
  assert.deepEqual(a.pieces, b.pieces);
  assert.notDeepEqual(a.pieces, c.pieces);
});

test('S1: a clear path dives and scores; a seal scores 20', () => {
  const s = newGame(1, RULES, true);
  setFloe(s, 5, [
    { id: 90, kind: 'penguin', x: 2, y: 2, dir: 1 },
    { id: 91, kind: 'seal', x: 0, y: 0, dir: 0 },
  ]);
  // the seal stands on (0,0)-(0,1) facing up: already at the edge
  assert.ok(tap(s, 0, 1), 'tapping the tail works too');
  assert.equal(s.score, 20);
  assert.ok(tap(s, 2, 2));
  assert.equal(s.score, 30 + RULES.floeBonus, 'last animal also gives the floe bonus');
  assert.equal(s.floes, 1);
  assert.ok(s.events!.some(e => e.type === 'floe' && e.floe === 1), 'the next floe comes in');
});

test('S1/S2: a blocked piece bonks, stays, and the round ends 3 s earlier', () => {
  const s = newGame(1, RULES, true);
  setFloe(s, 5, [
    { id: 90, kind: 'penguin', x: 0, y: 2, dir: 1 },
    { id: 91, kind: 'penguin', x: 3, y: 2, dir: 0 },
  ]);
  assert.deepEqual(blockedAt(s, s.pieces[0]!), { dist: 2, blocker: 91 });
  assert.ok(tap(s, 0, 2));
  assert.equal(s.pieces.length, 2);
  assert.equal(s.crashes, 1);
  assert.equal(s.endTick, RULES.maxRunTicks - 3 * 60);
  const bonk = s.events!.find(e => e.type === 'bonk');
  assert.ok(bonk && bonk.type === 'bonk' && bonk.dist === 2);
  run(s, 100000);
  assert.equal(s.tick, 57 * 60);
});

test('tapping empty ice has no effect', () => {
  const s = newGame(1, RULES);
  setFloe(s, 5, [{ id: 90, kind: 'penguin', x: 0, y: 0, dir: 0 }]);
  assert.equal(tap(s, 4, 4), false);
  assert.equal(tap(s, 7, 7), false);
  assert.equal(s.taps, 0);
});

test('enough crashes end the round right away', () => {
  const s = newGame(1, RULES);
  setFloe(s, 5, [
    { id: 90, kind: 'penguin', x: 0, y: 2, dir: 1 },
    { id: 91, kind: 'penguin', x: 1, y: 2, dir: 0 },
  ]);
  for (let i = 0; i < 20; i++) tap(s, 0, 2);
  assert.ok(s.ended);
  assert.equal(s.crashes, 20);
  assert.equal(tap(s, 1, 2), false);
});

const bots = [
  { skill: 1, delay: 30, rngSeed: 1 },
  { skill: 0.7, delay: 30, rngSeed: 2 },
  { skill: 0, delay: 30, rngSeed: 3 },
];

test('S4: a careful player clearly beats a random tapper', () => {
  const avg = (b: typeof bots[number]) => {
    let sum = 0;
    for (let seed = 1; seed <= 12; seed++) { const o = replay({ seed, taps: playBot(seed, b) }); assert.ok(o.ok); sum += o.result.score; }
    return sum / 12;
  };
  const [a, b, c] = bots.map(avg) as [number, number, number];
  assert.ok(a > b && b > c, `${a} > ${b} > ${c}`);
  assert.ok(a > 3 * c, `careful ${a} vs random ${c}`);
});

test('same seed and taps: same result, bit for bit', () => {
  for (const b of bots) {
    const taps = playBot(99, b);
    const x = replay({ seed: 99, taps }), y = replay({ seed: 99, taps });
    assert.ok(x.ok && y.ok);
    assert.deepEqual(x.result, y.result);
  }
});

test('the validator accepts the real run and rejects cheats', () => {
  const taps = playBot(42, bots[1]!);
  const ok = replay({ seed: 42, taps });
  assert.ok(ok.ok);
  const claim = { score: ok.result.score, floes: ok.result.floes };
  assert.ok(validate({ seed: 42, taps }, claim).ok);
  const reason = (x: unknown) => (x as { reason?: string }).reason;
  assert.equal(reason(validate({ seed: 42, taps }, { ...claim, score: claim.score + 10 })), 'claim_mismatch');
  assert.equal(reason(validate({ seed: 42, taps: [70, 65] })), 'taps_not_increasing');
  assert.equal(reason(validate({ seed: 42, taps: [encodeTap(RULES.maxRunTicks, 0, 0)] })), 'tap_out_of_range');
  assert.equal(reason(validate({ seed: -1, taps: [] })), 'bad_seed');
  // a tap on empty ice: the client never sends those
  const s = newGame(42, RULES);
  let empty = -1;
  for (let i = 0; i < s.n * s.n && empty < 0; i++) if (!s.board[i]) empty = i;
  assert.equal(reason(validate({ seed: 42, taps: [encodeTap(1, empty % s.n, Math.floor(empty / s.n))] })), 'tap_without_effect');
});

test('the result carries score, floes, crashes and checksum', () => {
  const s = newGame(1, RULES);
  run(s, 100000);
  const r = resultOf(s);
  assert.equal(r.rulesVersion, 'fr-rules-2');
  assert.equal(r.score, 0);
  assert.equal(r.ticks, 3600);
});

test('the replay fits easily in a free Worker CPU budget (10 ms)', () => {
  const runs = [] as { seed: number; taps: number[] }[];
  for (let seed = 100; seed < 130; seed++) runs.push({ seed, taps: playBot(seed, bots[0]!) });
  const t0 = performance.now();
  for (const r of runs) replay(r);
  const per = (performance.now() - t0) / runs.length;
  console.log(`  average replay: ${per.toFixed(2)} ms`);
  assert.ok(per < 5, `${per} ms per run`);
});

test('S10: big animals: a bear is blocked through any of its 4 cells; whale 30, bear 40', () => {
  const s = newGame(1, RULES, true);
  setFloe(s, 6, [
    { id: 90, kind: 'bear', x: 2, y: 2, dir: 1 }, // facing right: cells (2,2),(2,3),(1,2),(1,3)
    { id: 91, kind: 'penguin', x: 5, y: 3, dir: 2 },
    { id: 92, kind: 'whale', x: 0, y: 5, dir: 3 }, // facing left: cells (0,5),(1,5),(2,5)
  ]);
  assert.deepEqual(cellsOf(s.pieces[0]!).sort(), [[1, 2], [1, 3], [2, 2], [2, 3]]);
  assert.ok(tap(s, 1, 2));
  assert.equal(s.crashes, 1, 'the penguin in its lower lane blocks the bear');
  assert.ok(tap(s, 2, 5));
  assert.equal(s.score, 30, 'whale: 3 cells x 10');
  assert.ok(tap(s, 5, 3));
  assert.ok(tap(s, 2, 3));
  assert.equal(s.score, 30 + 10 + 40 + RULES.floeBonus);
});

test('S10: floes from the fourth on hold seals, walruses, bears and whales', () => {
  const s = newGame(9, makeRules({ roundSeconds: 3600 }));
  const seen = new Set<string>();
  while (s.floes < 6) {
    for (const p of s.pieces) seen.add(p.kind);
    const f = freePieces(s)[0]!;
    tap(s, f.x, f.y);
  }
  assert.deepEqual([...seen].sort(), ['bear', 'penguin', 'seal', 'walrus', 'whale']);
});

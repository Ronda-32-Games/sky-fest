import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planTutorial, TutorialRun } from '../src/client/tutorial.ts';
import { tapAllowed, type Phase } from '../src/client/input.ts';
import { readFileSync } from 'node:fs';

test('ghost demo: pulse, one tap, a chain that reaches the par, then it ends', () => {
  const p = planTutorial();
  assert.ok(p, 'no tutorial plan found');
  const run = new TutorialRun(p);
  assert.equal(run.pulse, p.shell);
  const seen: string[] = [];
  let lit = 0, perfect = false;
  for (let i = 0; i < 1000 && !run.done; i++) {
    run.tick();
    for (const e of run.s.events!) {
      seen.push(e.type);
      if (e.type === 'chainEnd') { lit = e.lit; perfect = e.perfect; }
    }
    run.s.events!.length = 0;
  }
  assert.ok(run.done);
  assert.equal(seen.filter(t => t === 'tap').length, 1);
  assert.equal(seen.filter(t => t === 'chainEnd').length, 1);
  assert.equal(lit, p.par);
  assert.ok(perfect, 'the demo ends on a perfect chain');
  assert.equal(run.pulse, null);
  assert.ok(run.s.ms / 1000 < 16, `lasts ${run.s.ms / 1000} s`);
});

test('ghost demo: taps on the sky do nothing, only a real round takes them', () => {
  const phases: Phase[] = ['menu', 'loading', 'tutorial', 'playing', 'ending', 'paused', 'result'];
  for (const ph of phases) assert.equal(tapAllowed(ph), ph === 'playing', ph);
  // main.ts routes every sky tap through tapAllowed and returns early in the tutorial
  const main = readFileSync(new URL('../src/client/main.ts', import.meta.url), 'utf8');
  assert.match(main, /tapAllowed\(phase\)/);
  assert.match(main, /if \(phase === 'tutorial'\) \{ e\.preventDefault\(\); return; \}/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planTutorial, TutorialRun } from '../src/client/tutorial.ts';

test('ghost tutorial: a dive, a bonk, another dive, then it ends', () => {
  const p = planTutorial();
  assert.ok(p, 'no tutorial plan found');
  assert.equal(p.steps.length, 3);
  const run = new TutorialRun(p);
  const seen: string[] = [];
  for (let i = 0; i < 4000 && !run.done; i++) {
    run.tick();
    for (const e of run.s.events!) if (e.type === 'dive' || e.type === 'bonk') seen.push(e.type);
    run.s.events!.length = 0;
  }
  assert.ok(run.done);
  assert.deepEqual(seen, ['dive', 'bonk', 'dive']);
  assert.ok(p.endTick / 60 < 16, `lasts ${p.endTick / 60} s`);
});

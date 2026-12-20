import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_SECONDS, cuesFor, diveNote, musicIntensity, riserBar, SCALE, sectionAt } from '../src/client/cues.ts';
import type { Piece, SimEvent } from '../src/rules/index.ts';

const pg: Piece = { id: 1, kind: 'penguin', x: 0, y: 0, dir: 0 };

test('S6: each game event maps to its sound cue (swish+splash, bonk, marimba)', () => {
  const evs: SimEvent[] = [
    { type: 'dive', piece: pg, points: 10, n: 5 },
    { type: 'bonk', piece: pg, dist: 1, blocker: 2 },
    { type: 'clear', floe: 0, bonus: 50 },
    { type: 'floe', floe: 1, n: 6 },
    { type: 'end', cause: 'time' },
  ];
  assert.deepEqual(cuesFor(evs).map(c => c.cue), ['dive', 'bonk', 'clear', 'end']);
});

test('S6: clean dives climb the scale and a bonk resets it', () => {
  const combo = { n: 0 };
  const dive = (): SimEvent => ({ type: 'dive', piece: pg, points: 10, n: 5 });
  const a = cuesFor([dive()], combo)[0]!, b = cuesFor([dive()], combo)[0]!;
  assert.equal(a.note, SCALE[0]);
  assert.ok(b.note! > a.note!);
  assert.equal(diveNote(99), SCALE[SCALE.length - 1]);
  cuesFor([{ type: 'bonk', piece: pg, dist: 0, blocker: 2 }], combo);
  assert.equal(cuesFor([dive()], combo)[0]!.note, SCALE[0]);
});

test('in a match the music goes chill, groove, action and back to chill', () => {
  const at = (bar: number) => sectionAt(bar, 'play', 1);
  assert.deepEqual([0, 3].map(at), ['chill', 'chill']);
  assert.deepEqual([4, 11].map(at), ['groove', 'groove']);
  assert.deepEqual([12, 19].map(at), ['action', 'action']);
  assert.deepEqual([20, 23].map(at), ['chill', 'chill']);
  assert.equal(at(24), 'chill', 'the form loops');
});

test('the menu stays chill and the last 15 s are always action', () => {
  assert.equal(sectionAt(14, 'menu', 1), 'chill');
  assert.equal(sectionAt(0, 'play', 2), 'action');
  assert.equal(musicIntensity(ACTION_SECONDS + 1), 1);
  assert.equal(musicIntensity(ACTION_SECONDS), 2);
});

test('a riser plays in the bar before the action starts', () => {
  assert.equal(riserBar(11, 'play'), true);
  assert.equal(riserBar(10, 'play'), false);
  assert.equal(riserBar(11, 'menu'), false);
});

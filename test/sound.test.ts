import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_SECONDS, BASE_NOTE, burstNote, cuesFor, MAX_STEP, musicIntensity, riserBar, sectionAt } from '../src/client/cues.ts';
import type { SimEvent } from '../src/rules/index.ts';

test('First seconds: tap = launch whistle + pop; each burst of the chain pops a semitone higher', () => {
  const evs: SimEvent[] = [
    { type: 'tap', shell: 0, x: 1, y: 1 },
    { type: 'burst', shell: 0, kind: 'normal', x: 1, y: 1, n: 1 },
    { type: 'burst', shell: 1, kind: 'normal', x: 1, y: 1, n: 2 },
    { type: 'burst', shell: 2, kind: 'peony', x: 1, y: 1, n: 3 },
  ];
  const cues = cuesFor(evs);
  assert.deepEqual(cues.map(c => c.cue), ['launch', 'pop', 'pop']);
  assert.equal(cues[0]!.note, BASE_NOTE);
  const semitone = Math.pow(2, 1 / 12);
  assert.ok(Math.abs(cues[1]!.note! / cues[0]!.note! - semitone) < 1e-9);
  assert.ok(Math.abs(cues[2]!.note! / cues[1]!.note! - semitone) < 1e-9);
});

test('First seconds: a perfect chain gets crackle + chime, a short chain or a dud a soft fizzle', () => {
  const end = (perfect: boolean, dud = false): SimEvent => ({ type: 'chainEnd', lit: 5, par: 5, perfect, points: 5, dud });
  assert.deepEqual(cuesFor([end(true)]).map(c => c.cue), ['perfect']);
  assert.deepEqual(cuesFor([end(false)]).map(c => c.cue), ['fizzle']);
  assert.deepEqual(cuesFor([end(false, true)]).map(c => c.cue), ['fizzle']);
  assert.deepEqual(cuesFor([{ type: 'dud', shell: 0, x: 0, y: 0 }]).map(c => c.cue), []);
  assert.deepEqual(cuesFor([{ type: 'sky', n: 2, shells: 10 }, { type: 'end' }]).map(c => c.cue), ['end']);
});

test('the pop climb stops at the top instead of going out of range', () => {
  assert.equal(burstNote(-3), BASE_NOTE);
  assert.equal(burstNote(MAX_STEP + 40), burstNote(MAX_STEP));
  assert.ok(Math.abs(burstNote(12) / BASE_NOTE - 2) < 1e-9, 'twelve semitones = one octave');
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

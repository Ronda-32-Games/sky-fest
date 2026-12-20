/**
 * Which sound each game event plays. Pure functions (no Web Audio), so they are testable
 * in Node; audio.ts turns the cues into sound.
 */
import type { SimEvent } from '../rules/index.ts';

/** D5: the first pop of a chain. Every following burst pops one semitone higher. */
export const BASE_NOTE = 587.33;
/** Highest step of the climb (two octaves); a long chain stays at the top. */
export const MAX_STEP = 24;

export type CueName = 'launch' | 'pop' | 'fizzle' | 'perfect' | 'end';
export interface Cue { cue: CueName; note?: number }

/** Pitch (Hz) of the n-th burst of a chain (0-based): one semitone per burst. */
export function burstNote(n: number): number {
  const k = Math.max(0, Math.min(MAX_STEP, Math.floor(n)));
  return BASE_NOTE * Math.pow(2, k / 12);
}

/**
 * Sound cues for the events of one tick:
 * - tap: launch whistle + the first pop (the tapped shell);
 * - each later burst of the chain: a pop one semitone higher;
 * - chain end: crackle + chime if it reached the par, otherwise a soft fizzle (short of par or a dud);
 * - end of the round: the closing notes.
 */
export function cuesFor(evs: readonly SimEvent[]): Cue[] {
  const out: Cue[] = [];
  for (const e of evs) {
    switch (e.type) {
      case 'tap': out.push({ cue: 'launch', note: burstNote(0) }); break;
      case 'burst': if (e.n > 1) out.push({ cue: 'pop', note: burstNote(e.n - 1) }); break;
      case 'chainEnd': out.push({ cue: e.perfect ? 'perfect' : 'fizzle' }); break;
      case 'end': out.push({ cue: 'end' }); break;
    }
  }
  return out;
}

export type Section = 'chill' | 'groove' | 'action';

/** Song form in a match, one entry per bar (24 bars ≈ 55 s at 104 BPM), then it loops. */
const FORM: readonly Section[] = [
  ...Array<Section>(4).fill('chill'),
  ...Array<Section>(8).fill('groove'),
  ...Array<Section>(8).fill('action'),
  ...Array<Section>(4).fill('chill'),
];

/** Section that plays at a bar. The menu stays chill; in the last 15 s it is always action. */
export function sectionAt(bar: number, mode: 'menu' | 'play', intensity: 1 | 2): Section {
  if (mode === 'menu') return 'chill';
  if (intensity === 2) return 'action';
  return FORM[bar % FORM.length]!;
}

/** True in the bar right before the action starts: a noise riser builds into it. */
export function riserBar(bar: number, mode: 'menu' | 'play'): boolean {
  if (mode === 'menu') return false;
  const i = bar % FORM.length;
  return FORM[i] !== 'action' && FORM[(i + 1) % FORM.length] === 'action';
}

/** Seconds left from which the music stays in the action section. */
export const ACTION_SECONDS = 15;

/** Music layers: 1 normal, 2 in the last ACTION_SECONDS (forces the action section). */
export function musicIntensity(secondsLeft: number): 1 | 2 {
  return secondsLeft <= ACTION_SECONDS ? 2 : 1;
}

/**
 * Seconds the burst visuals and the pops wait after the tap: the launch whistle and the rising
 * trail fill that gap, so the pop lands when the shell reaches the sky.
 */
export const LAG = 0.12;

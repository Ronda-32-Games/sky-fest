/**
 * Which sound each game event plays. Pure functions (no Web Audio), so they are testable
 * in Node; audio.ts turns the cues into sound.
 */
import type { SimEvent } from '../rules/index.ts';

/** C major pentatonic, two octaves (Hz). Each dive in a row without a crash climbs one step. */
export const SCALE = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99, 880] as const;

export type CueName = 'dive' | 'bonk' | 'clear' | 'end';
export interface Cue { cue: CueName; note?: number }

/** Note of a dive after `streak` clean dives in a row (stays at the top). */
export function diveNote(streak: number): number {
  return SCALE[Math.max(0, Math.min(SCALE.length - 1, Math.floor(streak)))]!;
}

/** Sound cues for the events of one tick. `combo` counts clean dives in a row. */
export function cuesFor(evs: readonly SimEvent[], combo = { n: 0 }): Cue[] {
  const out: Cue[] = [];
  for (const e of evs) {
    switch (e.type) {
      case 'dive': out.push({ cue: 'dive', note: diveNote(combo.n++) }); break;
      case 'bonk': out.push({ cue: 'bonk' }); combo.n = 0; break;
      case 'clear': out.push({ cue: 'clear' }); break;
      case 'end': out.push({ cue: 'end' }); break;
    }
  }
  return out;
}

export type Section = 'chill' | 'groove' | 'action';

/** Song form in a match, one entry per bar (24 bars ≈ 51 s at 112 BPM), then it loops. */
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

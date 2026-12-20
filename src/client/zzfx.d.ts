// Minimal types for the parts of ZzFX we use (the package ships no .d.ts).
declare module 'zzfx' {
  export const ZZFX: {
    sampleRate: number;
    audioContext: AudioContext;
    buildSamples(...params: number[]): number[];
  };
}

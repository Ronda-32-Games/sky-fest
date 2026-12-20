/**
 * Sound effects and music, synthesized with Web Audio: no audio files to download.
 *
 * Graph: sfx ─────────────┐
 *        music → duck ────┼→ master → limiter → speakers
 * The duck gain dips the music under big hits without touching the music volume.
 * Browsers only allow sound after a tap, so nothing plays until unlock().
 */
import { type Cue, riserBar, sectionAt } from './cues.ts';

type Store = { get<T>(k: string): T | null; set(k: string, v: unknown): void };
export type MusicMode = 'off' | 'menu' | 'play';
/** Which synth makes the sound effects: hand-made Web Audio nodes or ZzFX samples. Music is always ours. */
export type SfxStyle = 'classic' | 'zzfx';

/**
 * ZzFX parameter lists, in its order: volume, randomness, frequency, attack, sustain, release,
 * shape (0 sine, 1 triangle, 2 saw, 3 tan, 4 noise, 5 square), shapeCurve, slide, deltaSlide,
 * pitchJump, pitchJumpTime, repeatTime, noise, modulation, bitCrush, delay, sustainVolume,
 * decay, tremolo, filter (negative = low-pass, positive = high-pass).
 * Randomness stays 0 so a list always builds the same buffer (cached); playback varies the pitch.
 */
const ZZ = {
  plip: (f: number) => [1, 0, f, 0, .01, .1, 0, 1, 0, 0, f, .03, 0, 0, 0, 0, 0, 1, .02],
  splash: [1, 0, 800, .01, .04, .22, 4, 1, -20, 0, 0, 0, 0, .6, 0, 0, 0, .8, 0, 0, -1800],
  bonk: [1, 0, 200, 0, .03, .1, 2, 1.5, -15, 0, 0, 0, 0, 0, 0, .15, 0, 1, .02, 0, -1200],
  tink: [1, 0, 1400, 0, 0, .08, 0, 1, 10],
  chime: (f: number) => [1, 0, f, 0, .02, .22, 1, 1, 0, 0, 0, 0, .05, 0, 0, 0, 0, 1, 0, .3],
  whoosh: [1, 0, 400, .02, .05, .45, 4, 1, -10, 0, 0, 0, 0, .3, 0, 0, 0, 1, 0, 0, -1200],
  fall: (f: number) => [1, 0, f, .01, .1, .4, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, .08],
  click: [1, 0, 1500, 0, 0, .03, 1, 1],
} as const;

const BPM = 100;
const STEP = 60 / BPM / 4;   // one 16th note in seconds
const LOOKAHEAD = 0.12;      // schedule this far ahead (s)
// Cold A minor loop, one chord per bar, open voicings: Am, Fmaj7, Cadd9, Esus4 (Hz, low octave).
const CHORDS = [
  [110, 130.81, 164.81],
  [87.31, 130.81, 164.81],
  [130.81, 146.83, 196],
  [82.41, 110, 123.47],
] as const;
const ARP = [0, 2, 1, 2, 0, 2, 1, 2] as const;
// Glass-bell lead for the action section: one 8th-note phrase per chord (A minor pentatonic, 0 = rest).
const LEAD = [
  [1318.5, 0, 1046.5, 0, 880, 0, 1046.5, 0],
  [1046.5, 0, 880, 783.99, 0, 659.25, 0, 0],
  [1174.66, 0, 1046.5, 0, 880, 0, 783.99, 0],
  [880, 0, 0, 783.99, 0, 659.25, 0, 0],
] as const;

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private duck!: GainNode;
  private noise!: AudioBuffer;
  private mode: MusicMode = 'off';
  private intensity: 1 | 2 = 1;
  private step = 0;
  private bar = 0;
  private nextAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  enabled: boolean;
  style: SfxStyle;
  private zz: ((...p: number[]) => number[]) | null = null;
  private zzLoad: Promise<void> | null = null;
  private zzCache = new Map<string, AudioBuffer>();

  constructor(private store: Store) {
    this.enabled = store.get<boolean>('ss.sound') ?? true;
    // ?sfx=classic or ?sfx=zzfx picks the effects synth for a test run.
    const q = new URLSearchParams(globalThis.location?.search ?? '').get('sfx');
    this.style = q === 'classic' ? 'classic' : 'zzfx';
  }

  /**
   * Loads ZzFX after the first tap. Importing it creates its own AudioContext, which we close at
   * once: only its sample generator is used, and the samples play through our graph (mute, limiter).
   */
  whenZzfx(): Promise<void> {
    this.zzLoad ??= import('zzfx').then(({ ZZFX }) => {
      void ZZFX.audioContext.close().catch(() => {});
      ZZFX.sampleRate = this.ctx?.sampleRate ?? 44100;
      this.zz = (...p) => ZZFX.buildSamples(...p);
    }).catch(() => { this.zz = null; }); // no ZzFX → the classic effects keep playing
    return this.zzLoad;
  }

  /** Call from a tap: creates or resumes the audio context. */
  unlock() {
    if (!this.ctx) {
      const AC = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try { this.build(new AC()); } catch { return; }
    }
    if (this.ctx!.state === 'suspended' && !document.hidden) void this.ctx!.resume();
  }

  private build(ctx: AudioContext) {
    this.ctx = ctx;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 12;
    lim.attack.value = 0.003; lim.release.value = 0.25;
    lim.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = this.enabled ? 0.8 : 0;
    this.master.connect(lim);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
    this.duck = ctx.createGain(); this.duck.connect(this.master);
    this.music = ctx.createGain(); this.music.gain.value = 0; this.music.connect(this.duck);
    const len = Math.floor(ctx.sampleRate * 0.5);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyMode();
    void this.whenZzfx();
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    this.store.set('ss.sound', on);
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
    if (on) this.unlock();
  }

  /** Pause all sound while the app is in the background. */
  suspend() { if (this.ctx?.state === 'running') void this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume(); }

  setMode(m: MusicMode) {
    if (m === this.mode) return;
    this.mode = m;
    if (m !== 'play') this.intensity = 1;
    if (m === 'play') { this.step = 0; this.bar = 0; } // every match starts at the top of the song
    this.applyMode();
  }

  setIntensity(i: 1 | 2) { this.intensity = i; }

  private applyMode() {
    const ctx = this.ctx;
    if (!ctx) return;
    const vol = this.mode === 'play' ? 0.55 : this.mode === 'menu' ? 0.35 : 0;
    this.music.gain.setTargetAtTime(vol, ctx.currentTime, 0.4);
    if (this.mode === 'off') { if (this.timer) { clearInterval(this.timer); this.timer = null; } return; }
    if (!this.timer) {
      this.nextAt = ctx.currentTime + 0.05;
      this.timer = setInterval(() => this.schedule(), 25);
    }
  }

  // ---- music --------------------------------------------------------------
  private schedule() {
    const ctx = this.ctx!;
    if (ctx.state !== 'running') { this.nextAt = ctx.currentTime + 0.05; return; }
    while (this.nextAt < ctx.currentTime + LOOKAHEAD) {
      this.musicStep(this.bar, this.step, this.nextAt);
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar++;
      this.nextAt += STEP;
    }
  }

  private musicStep(bar: number, s: number, t: number) {
    const ch = CHORDS[bar % 4]!;
    const mode = this.mode === 'play' ? 'play' : 'menu';
    const sec = sectionAt(bar, mode, this.intensity);
    const inGame = mode === 'play';
    const action = sec === 'action', groove = sec === 'groove';

    // icy pad: always; opens up in action
    if (s === 0) for (const f of ch) this.pad(f * 2, t, STEP * 16, action ? 1400 : 700);
    // glass arpeggio: 8ths, 16ths in action
    if (s % 2 === 0 || action) {
      const n = ARP[(action ? s : s >> 1) % ARP.length]!;
      const oct = action ? 8 : 4;
      this.bell(ch[n]! * oct, t, inGame ? (action ? 0.028 : 0.04) : 0.03, 0.6);
    }
    if (!inGame) return;

    // drums
    const kick = action ? s % 4 === 0 : groove ? s === 0 || s === 8 || s === 11 : s === 0;
    if (kick) this.kick(t, action ? 0.4 : 0.3);
    if ((groove || action) && (s === 4 || s === 12)) this.clap(t);
    if (groove && s % 4 === 2) this.ice(t, 0.03);
    if (action) this.ice(t, s % 2 === 0 ? 0.025 : 0.04);
    if (action && s === 0 && sectionAt(bar - 1, mode, this.intensity) !== 'action') this.crashCymbal(t);

    // bass
    const root = ch[0]! / 2;
    if (sec === 'chill' && s === 0) this.tone('sine', root, t, 0.5, 0.2, this.music);
    if (groove && [0, 3, 6, 8, 10, 14].includes(s)) this.tone('sine', s === 6 || s === 14 ? root * 1.5 : root, t, 0.2, 0.24, this.music);
    if (action && s % 2 === 0) this.bass(s % 4 === 2 ? root * 2 : root, t);

    // lead
    if (action && s % 2 === 0) {
      const f = LEAD[bar % 4]![s >> 1]!;
      if (f) this.bell(f, t, 0.06, 0.9);
    }

    // build-up into the action
    if (riserBar(bar, mode) && this.intensity === 1) {
      if (s === 0) this.riser(t, STEP * 16);
      if (s >= 12) this.clap(t, 0.12 + (s - 12) * 0.04);
    }
  }

  private bass(f: number, t: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(700, t); lp.frequency.exponentialRampToValueAtTime(200, t + 0.15);
    g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(lp); lp.connect(g); g.connect(this.music); o.start(t); o.stop(t + 0.2);
  }

  /** Glass bell / celesta: a sine plus a quiet inharmonic partial, long soft tail. */
  private bell(f: number, t: number, vol: number, len: number) {
    const ctx = this.ctx!;
    for (const [mul, v] of [[1, 1], [2.76, 0.3], [5.4, 0.12]] as const) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f * mul;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0005, t + len / mul ** 0.5);
      o.connect(g); g.connect(this.music); o.start(t); o.stop(t + len + 0.05);
    }
  }

  /** Ice crackle: a tiny bright noise tick (the hi-hat of this song). */
  private ice(t: number, vol: number) { this.noiseHit(t, 'highpass', 7500, 0.03, vol, this.music); }

  private clap(t: number, vol = 0.18) {
    this.noiseHit(t, 'bandpass', 1800, 0.12, vol, this.music);
    this.tone('triangle', 190, t, 0.06, vol * 0.4, this.music);
  }

  private crashCymbal(t: number) { this.noiseHit(t, 'highpass', 5000, 1.1, 0.12, this.music); }

  private riser(t: number, len: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.Q.value = 2;
    hp.frequency.setValueAtTime(400, t); hp.frequency.exponentialRampToValueAtTime(7000, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.12, t + len);
    src.connect(hp); hp.connect(g); g.connect(this.music); src.start(t); src.stop(t + len);
  }

  private pad(f: number, t: number, len: number, cutoff = 900) {
    const ctx = this.ctx!;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.045, t + 0.4);
    g.gain.setValueAtTime(0.045, t + len - 0.3);
    g.gain.linearRampToValueAtTime(0, t + len);
    lp.connect(g); g.connect(this.music);
    for (const det of [-9, 9]) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(t + len + 0.05);
    }
  }

  private kick(t: number, vol = 0.35) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g); g.connect(this.music); o.start(t); o.stop(t + 0.2);
  }


  // ---- building blocks ----------------------------------------------------
  private tone(type: OscillatorType, f: number, t: number, len: number, vol: number, out: AudioNode, toF?: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (toF) o.frequency.exponentialRampToValueAtTime(toF, t + len);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02);
  }

  private noiseHit(t: number, type: BiquadFilterType, f: number, len: number, vol: number, out: AudioNode, toF?: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.setValueAtTime(f, t);
    if (toF) flt.frequency.exponentialRampToValueAtTime(toF, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    src.connect(flt); flt.connect(g); g.connect(out);
    src.start(t, Math.random() * 0.2); src.stop(t + len + 0.02);
  }

  /** Small random pitch change so repeated sounds do not feel mechanical. */
  private vary(f: number) { return f * (1 + (Math.random() - 0.5) * 0.03); }

  private dip(t: number, len: number) {
    this.duck.gain.cancelScheduledValues(t);
    this.duck.gain.setTargetAtTime(0.35, t, 0.02);
    this.duck.gain.setTargetAtTime(1, t + len, 0.25);
  }

  private ready(): number | null {
    if (!this.ctx || !this.enabled || this.ctx.state !== 'running') return null;
    return this.ctx.currentTime;
  }

  /** Plays one ZzFX sound at time t through the effects bus; buffers are cached per parameter list. */
  private zzPlay(t: number, vol: number, p: readonly number[], rate = this.vary(1)) {
    const ctx = this.ctx!;
    const key = p.join(',');
    let buf = this.zzCache.get(key);
    if (!buf) {
      const s = this.zz!(...p);
      buf = ctx.createBuffer(1, s.length, ctx.sampleRate);
      buf.getChannelData(0).set(s);
      if (this.zzCache.size < 64) this.zzCache.set(key, buf);
    }
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate; g.gain.value = vol;
    src.connect(g); g.connect(this.sfx); src.start(t);
  }

  private playZz(c: Cue, t: number) {
    const n = c.note ?? 440;
    switch (c.cue) {
      case 'dive':
        this.zzPlay(t, .2, ZZ.plip(n * 2));
        this.zzPlay(t + 0.12, .3, ZZ.splash);
        break;
      case 'bonk':
        this.zzPlay(t, .3, ZZ.bonk);
        this.zzPlay(t + 0.06, .08, ZZ.tink);
        break;
      case 'clear':
        [523.25, 659.25, 783.99].forEach((f, i) => this.zzPlay(t + i * 0.08, .22, ZZ.chime(f), 1));
        this.zzPlay(t + 0.26, .3, ZZ.whoosh);
        this.dip(t, 0.8);
        break;
      case 'end':
        [783.99, 659.25, 523.25, 392].forEach((f, i) => this.zzPlay(t + i * 0.12, .18, ZZ.fall(f), 1));
        break;
    }
  }

  // ---- effects ------------------------------------------------------------
  play(c: Cue) {
    const t = this.ready();
    if (t === null) return;
    if (this.style === 'zzfx' && this.zz) { this.playZz(c, t); return; }
    const out = this.sfx, n = c.note ?? 440;
    switch (c.cue) {
      case 'dive':
        this.noiseHit(t, 'bandpass', this.vary(1800), 0.12, 0.14, out, 4200);
        this.tone('sine', n * 2, t, 0.12, 0.16, out);
        this.noiseHit(t + 0.14, 'lowpass', 900, 0.28, 0.24, out, 300);
        break;
      case 'bonk':
        this.tone('square', 220, t, 0.09, 0.14, out, 110);
        this.tone('sine', 1400, t + 0.06, 0.08, 0.08, out, 1900);
        break;
      case 'clear':
        [523.25, 659.25, 783.99].forEach((f, i) => { this.tone('sine', f, t + i * 0.08, 0.22, 0.2, out); this.tone('sine', f * 4, t + i * 0.08, 0.05, 0.05, out); });
        this.noiseHit(t + 0.26, 'lowpass', 1200, 0.5, 0.3, out, 250);
        this.dip(t, 0.8);
        break;
      case 'end':
        [783.99, 659.25, 523.25, 392].forEach((f, i) => this.tone('triangle', f, t + i * 0.12, 0.5, 0.15, out));
        break;
    }
  }

  /** Short click for buttons. */
  click() {
    const t = this.ready();
    if (t === null) return;
    if (this.style === 'zzfx' && this.zz) this.zzPlay(t, .05, ZZ.click, 1);
    else this.tone('square', 1500, t, 0.035, 0.035, this.sfx);
  }
}

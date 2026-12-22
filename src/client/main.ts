/**
 * Client: input, fixed-step loop, HUD and screens.
 * A tap on the sky is applied on the next tick, like the server replay:
 * tick at roundMs → tap(x, y) → step(). Only taps with an effect are recorded.
 */
import { compareResults, getPar, newGame, RULES, resultOf, secondsLeft, step, tap, type GameState, type Result, type Tap } from '../rules/index.ts';
import { haptic, initTelegram, readTestMode, storage, tg } from './env.ts';
import { dailyAvailable, type DailyState, finishDaily, startDaily } from './api.ts';
import { makeTracker } from './track.ts';
import { shareScore, webLink, webShareText } from './challenge.ts';
import { makeSocial } from './social.ts';
import { Renderer } from './render.ts';
import { runSelftest } from './selftest.ts';
import { showSfxLab } from './sfxlab.ts';
import { Sound } from './audio.ts';
import { cuesFor, musicIntensity } from './cues.ts';
import { planTutorial, type TutorialPlan, TutorialRun } from './tutorial.ts';
import { advance, START_ACC } from './clock.ts';
import { FrameStats, gpuName } from './framestats.ts';
import { type Phase, tapAllowed } from './input.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

initTelegram();
const mode = readTestMode();
const store = storage();
const rules = RULES;
const renderer = new Renderer($<HTMLCanvasElement>('c'));
const track = makeTracker(mode);
const sound = new Sound(store);
const social = makeSocial(store);
// the canvas text uses Bungee: ask for it early so the first chain counter is not drawn in a fallback
void document.fonts?.load('40px Bungee').catch(() => {});

let phase: Phase = 'menu';
let s: GameState = newGame(mode.seed ?? 7, rules, true);
let taps: Tap[] = [];
let pending: { x: number; y: number } | null = null;
let daily: { token: string; day: string } | null = null;
let startedAt = 0;
renderer.reset(s);

const DT = rules.tickMs / 1000;
const PAUSE_GAP_S = mode.test ? 30 : 1; // a jump of more than 1 s pauses without penalty (test runs tolerate slow tooling)
const END_DELAY_MS = 900;
let acc = START_ACC(DT), last = performance.now();
let fps = 0, fpsMin = 999, frames = 0, fpsT = 0;
const frameStats = new FrameStats();
const gpu = mode.test ? gpuName() : '';

// ---- screens ------------------------------------------------------------
function show(id: string | null) {
  for (const o of ['menu', 'pause', 'result', 'selftest']) $(o).hidden = o !== id;
  // menus sit on a solid backdrop: the game HUD would only add noise behind them
  $('hud').hidden = id !== null && id !== 'pause';
}

function newSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]!;
}

/** show a big GO! on the next real start (right after the demo) */
let goNext = false;

function begin(seed: number) {
  s = newGame(seed, rules, true);
  taps = []; pending = null; acc = START_ACC(DT); last = performance.now();
  fpsMin = 999; fps = 0; frameStats.reset();
  renderer.reset(s);
  renderer.demo = false;
  if (goNext) { goNext = false; renderer.go(); }
  startedAt = Date.now();
  phase = 'playing';
  sound.setMode('play');
  show(null);
}

async function beginDaily() {
  if (!dailyAvailable(mode)) {
    $('m-note').textContent = mode.noRecord ? 'No Daily in test runs (seed).' : 'Open Sky Fest from Telegram to play the Daily.';
    return;
  }
  if (maybeTutorial(() => { void beginDaily(); })) return;
  phase = 'loading';
  $('m-note').textContent = 'Loading today’s Daily…';
  try {
    const r = await startDaily();
    if (!r.ok && r.reason === 'no_attempts') {
      phase = 'menu';
      $('m-note').textContent = 'No Daily attempts left today.';
      setDaily({ attemptsLeft: 0 } as DailyState);
      return;
    }
    if (!r.ok) throw new Error(r.reason);
    $('b-daily').textContent = `Daily · ${r.attemptsLeft} left`;
    daily = { token: r.token, day: r.day };
    $('m-note').textContent = '';
    begin(r.seed);
  } catch (e) {
    phase = 'menu';
    $('m-note').textContent = 'Could not reach the server. Try Practice.';
  }
}

function beginPractice() {
  daily = null;
  if (maybeTutorial(beginPractice)) return;
  track.add('practice_start');
  begin(mode.seed ?? newSeed());
}

// ---- ghost demo ---------------------------------------------------------
let tut: TutorialRun | null = null;
let afterTut: (() => void) | null = null;
let plan: TutorialPlan | null | undefined;
/** shown before the first game unless the phone or the server already saw it */
let tutorialSeen = mode.tutorial ? false : !!store.get<boolean>('sf.tutorial');
if (!mode.tutorial && track.on) void track.tutorialDone().then(d => { if (d) tutorialSeen = true; });
let forceTut = mode.tutorial;

/** If due, starts the demo and remembers what to do when it ends. */
function maybeTutorial(next: () => void, force = false): boolean {
  if (!force && !forceTut && (tutorialSeen || mode.selftest)) return false;
  forceTut = false;
  if (plan === undefined) plan = planTutorial();
  if (!plan) return false;
  tut = new TutorialRun(plan);
  afterTut = next;
  s = tut.s;
  renderer.reset(s);
  renderer.demo = true;
  acc = START_ACC(DT); last = performance.now();
  phase = 'tutorial';
  show(null);
  $('hud').hidden = true;
  $('tut').hidden = false;
  return true;
}

function endTutorial(skipped: boolean) {
  if (!tut) return;
  tut = null;
  renderer.pulse = null;
  $('tut').hidden = true;
  $('hud').hidden = false;
  if (!tutorialSeen) {
    tutorialSeen = true;
    store.set('sf.tutorial', true);
    track.tutorial(skipped ? 'tutorial_skip' : 'tutorial_done');
  }
  const next = afterTut;
  afterTut = null;
  if (next) { goNext = true; next(); } else { phase = 'menu'; show('menu'); }
}

const TUT = { cap: $('tut-cap'), finger: $('tut-finger'), go: $('tut-go') };
function tutorialFrame() {
  const t = tut!;
  TUT.cap.textContent = t.caption;
  // the hand comes down 0.5 s before the tap and flashes on it
  const soon = t.nextTapIn !== null && t.nextTapIn < 500;
  TUT.finger.classList.toggle('press', soon || t.tapFlash > 0);
  TUT.finger.classList.toggle('flash', t.tapFlash > 0);
  TUT.finger.hidden = t.done || (t.nextTapIn === null && t.tapFlash === 0);
  TUT.go.textContent = t.done ? 'Play!' : 'Skip demo';
  TUT.go.classList.toggle('ready', t.done);
  renderer.pulse = t.pulse;
  const at = renderer.screenOf(t.s, t.target.x, t.target.y);
  TUT.finger.style.left = `${at.x}px`;
  TUT.finger.style.top = `${at.y}px`;
}

/** Daily button with the tries left (3 per day). Always visible: with no data it just says "Daily". */
function setDaily(st: DailyState | null) {
  const b = $<HTMLButtonElement>('b-daily');
  if (!st) { b.disabled = false; b.textContent = 'Daily'; return; }
  b.disabled = st.attemptsLeft <= 0;
  b.textContent = st.attemptsLeft > 0 ? `Daily · ${st.attemptsLeft} left` : 'Daily · back tomorrow';
  const best = st.best ? `Today: ${st.best.score} pts${st.rank ? ` · #${st.rank} of ${st.players}` : ''}` : '';
  $('m-daily').textContent = best;
}

async function refreshDaily() {
  if (!dailyAvailable(mode)) return setDaily(null);
  if (track.on) {
    const sess = await track.session();
    social.onSession(sess);
    return setDaily(sess?.daily ?? null);
  }
  // test mode: no session; if the server does not answer, tapping Daily says so
  setDaily(null);
}

/** the round on the result screen, for "Share score" */
let lastResult: Result | null = null;

async function finish() {
  phase = 'result';
  sound.setMode('menu');
  const r = resultOf(s);
  show('result');
  const again = $<HTMLButtonElement>('b-again'), menu = $<HTMLButtonElement>('b-menu'), share = $<HTMLButtonElement>('b-share');
  // the result is protected for 0.8 s so a late tap cannot close it
  again.disabled = menu.disabled = share.disabled = true;
  setTimeout(() => { again.disabled = menu.disabled = share.disabled = false; }, 800);
  lastResult = r;
  $('r-shared').hidden = true;

  $('r-score').textContent = `${r.score} points`;
  const stat = (n: number, one: string, many: string, good = false) => {
    const d = document.createElement('div');
    if (good && n > 0) d.className = 'good';
    const b = document.createElement('b'); b.textContent = `${n}`;
    const t = document.createElement('span'); t.textContent = n === 1 ? one : many;
    d.append(b, t);
    return d;
  };
  $('r-line').replaceChildren(stat(r.skies, 'sky', 'skies'), stat(r.perfects, 'perfect', 'perfects', true), stat(r.bestChain, 'best chain', 'best chain'));
  $('r-mode').textContent = daily ? `Daily ${daily.day}` : mode.noRecord ? 'Test run (no record)' : 'Practice';
  $('r-best').textContent = '';
  social.hideResult();

  if (daily) {
    $('r-best').textContent = 'Checking score…';
    again.hidden = true;
    try {
      const out = await finishDaily(daily.token, taps, r);
      if (out.ok && out.daily) {
        const d = out.daily;
        const friends = social.onDailyResult(out);
        $('r-best').textContent = `${d.rank ? `#${d.rank} of ${d.players} today` : 'Score confirmed ✓'}${friends}${out.improved ? '' : d.best ? `\nYour best today: ${d.best.score}` : ''}`;
        setDaily(d);
      } else {
        $('r-best').textContent = out.ok ? 'Score confirmed ✓' : `Score not accepted (${out.reason})`;
      }
    } catch {
      $('r-best').textContent = 'Could not send the score.';
    }
  } else {
    again.hidden = false;
    if (!mode.noRecord) savePracticeBest(r);
    track.practice(s.seed, taps.slice(), r, Date.now() - startedAt);
  }
}

function savePracticeBest(r: Result) {
  const best = store.get<{ score: number; perfects: number }>('sf.best');
  const better = !best || compareResults(r, best) < 0;
  if (better) store.set('sf.best', { score: r.score, perfects: r.perfects });
  const b = better ? r : best!;
  $('r-best').textContent = better && best ? 'New best!' : `Best: ${b.score} pts`;
}

// ---- input --------------------------------------------------------------
function onPress(e: Event) {
  // The demo is not a game: taps on the sky do nothing; only its button leaves it.
  if (phase === 'tutorial') { e.preventDefault(); return; }
  if (phase === 'paused') { phase = 'playing'; sound.setMode('play'); last = performance.now(); acc = START_ACC(DT); show(null); e.preventDefault(); }
}
$('c').addEventListener('pointerdown', e => {
  if (!e.isPrimary) return;
  if (tapAllowed(phase)) { pending = renderer.fieldAt(e.clientX, e.clientY, s); e.preventDefault(); } else onPress(e);
});
$('pause').addEventListener('pointerdown', onPress);
$('tut-go').addEventListener('click', () => { if (phase === 'tutorial') endTutorial(!tut?.done); });
addEventListener('keydown', e => { if (e.code === 'Space' && phase === 'paused') onPress(e); });

$('b-practice').onclick = beginPractice;
$('b-daily').onclick = () => { void beginDaily(); };
$('b-again').onclick = () => (daily ? null : beginPractice());
$('b-menu').onclick = () => { phase = 'menu'; daily = null; show('menu'); };
$('b-st-close').onclick = () => { phase = 'menu'; show('menu'); };

// ---- privacy (the deletion request goes through the bot) -------------------
const PRIVACY_URL = new URL('privacy.html', location.href).href;
$('l-privacy').onclick = (e) => {
  e.preventDefault();
  const w = tg();
  if (w?.openLink) w.openLink(PRIVACY_URL); else open(PRIVACY_URL, '_blank');
};

// ---- public channel (socials → game → channel) -----------------------------
const CHANNEL_URL = 'https://t.me/ronda32g';
$('r-channel').onclick = (e) => {
  e.preventDefault();
  const w = tg();
  if (w?.openTelegramLink) w.openTelegramLink(CHANNEL_URL); else open(CHANNEL_URL, '_blank');
};
// ---- browser version: share the score in any chat ---------------------------
async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return; } catch { /* in-app browsers may block it */ }
  const t = document.createElement('textarea');
  t.value = text; t.readOnly = true;
  t.style.cssText = 'position:fixed;top:0;opacity:0;user-select:text;-webkit-user-select:text';
  document.body.append(t);
  t.select(); t.setSelectionRange(0, text.length);
  const ok = document.execCommand('copy');
  t.remove();
  if (!ok) throw new Error('copy');
}
async function shareLast() {
  if (!lastResult) return;
  // phones get the share sheet; on a computer, copying is quicker
  const sheet = typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;
  const out = await shareScore(webShareText(lastResult), {
    share: sheet ? text => navigator.share({ text }) : undefined,
    copy: copyText,
  });
  const note = out === 'copied' ? 'Copied! Paste it in any chat.' : out === 'failed' ? 'Could not copy. Take a screenshot!' : '';
  $('r-shared').textContent = note;
  $('r-shared').hidden = !note;
}
// ---- browser version: the menu and the result lead into Telegram ------------
if (!tg()?.initData) {
  const a = $<HTMLAnchorElement>('r-telegram');
  a.href = webLink(location.search);
  a.hidden = false;
  $('r-channel').hidden = true;
  // the Daily only runs in Telegram: this link and the Daily button both open it there
  if (!mode.noRecord) {
    const m = $<HTMLAnchorElement>('m-telegram');
    m.href = a.href;
    m.hidden = false;
    $('b-daily').onclick = () => m.click();
    $('b-share').hidden = false;
    $('b-share').onclick = () => { void shareLast(); };
  }
}
// ---- sound --------------------------------------------------------------
// Browsers only start audio after a tap: unlock on the first one, then music starts.
function unlockSound() {
  sound.unlock();
  if (phase !== 'playing') sound.setMode('menu');
}
document.addEventListener('pointerdown', unlockSound, { capture: true });
document.addEventListener('click', (e) => {
  unlockSound();
  const el = e.target as HTMLElement | null;
  if (el?.closest('button, .links a') && !el.closest('#sfxlab')) sound.click();
}, { capture: true });
const soundLink = $('l-sound');
const soundLabel = () => { soundLink.textContent = `Sound: ${sound.enabled ? 'on' : 'off'}`; };
soundLabel();
soundLink.onclick = (e) => { e.preventDefault(); sound.setEnabled(!sound.enabled); soundLabel(); };

function pause() {
  if (phase !== 'playing') return;
  phase = 'paused';
  pending = null;
  track.add('pause');
  sound.setMode('menu');
  show('pause');
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { pause(); sound.suspend(); } else sound.resume();
});

// ---- loop ---------------------------------------------------------------
function frame(now: number) {
  requestAnimationFrame(frame);
  let d = (now - last) / 1000;
  last = now;
  if (phase === 'tutorial' && tut) {
    const adv = advance(acc, d, DT); acc = adv.acc;
    for (let i = 0; i < adv.steps; i++) { tut.tick(); drainEvents(); }
    tutorialFrame();
  }
  if (phase === 'playing') {
    if (d > PAUSE_GAP_S) { pause(); d = 0; }
    const adv = advance(acc, d, DT); acc = adv.acc;
    for (let i = 0; i < adv.steps && !s.ended; i++) {
      if (pending !== null) {
        const c = pending, t = s.ms, aiming = s.phase === 'aim';
        pending = null;
        if (tap(s, c.x, c.y)) taps.push([t, c.x, c.y]);
        else if (aiming) renderer.miss(c.x, c.y);
      }
      step(s);
      drainEvents();
    }
    if (mode.test) frameStats.record(d * 1000, adv.steps);
    sound.setIntensity(musicIntensity(secondsLeft(s)));
    // let the last effects play before the result
    if (s.ended) { phase = 'ending'; setTimeout(() => { void finish(); }, END_DELAY_MS); }
    meter(d);
  }
  renderer.draw(s, Math.min(d, 0.1), acc * 1000);
  hud();
}

function drainEvents() {
  const evs = s.events!;
  if (!evs.length) return;
  for (const e of evs) {
    if (e.type === 'chainEnd') haptic(e.perfect ? 'good' : e.dud ? 'bad' : 'tap');
    else if (e.type === 'tap') haptic('tap');
  }
  for (const c of cuesFor(evs)) sound.play(c);
  renderer.onEvents(evs, s);
  evs.length = 0;
}

function meter(d: number) {
  if (!mode.test || d <= 0) return;
  frames++; fpsT += d;
  if (fpsT >= 0.5) {
    const f = frames / fpsT;
    fps = fps ? fps * 0.7 + f * 0.3 : f;
    if (f < fpsMin) fpsMin = f;
    frames = 0; fpsT = 0;
  }
}

const H = { sc: $('h-sc'), t: $('h-t'), sky: $('h-sky'), ms: $('ms') };
let hudKey = '';
function hud() {
  if (phase === 'menu' || phase === 'result' || phase === 'tutorial') return;
  const left = secondsLeft(s);
  // the par is solved once per sky (a few ms); the HUD asks for it when the sky starts
  const par = phase === 'playing' || phase === 'ending' ? getPar(s).par : 0;
  const key = `${s.score}|${left}|${s.skyNo}|${par}|${phase}`;
  if (key !== hudKey) {
    hudKey = key;
    H.sc.textContent = String(s.score);
    H.t.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    H.t.classList.toggle('hurry', left <= 10 && phase === 'playing');
    H.sky.innerHTML = `<b>SKY ${s.skyNo + 1}</b>PAR ${par || '…'}`;
  }
  if (mode.test) {
    H.ms.textContent = `fps ${fps.toFixed(0)} · min ${fpsMin === 999 ? '—' : fpsMin.toFixed(0)} · seed ${s.seed} · ms ${s.ms} · sky ${s.skyNo + 1} · taps ${taps.length} · lit ${s.sky.lit} · perfects ${s.perfects} · ${s.checksum.toString(16)}`;
    const f = frameStats.summary(), cv = $<HTMLCanvasElement>('c');
    H.ms.textContent += ` · ${f.hz}Hz · slow ${f.slow} · worst ${f.worstMs}ms · uneven ${f.uneven} · ${cv.width}x${cv.height}@${devicePixelRatio} · ${gpu}`;
  }
}

// Hook for automatic tests (test mode only).
if (mode.test) {
  (globalThis as unknown as { __cp: unknown }).__cp = {
    get s() { return s; }, get taps() { return taps; }, get phase() { return phase; },
    press(x: number, y: number) { if (tapAllowed(phase)) pending = { x: Math.round(x), y: Math.round(y) }; },
    /** the solver's tap for the current sky: { par, ms, x, y, shell } */
    best() { return getPar(s); },
    sound,
  };
}

// ---- start --------------------------------------------------------------
$('ms').hidden = !mode.test;
void refreshDaily();
if (mode.selftest) {
  const r = runSelftest();
  $('st-out').textContent = r.text;
  $('selftest').querySelector('h1')!.textContent = r.pass ? 'Self-test PASS' : 'Self-test FAIL';
  show('selftest');
} else {
  show('menu');
}
if (new URLSearchParams(location.search).has('sfxlab')) showSfxLab(sound);
requestAnimationFrame(frame);

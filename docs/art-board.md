# Sky Fest: art board

Brief: `docs/briefs/2026-12-20-sky-fest-new-game.md`. Everything is drawn on canvas; sound is ZzFX plus Web Audio. No generated assets, no library pack.

## Look identity
- Mood: summer festival night over a city: warm, loud, celebratory.
- Palette: background #1A0F2E (deep plum night), panel #2A1B47, ink #FFF4E0 (warm cream), primary #FFB627 (spark gold), accent #FF4D8D (festival magenta).
- Type: Bungee (titles, score, chain counter) / Outfit (body), Google Fonts.
- UI shape: dark glass panels with a 2 px gold edge; pill buttons in gold that glow when pressed; ranking rows and result chips like Floe Rush.
- Scene: city skyline silhouette at the bottom, a few twinkling stars; shells are glowing dots with a tail; bursts drawn with additive blending, no outlines. Differs from the last 3 games: Link Daily is light paper, Floe Rush pale ice blue, Slice Stack dark maroon.

## First seconds
- Sound events: main action = launch whistle + pop on the tapped shell; chain = each burst pops a semitone higher than the last; error = soft fizzle when the chain dies on a dud or ends short of par; reward = crackle + 3-note chime on a perfect chain (source: ZzFX, classic Web Audio as fallback).
- Focus in the first 2 s: the big chain counter "×7" growing at the centre of the sky while the chain runs; in the ghost demo, the best shell pulses with a hand hint.
- Music loop: Web Audio synth, Christmas: our own arrangement of the "Jingle Bells" chorus (1857, public domain) on a celesta, sleigh bells, bass and drums, no pads or synth chords, D major, 140 BPM, generated in code, no file; no gap at the loop point (changed from festival lo-fi 104 BPM on Ignacio's request, 2026-12-20).

## Decisions (build 1)
- Theme variables: `--bg #1A0F2E`, `--panel #2A1B47`, `--ink #FFF4E0`, `--gold #FFB627`, `--pink #FF4D8D` in `src/client/index.html`; the canvas palette is `LOOK` in `src/client/render.ts`. No template theme variable is left at its default.
- Field: 600×960 logical units, fitted to the width on a 375×812 phone with the HUD above and the skyline below.
- Shells: gold dots (normal), magenta and bigger (peony), gold with a small + (crossette), dull plum with a dashed ring (dud, no glow). Rings and arms are additive; duds leave plum-grey smoke.
- HUD: timer (left), score (centre), sky number and par (right). The par is shown from the start of each sky.
- Sound timing: the pop and every burst visual land 0.12 s after the tap (the whistle and a rising trail fill that gap).
- Chords: D, Bm, G, A, one per bar, 16th-note swing for the lo-fi shuffle, same chill / groove / action form as the template music.

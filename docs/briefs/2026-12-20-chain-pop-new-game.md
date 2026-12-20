# Brief: Chain Pop, new game

- Game: chain-pop | Date: 2026-12-20 | Engine: web (TypeScript + canvas, DEC-059), Cloudflare Worker + D1 (DEC-052)
- Goal: mechanic: a one-tap chain-reaction puzzle with fireworks, played in 60 s rounds of back-to-back skies.
- Reference: idea card "Chain Pop" in `reports/2026-12-20-ideas.md` (round 2, 29/35). No game to copy: generic chain-reaction mechanic, own name, art and rules.
- Current state: new game, no code yet. It starts from the Floe Rush template (newest: Daily, rankings, share card, Share to story, ghost demo, ZzFX, legibility pass).

## Rules (decided by Ignacio, 2026-12-20)
- Theme: fireworks over a night sky.
- Scoring: back-to-back skies. One tap per sky. The next sky comes as soon as the chain ends. Points = shells lit; x2 when the chain equals the sky's perfect chain (its par). The 60 s clock keeps running during the chain animation.
- Shells drift slowly. A tap bursts the touched shell; its ring grows for about 0.6 s, and every shell inside the ring bursts as well.
- Shell types: normal; big peony (1.6× radius); crossette (bursts in a + of 4 short lines); dud (smoke that blocks the chain, never ignites). Types are introduced gradually: sky 1 normals only, peony from sky 3, crossette from sky 5, dud from sky 7.

## Scope
- In: deterministic simulation in `src/rules/` shared by client and Worker; seeded sky generator + solver (tries every shell at sampled times) that computes the par; Daily (UTC seed, 3 tries) + Practice; server replay validation of `[ms, x, y]` taps; rankings friends / group / world; share card ("🎆 Chain Pop #N · 84 pts · 3 perfect") + Share to story; ghost demo (taps do nothing, Skip demo / Play!, big GO!); ZzFX SFX; music loop; Sound on/off.
- Out: Stars, ads, skins, progression, bot alerts, promo video. GitHub repo, Pages, Worker deploy and BotFather short name: only after Ignacio's OK on the local build.

## Done when
- [ ] Sky 1 plays in the browser at 375×812: one tap starts a visible chain; the next sky appears; the round ends at 60 s with a result screen.
- [ ] The solver gives a par for every sky; a test checks that the par is reachable by replaying the solver's tap, for 200 seeds.
- [ ] The Worker rejects a tampered replay (wrong score) and accepts a real one (test).
- [ ] The ghost demo cannot be skipped by tapping the sky (template rule).
- [ ] Build + checks pass
- [ ] Browser capture saved in docs/art/
- [ ] No shared template theme variable left at its default (unless kept on purpose)
- [ ] Phone check by Ignacio (with sound on: the 3 First seconds events are heard, the focus element is found without text)
- [ ] Decisions logged in docs/art-board.md

## Budget
- Money: 0 (free tools only)
- Generation route: none (everything drawn on canvas; SFX with ZzFX, music with Web Audio)
- Time: about 1 working day of agent time; Ignacio's phone playtest the same day

## Look identity
- Mood: summer festival night over a city: warm, loud, celebratory.
- Palette: background #1A0F2E (deep plum night), panel #2A1B47, ink #FFF4E0 (warm cream), primary #FFB627 (spark gold), accent #FF4D8D (festival magenta).
- Type: Bungee (titles, score, chain counter) / Outfit (body), Google Fonts.
- UI shape: dark glass panels with a 2 px gold edge; pill buttons in gold that glow when pressed; ranking rows and result chips like Floe Rush.
- Scene: city skyline silhouette at the bottom, a few twinkling stars; shells are glowing dots with a tail; bursts drawn with additive blending, no outlines. Differs from the last 3 games: Link Daily is light paper, Floe Rush pale ice blue, Slice Stack dark maroon. No library pack.

## First seconds
- Sound events: main action = launch whistle + pop on the tapped shell; chain = each burst pops a semitone higher than the last; error = soft fizzle when the chain dies on a dud or ends short of par; reward = crackle + 3-note chime on a perfect chain (source: ZzFX, classic Web Audio as fallback).
- Focus in the first 2 s: the big chain counter "×7" growing at the centre of the sky while the chain runs; in the ghost demo, the best shell pulses with a hand hint.
- Music loop: Web Audio synth (festival lo-fi, D major, about 104 BPM), generated in code, no file; no gap at the loop point.

## Assets
- Reused: Floe Rush template code (ours); Google Fonts Bungee and Outfit (OFL).
- To generate: share-card.jpg (640×360) and story image, made from a frame of the game itself.

## Model
- Model: sonnet | Effort: medium: build mechanics, solver and tests on a known template. The rest of this session (Opus) only reviews the first playable build.

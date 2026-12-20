# Chain Pop: new game
Objective: one-tap fireworks chain-reaction game, 60 s rounds, on the Floe Rush template. Branch `feat/chain-pop` (local git, no remote).
Delivery: local only until Ignacio's phone OK. Test runner: `npm test` (node --test + tsx), `npm run typecheck`, `npm run build`.

## Specs
- S1. Brief `docs/briefs/2026-12-20-chain-pop-new-game.md` is the spec (Rules, Scope, Done when, Look identity, First seconds). Theme "Fuegos artificiales"; scoring "Cielos seguidos": "Cada cielo, un toque. Pasás al siguiente apenas termina la cadena. Puntos = cohetes encendidos, x2 si lograste la cadena perfecta."
- S2. Deterministic rules in `src/rules/` (no client/DOM imports, same results on phone and Worker): seeded sky generator, chain simulation, solver par, replay validation of `[ms, x, y]` taps.
- S3. Client: canvas game at 375×812, 60 s round, back-to-back skies, result screen, Daily (3 tries, UTC seed) + Practice, rankings, share card, Share to story, ghost demo with template rules, ZzFX SFX, music loop, Sound toggle.
- S4. Worker: same endpoints as Floe Rush, renamed to chain-pop; validates replays with the shared rules; new rulesVersion.
- S5. Look identity and First seconds from the brief; no Floe Rush colour, font or text left.

## Tasks
- T1 (S2) rules + solver + tests — delegated (Sonnet, approved brief Model line) — done, uncommitted (parent owns git); tests written before the rules, 28 rules tests green
- T2 (S3, S5) client + look + audio — delegated, same writer — done, uncommitted; checked at 375x812 in the preview pane (menu, demo, chain, PERFECT x2, result)
- T3 (S4) Worker + server tests — delegated, same writer — done, uncommitted; 46+ server/challenge tests green
- T4 review: build, tests, browser capture — inline (parent) — done: typecheck clean, 91/91 tests, build OK, Practice sky 1 → ×4 chain → sky 2 seen at 375×812 (docs/art/2026-12-20-first-chain.jpg)

## Log
- L1 (2026-12-20, Ignacio): "Aprobado, construí" — approving the brief.
- L2: template copied from floe-rush 300142c (no node_modules/dist/.git/odd/docs), commit b18e3bd on main; branch feat/chain-pop. Dev launch config `chain-pop-dev` port 8038.
- L3 (T1-T3 writer, 2026-12-20): built T1-T3. Rules: field 600x960, tick 40 ms, burst 600 ms, gap 400 ms, touchR 90, shell counts 10,11,12,14,15,17,18,20,21,22 (sky 10+ = 22), normal ring 170 -> 110, peony x1.6, crossette arms 1.25 x ring (half-width 20), par = max lit over every shell at 15 sample times (every 200 ms, first 3 s). Par share over 200 seeds and skies 1-11: 54-66% of the burnable shells (mean about 59%), sky 1 = 66%, min par 3. Solver 1.4-6 ms per sky in V8, a full bot replay 25-70 ms.
- L4 verification (all foreground, repo root): npm run typecheck: clean. npm test: 91 pass, 0 fail. npm run build: dist/game.js 52 KB. npm run build:worker: dist-worker/worker.js 33 KB. grep -rniE "floe|penguin|lilita|nunito|#FF7A2F|#CFEFFF|#2F6FED|8037" src tools README.md package.json wrangler.toml .github: 0 hits.
- L5 notes: Result fields renamed floes/animals/crashes -> perfects/lit/skies (D1 columns too, migration 0001 rewritten; no DB deployed yet). rulesVersion cp-rules-1. Share text "🎆 Chain Pop #N · S pts · P perfect" with N = days since 2026-12-21 (src/rules/daily.ts, FIRST_DAILY, an assumption). share-card.jpg and share-story.jpg regenerated with tools/share-images.py (Pillow 13). Worker CPU: replay needs the Workers Paid plan (free plan caps at 10 ms CPU).
- L6 (parent review): checks re-run and confirmed. Open: Worker replay CPU 25-70 ms vs Free plan 10 ms; phone test needs a publish (repo + Pages + Worker + BotFather) with Ignacio OK.
- L7 (2026-12-20, Ignacio): "me gusta, creo que haría que sea un cielo continuo se ve medio raro el salto creo" + "A y ponele una musica navideña". Option A = visual only, rules unchanged: unlit shells of the ended sky dim and sink (0.9 s), the new sky launches from the skyline (0.45 s rise, up to 0.35 s stagger). Music: own arrangement of the Jingle Bells chorus (public domain) + sleigh bells, 116 BPM. typecheck clean, 91/91 tests, build OK, no console errors; transition not captured (screenshots stall frames). Server CPU question still open.
- L8 (2026-12-20, Ignacio): "no subamos a cloud" — no Worker/D1 deploy for Chain Pop; the server CPU question is closed by not deploying. Phone test via the local dev server on the home Wi-Fi.
- L9 (2026-12-20, Ignacio): "hace que cuando se caigan sean grises y apunten para abajo... siempre que s emuevan en la linea hacia donde apuntan, si se van de pantalla se pierden, no pasa nada". Cause found: shells bounced off the walls but were drawn pointing their first direction. Now: straight lines, no bounce; a shell whose centre leaves the field is lost (no tap, no chain); if every burnable shell is lost the next sky comes with 0 points; falling leftovers are grey, nose down, falling straight. rulesVersion cp-rules-2, golden runs regenerated. RED seen for the 3 new motion tests; then 94/94, typecheck clean, builds OK, no console errors.

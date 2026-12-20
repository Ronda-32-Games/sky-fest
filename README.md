# Floe Rush

Juego de Ronda 32: un puzzle de témpanos con pingüinos, para una mano. TypeScript web, canvas, sin motor (DEC-059), armado sobre el código de Loopix (que quedó sin publicar). Mini App de Telegram que sale de @ronda32games_bot.

- Juego: `https://ronda-32-games.github.io/floe-rush/` (cuando se publique)
- Brief aprobado: `docs/briefs/2026-12-17-floe-rush-new-game.md`. Tendencia de origen: los puzzles de "atasco" de 2026 (sacar piezas trabadas); tema, dibujos y niveles originales.
- Parámetros en `src/rules/config.json`.

## Cómo se juega

Un témpano cuadriculado lleno de animales, cada uno mirando hacia un lado (la flecha naranja): pingüino (1 casilla), foca (2 en fila), morsa (2 de costado), oso polar (2x2) y ballena (3 en fila).

- Tocás uno: si ninguna de sus casillas tiene a alguien entre ella y el borde en esa dirección, se tira al mar (10 puntos por casilla: pingüino 10, foca y morsa 20, ballena 30, oso 40).
- Si hay alguien en el camino, choca, vuelve a su lugar y **la ronda termina 3 segundos antes**.
- Témpano vacío: +50 y entra el siguiente, más grande (de 5x5 a 8x8; la foca aparece en el segundo, morsa y oso en el tercero, la ballena en el cuarto).
- La ronda dura 60 segundos menos los choques.
- Los témpanos se arman en orden inverso de salida, así que siempre se pueden vaciar.
- La semilla define todos los témpanos: el Daily es igual para todos.
- Ranking: puntaje; desempatan los témpanos vaciados; después, quién llegó primero.

Quedan afuera: monedas, revivir, anuncios, Stars (v1.1), mapa de niveles y potenciadores.

## Cómo está armado

```
src/rules/    reglas compartidas: las corre el teléfono y las rehace el servidor
src/client/   juego en el navegador (canvas, HUD, Telegram, modo de prueba)
src/server/   servidor en Cloudflare Workers: semilla del Daily y validador
test/         pruebas (node:test)
tools/        build, bot de pruebas y partidas de referencia
```

**La regla de oro:** una partida es `(semilla, toques)`, y cada toque se guarda como `tick × 64 + fila × 8 + columna`. El juego corre a pasos fijos de 1/60 s;  El servidor rehace la partida con el mismo `src/rules` y solo acepta el puntaje si da igual. `src/rules` solo usa sumas, restas, multiplicaciones y divisiones, que dan igual en Android, iPhone y el servidor; una prueba revisa que no use `Math.sin` y compañía.

## Comandos

```
npm install
npm test            # reglas, validador, trampas y servidor
npm run typecheck
npm run dev         # http://localhost:8037
npm run build       # dist/ para GitHub Pages
npm run golden      # regenerar partidas de referencia (solo si cambian las reglas)
```

## Modo de prueba (mismo criterio que Sum 32, DEC-038)

| En la dirección | Desde Telegram | Qué hace |
| --- | --- | --- |
| `?test` | `startapp=test` | panel ms (fps, tick, toques, velocidad, ancho, huella) |
| `?seed=32` | `startapp=test_seed32` | torre fija, sin récord |
| `?tutorial` | `startapp=tutorial` | muestra el tutorial aunque ya se haya visto |
| `?selftest` | `startapp=selftest` | rehace 6 partidas de referencia en el motor del teléfono y dice PASS o FAIL |
| `?sfxlab` | — | pantalla para comparar cada efecto: clásico (Web Audio) contra ZzFX |
| `?sfx=classic` | — | juega con los efectos clásicos en vez de ZzFX |

## Servidor (Daily y tracking)

Cloudflare Worker `floe-rush-api` + D1 `floerush` (`src/server`, `migrations/`). Mismas rutas que Orbit Hop:

| Ruta | Qué hace |
| --- | --- |
| `GET /api/health` | ¿está vivo? |
| `POST /api/session` | al abrir: guarda al jugador, cuenta el día activo y devuelve los intentos del Daily |
| `POST /api/start` | gasta un intento del Daily (3 por día, DEC-052) y da semilla + token |
| `POST /api/finish` | rehace la partida, la cierra (token de un solo uso, vence a los 70 min) y guarda el mejor del día |
| `POST /api/practice` | cada Practice terminada: el servidor la rehace y la guarda (marca `clean`) |
| `POST /api/event` | lo que avisa el juego cada 60 s: segundos visibles, Practice empezadas, pausas |
| `POST /api/boards` | rankings del Daily de hoy: Friends y World (50 primeros) |
| `POST /api/share` | arma la tarjeta del desafío con `savePreparedInlineMessage` |
| `POST /api/alerts` | prende o apaga el aviso "te pasaron" y anota el permiso del bot |
| `POST /api/me/delete` | borra todo lo de quien pide |
| `GET /api/stats/<informe>.csv\|.json` | informes sin nombres, con `Authorization: Bearer STATS_TOKEN` |

Informes: `overview`, `retention`, `funnel`, `scores` (partidas por tramo de 1000 puntos), `design` (puntaje, témpanos, animales, choques, duración), `sources`, `runs`, `players`. Tablero: `stats.html`. Privacidad: `privacy.html`.

## Desafío del Daily

Igual que Orbit Hop: **Challenge friends** manda una tarjeta con foto y ▶ Play a `startapp=c_<código>`; quien la abre queda amigo; los del mismo grupo también cuentan. Cuando alguien mejora su Daily, el bot avisa a cada amigo que quedó atrás (máximo 40). Imágenes: `src/client/pages/share-card.jpg` (640×360) y `share-story.jpg` (1080×1920).

## Para publicarlo (falta, nada de esto está hecho)

1. Crear el repo `Ronda-32-Games/floe-rush` en GitHub y subir esta rama; activar Pages con GitHub Actions.
2. En BotFather, crear el Mini App de @ronda32games_bot con short name **`floerush`** y la dirección de Pages. Si se elige otro nombre, cambiar `GAME_LINK` en `src/client/challenge.ts` y `src/server/bot.ts`.
3. Crear la base D1 `floerush`, aplicar `migrations/`, publicar el Worker y cargar los secretos `BOT_TOKEN`, `TOKEN_SECRET`, `DAILY_SECRET` y `STATS_TOKEN` (como se hizo con Orbit Hop desde la PC, o con el secreto `CLOUDFLARE_API_TOKEN` en el repo para que lo haga el workflow).

## Sonido

Efectos y música sintetizados en el navegador (`src/client/audio.ts`), sin archivos. Los efectos se generan con [ZzFX](https://github.com/KilledByAPixel/ZzFX) (MIT), que se carga recién con el primer toque y suena por nuestra cadena de audio (silencio y limitador); si no carga, quedan los efectos clásicos de Web Audio. La música es siempre nuestra. Qué suena con cada evento está en `src/client/cues.ts`: "swish" + chapuzón al tirarse (la nota sube con cada salto seguido sin chocar), "bonk" al chocar y marimba + chapuzón al vaciar un témpano. La música (fría: La menor con campanas de vidrio, 100 BPM) queda en la parte intensa en los últimos 15 segundos. El botón "Sound" del menú la apaga.

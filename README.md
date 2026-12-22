# Sky Fest

Juego de Ronda 32: una reacción en cadena con fuegos artificiales, para una mano. TypeScript web, canvas, sin motor (DEC-059), armado sobre la plantilla anterior del estudio (Daily, rankings, tarjeta de desafío, demo fantasma, ZzFX). Mini App de Telegram que sale de @ronda32games_bot.

- Juego: `https://ronda-32-games.github.io/sky-fest/` (cuando se publique)
- Brief aprobado: `docs/briefs/2026-12-20-sky-fest-new-game.md`. Mecánica genérica de reacción en cadena; nombre, arte y reglas propios.
- Parámetros en `src/rules/config.json`. Look e identidad en `docs/art-board.md`.

## Cómo se juega

Una ronda dura 60 segundos de cielos seguidos. Cada cielo tiene cohetes que derivan despacio.

- **Un toque por cielo**: revienta el cohete más cercano (radio de toque generoso). Un toque en el cielo vacío no hace nada (no penaliza, solo pierde tiempo).
- El anillo de la explosión crece unos 0,6 s y todo cohete que toque revienta también: la **cadena**. Los cohetes siguen derivando mientras dura.
- Tipos: normal; **peonía** (anillo 1,6×); **crossette** (revienta en una + de 4 brazos cortos); **dud** (se vuelve humo, no propaga y vale 0). Cielo 1 solo normales; peonía desde el 3, crossette desde el 5, dud desde el 7.
- Cuando no queda ninguna explosión activa, pasan 0,4 s y entra el cielo siguiente. El reloj de 60 s no se detiene durante la cadena; una cadena empezada antes de los 60 s termina y cuenta.
- Puntos del cielo = cohetes encendidos (los duds valen 0), **×2 si llegaste al par**. El par lo calcula un solver: prueba cada cohete en tiempos muestreados (cada 200 ms en los primeros 3 s del cielo) y se queda con la mejor cadena.
- Ranking: puntaje; desempatan los cielos perfectos; después, quién llegó primero.
- La semilla define todos los cielos (cielo k = mezcla de la semilla de la ronda y k): el Daily es igual para todos.

Quedan afuera: Stars, anuncios, skins, progresión, avisos de bot nuevos, video promo.

## Cómo está armado

```
src/rules/    reglas compartidas: las corre el teléfono y las rehace el servidor
src/client/   juego en el navegador (canvas, HUD, Telegram, modo de prueba)
src/server/   servidor en Cloudflare Workers: semilla del Daily y validador
test/         pruebas (node:test)
tools/        build, bot de pruebas y partidas de referencia
```

**La regla de oro:** una partida es `(semilla, toques)` y cada toque es `[ms de la ronda, x, y]` en unidades del campo (600×960, independiente de la pantalla). El juego corre a pasos fijos de 40 ms enteros; las posiciones de los cohetes y los radios de los anillos son fórmulas cerradas del tiempo, así que se dibujan suaves entre pasos. El servidor rehace la partida con el mismo `src/rules` y solo acepta el puntaje si da igual. `src/rules` solo usa `+ - * /` y `Math.sqrt/abs/min/max/floor/round` (iguales en Android, iPhone y el servidor); una prueba revisa que no use `Math.sin` y compañía.

## Comandos

```
npm install
npm test            # reglas, validador, trampas y servidor
npm run typecheck
npm run dev         # http://localhost:8038
npm run build       # dist/ para GitHub Pages
npm run golden      # regenerar partidas de referencia (solo si cambian las reglas)
```

## Modo de prueba (mismo criterio que Sum 32, DEC-038)

| En la dirección | Desde Telegram | Qué hace |
| --- | --- | --- |
| `?test` | `startapp=test` | panel ms (fps, ms de ronda, cielo, toques, cohetes, huella) |
| `?seed=32` | `startapp=test_seed32` | cielos fijos, sin récord |
| `?tutorial` | `startapp=tutorial` | muestra el tutorial aunque ya se haya visto |
| `?selftest` | `startapp=selftest` | rehace 6 partidas de referencia en el motor del teléfono y dice PASS o FAIL |
| `?sfxlab` | — | pantalla para comparar cada efecto: clásico (Web Audio) contra ZzFX |
| `?sfx=classic` | — | juega con los efectos clásicos en vez de ZzFX |

## Servidor (Daily y tracking)

Cloudflare Worker `sky-fest-api` + D1 `sky-fest` (`src/server`, `migrations/`). Mismas rutas que Orbit Hop:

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

Versión web: fuera de Telegram, el menú muestra **Play the Daily in Telegram** (el botón Daily también lo abre) y el resultado, **Beat your friends in Telegram** y **Share score**. Share score abre el menú de compartir del celular o copia el texto, con un link que llega como `web-share`. Para saber de qué canal viene cada jugador, compartir la página con `?from=<canal>` (por ejemplo `?from=itch`): llega a `sources` como `web-itch`. Solo se cuentan los que pasan a Telegram; las partidas en el navegador no se registran.

Informes: `overview`, `retention`, `funnel`, `scores` (partidas por tramo de 50 puntos), `design` (puntaje, cielos perfectos, cohetes encendidos, cielos jugados, duración), `sources`, `runs`, `players`. Tablero: `stats.html`. Privacidad: `privacy.html`.

## Desafío del Daily

Igual que Orbit Hop: **Challenge friends** manda una tarjeta con foto y ▶ Play a `startapp=c_<código>`; quien la abre queda amigo; los del mismo grupo también cuentan. Cuando alguien mejora su Daily, el bot avisa a cada amigo que quedó atrás (máximo 40). Imágenes: `src/client/pages/share-card.jpg` (640×360) y `share-story.jpg` (1080×1920).

## Para publicarlo (falta, nada de esto está hecho)

1. Crear el repo `Ronda-32-Games/sky-fest` en GitHub y subir esta rama; activar Pages con GitHub Actions.
2. En BotFather, crear el Mini App de @ronda32games_bot con short name **`skyfest`** y la dirección de Pages. Si se elige otro nombre, cambiar `GAME_LINK` en `src/client/challenge.ts` y `src/server/bot.ts`.
3. Crear la base D1 `sky-fest`, aplicar `migrations/`, publicar el Worker y cargar los secretos `BOT_TOKEN`, `TOKEN_SECRET`, `DAILY_SECRET` y `STATS_TOKEN` (como se hizo con Orbit Hop desde la PC, o con el secreto `CLOUDFLARE_API_TOKEN` en el repo para que lo haga el workflow).

## Sonido

Efectos y música sintetizados en el navegador (`src/client/audio.ts`), sin archivos. Los efectos se generan con [ZzFX](https://github.com/KilledByAPixel/ZzFX) (MIT), que se carga recién con el primer toque y suena por nuestra cadena de audio (silencio y limitador); si no carga, quedan los efectos clásicos de Web Audio. La música es siempre nuestra. Qué suena con cada evento está en `src/client/cues.ts`: silbido de lanzamiento + estallido al tocar; cada explosión de la cadena suena un semitono más agudo; chisporroteo + campanitas (3 notas) en la cadena perfecta; un "fizzle" suave si la cadena muere en un dud o queda corta del par. La música (festival lo-fi, Re mayor, 104 BPM, bucle sin corte) pasa a la parte intensa en los últimos 15 segundos. El botón "Sound" del menú la apaga.

## Costo del servidor

El servidor calcula el par de cada cielo jugado al rehacer la partida: unos 1,5 a 6 ms por cielo en V8, 25 a 70 ms por ronda completa. Pide el plan pago de Workers (el gratis corta en 10 ms de CPU); si hiciera falta bajar el costo, subir `parStepMs` en `src/rules/config.json` (y subir `rulesVersion`).

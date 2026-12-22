/**
 * Desafío del Daily, parte pura (sin DOM ni Telegram): textos, links y filas de la tabla.
 * Los textos son los del diseño (docs/superpowers/specs/2026-12-17-daily-challenge-design.md).
 */
/** short name del Mini App en BotFather: crearlo como `skyfest` (ver README) */
export const GAME_LINK = 'https://t.me/ronda32games_bot/skyfest';
export const PAGES = 'https://ronda-32-games.github.io/sky-fest/';
export const STORY_IMAGE = `${PAGES}share-story.jpg`;

import { dailyNumber } from '../rules/daily.ts';

export interface BoardRow { name: string; score: number; perfects: number; me: boolean }
/** group: ranking del grupo desde el que se abrió el juego; null fuera de un grupo. */
export interface Boards { friends: BoardRow[]; world: BoardRow[]; group?: BoardRow[] | null; friendRank: number | null }

/** Código del que desafía en start_param (c_<10 caracteres a-z0-9>), o null. */
export function parseChallenge(startParam: string): string | null {
  return /^c_([a-z0-9]{10})$/.exec(startParam)?.[1] ?? null;
}

export function gameLink(code?: string): string {
  return code ? `${GAME_LINK}?startapp=c_${code}` : GAME_LINK;
}

/**
 * Link from the browser version to Telegram. `?from=<channel>` in the page address travels as
 * startapp=web-<channel>, so the `sources` report shows which channel each player came from.
 */
export function webLink(search: string): string {
  const from = (new URLSearchParams(search).get('from') ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
  return `${GAME_LINK}?startapp=web${from ? `-${from}` : ''}`;
}

/** What a browser player pastes in any chat: score, round and a link to the game. */
export function webShareText(r: { score: number; perfects: number; bestChain: number }): string {
  const n = (v: number, one: string) => `${v} ${one}${v === 1 ? '' : 's'}`;
  const perfects = r.perfects > 0 ? `${n(r.perfects, 'perfect')} · ` : '';
  return `🎆 Sky Fest · ${n(r.score, 'point')}\n✨ ${perfects}best chain ×${r.bestChain}\nCan you beat it?\n${PAGES}?from=share`;
}

export interface ShareWays { share?: (text: string) => Promise<void>; copy: (text: string) => Promise<void> }

/** Share sheet first; copies the text when there is none or it fails. Closing the sheet is not an error. */
export async function shareScore(text: string, ways: ShareWays): Promise<'shared' | 'cancelled' | 'copied' | 'failed'> {
  if (ways.share) {
    try { await ways.share(text); return 'shared'; }
    catch (e) { if ((e as Error)?.name === 'AbortError') return 'cancelled'; }
  }
  try { await ways.copy(text); return 'copied'; } catch { return 'failed'; }
}

/** "🎆 Sky Fest #N · 84 pts · 3 perfect", the line every share starts with. */
export function resultLine(score: number, perfects: number, day: string): string {
  return `🎆 Sky Fest #${dailyNumber(day)} · ${score} pts · ${perfects} perfect`;
}

export function cardText(name: string, score: number, perfects: number, day: string): string {
  return `${resultLine(score, perfects, day)}\n${name} challenges you. Can you beat it?`;
}

export function bannerText(name: string, score: number | null): string {
  return score ? `${name} challenged you: ${score} scores` : `${name} challenged you!`;
}

/** Texto de la historia: lleva el link escrito porque widget_link es solo para Premium. */
export function storyText(score: number, perfects: number, day: string): string {
  return `${resultLine(score, perfects, day)}. Can you beat it? ${GAME_LINK.replace('https://', '')}`;
}

/** Rechaza con 'timeout' si p no termina en ms (para no dejar al jugador esperando). */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((ok, fail) => {
    const t = setTimeout(() => fail(new Error('timeout')), ms);
    p.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); fail(e); });
  });
}

export function fallbackShareUrl(link: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
}

const LINE = 18, NAME = 9;
/** '1. You ........ 21': posición, nombre (el propio como You), puntos de relleno y pisos. */
export function boardLines(rows: BoardRow[]): string[] {
  return rows.map((r, i) => {
    const left = `${i + 1}. ${(r.me ? 'You' : r.name).slice(0, NAME)} `;
    const right = ` ${r.score}`;
    return left + '.'.repeat(Math.max(2, LINE - left.length - right.length)) + right;
  });
}

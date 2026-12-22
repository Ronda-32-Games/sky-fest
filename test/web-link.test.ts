import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webLink } from '../src/client/challenge.ts';

const GAME = 'https://t.me/ronda32games_bot/skyfest';

test('web link carries the channel the player came from', () => {
  assert.equal(webLink('?from=itch'), `${GAME}?startapp=web-itch`);
  assert.equal(webLink('?x=1&from=Reddit'), `${GAME}?startapp=web-reddit`);
});

test('web link without a usable channel is tagged as plain web', () => {
  assert.equal(webLink(''), `${GAME}?startapp=web`);
  assert.equal(webLink('?from='), `${GAME}?startapp=web`);
  assert.equal(webLink('?from=%26%3C%20'), `${GAME}?startapp=web`);
});

// the server keeps 32 characters of start_param, and "_" would split it into test-mode keys
test('channel is cleaned: letters and digits only, short enough for the server', () => {
  assert.equal(webLink('?from=test_seed32'), `${GAME}?startapp=web-testseed32`);
  assert.equal(new URL(webLink(`?from=${'a'.repeat(80)}`)).searchParams.get('startapp')!.length, 24);
});

test('the result screen has the Telegram button, hidden until a browser game ends', () => {
  const html = readFileSync(new URL('../src/client/index.html', import.meta.url), 'utf8');
  const tag = html.match(/<a[^>]*id="r-telegram"[^>]*>[^<]*<\/a>/)?.[0];
  assert.ok(tag, 'r-telegram exists');
  assert.match(tag, /\bhidden\b/);
  assert.match(tag, /target="_blank"/);
  assert.match(tag, /Beat your friends in Telegram/);
});

test('the menu has its own way into Telegram for the Daily, hidden inside Telegram', () => {
  const html = readFileSync(new URL('../src/client/index.html', import.meta.url), 'utf8');
  const tag = html.match(/<a[^>]*id="m-telegram"[^>]*>[^<]*<\/a>/)?.[0];
  assert.ok(tag, 'm-telegram exists');
  assert.match(tag, /\bhidden\b/);
  assert.match(tag, /target="_blank"/);
  assert.match(tag, /Play the Daily in Telegram/);
});

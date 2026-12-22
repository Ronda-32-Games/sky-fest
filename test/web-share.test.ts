import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shareScore, webShareText } from '../src/client/challenge.ts';

const LINK = 'https://ronda-32-games.github.io/sky-fest/?from=share';
const html = readFileSync(new URL('../src/client/index.html', import.meta.url), 'utf8');

test('shared text has the score, the round and a link tagged as share', () => {
  assert.equal(webShareText({ score: 640, perfects: 3, bestChain: 19 }),
    `🎆 Sky Fest · 640 points\n✨ 3 perfects · best chain ×19\nCan you beat it?\n${LINK}`);
});

test('shared text handles one point, one perfect and none', () => {
  assert.match(webShareText({ score: 1, perfects: 1, bestChain: 1 }), /1 point\n✨ 1 perfect · best chain ×1\n/);
  assert.match(webShareText({ score: 12, perfects: 0, bestChain: 4 }), /12 points\n✨ best chain ×4\n/);
});

test('share uses the phone share sheet when there is one', async () => {
  const sent: string[] = [];
  const out = await shareScore('T', { share: async t => { sent.push(t); }, copy: async () => assert.fail('no copy') });
  assert.equal(out, 'shared');
  assert.deepEqual(sent, ['T']);
});

test('closing the share sheet does not copy or report an error', async () => {
  const abort = Object.assign(new Error('x'), { name: 'AbortError' });
  assert.equal(await shareScore('T', { share: async () => { throw abort; }, copy: async () => assert.fail('no copy') }), 'cancelled');
});

test('without a share sheet, or when it fails, the text is copied', async () => {
  const copied: string[] = [];
  const copy = async (t: string) => { copied.push(t); };
  assert.equal(await shareScore('A', { copy }), 'copied');
  assert.equal(await shareScore('B', { share: async () => { throw new Error('blocked'); }, copy }), 'copied');
  assert.deepEqual(copied, ['A', 'B']);
  assert.equal(await shareScore('C', { copy: async () => { throw new Error('denied'); } }), 'failed');
});

test('the result has the share button, hidden by default', () => {
  assert.match(html, /<button[^>]*id="b-share"[^>]*\bhidden\b[^>]*>Share score<\/button>/);
});

test('the page has a link preview for chats', () => {
  assert.match(html, /<meta property="og:title" content="[^"]+">/);
  assert.match(html, /<meta property="og:description" content="[^"]+">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/ronda-32-games\.github\.io\/sky-fest\/share-card\.jpg">/);
  assert.ok(readFileSync(new URL('../src/client/pages/share-card.jpg', import.meta.url)).length > 0);
});

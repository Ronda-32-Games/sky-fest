import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// Math.* functions whose results differ between engines (V8 / JavaScriptCore): the rules may only use
// + - * / and Math.sqrt/abs/min/max/floor.
const BANNED = /Math\.(sin|cos|tan|asin|acos|atan2?|hypot|exp|expm1|log\w*|pow|cbrt|sinh|cosh|tanh|random)\b|\*\*|Date\.now|performance\.now/;

test('src/rules uses no function that changes between engines', () => {
  const dir = new URL('../src/rules/', import.meta.url);
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.ts')) continue;
    const src = readFileSync(new URL(f, dir), 'utf8')
      .split('\n').filter(l => !l.trim().startsWith('*') && !l.trim().startsWith('//') && !l.trim().startsWith('/*')).join('\n');
    const m = src.match(BANNED);
    assert.equal(m, null, `${f} uses ${m?.[0]}`);
  }
});

test('src/rules does not import client or server code', () => {
  const dir = new URL('../src/rules/', import.meta.url);
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.ts')) continue;
    const imports = readFileSync(new URL(f, dir), 'utf8').match(/from '[^']+'/g) ?? [];
    for (const i of imports) assert.match(i, /from '\.\/[a-z]+(\.ts|\.json)'/, `${f}: ${i}`);
  }
});

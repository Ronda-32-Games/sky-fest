/**
 * Determinism self-test on the phone: replays the reference runs (generated in Node/V8)
 * with this browser's engine and compares the checksum.
 * On an iPhone this proves JavaScriptCore against the server.
 */
import { replay, RULES_VERSION } from '../rules/index.ts';
import golden from './golden.json';

export function runSelftest(): { pass: boolean; text: string } {
  const lines: string[] = [];
  let pass = true;
  const t0 = performance.now();
  for (const g of golden) {
    const r = replay({ seed: g.seed, taps: g.taps as [number, number, number][] });
    const ok = r.ok && r.result.score === g.expect.score && r.result.perfects === g.expect.perfects
      && r.result.checksum === g.expect.checksum;
    pass &&= ok;
    const got = r.ok ? `score ${r.result.score} ${r.result.perfects}p ${r.result.checksum.toString(16)}` : r.reason;
    lines.push(`${ok ? 'OK  ' : 'FAIL'} seed ${g.seed}: ${got}${ok ? '' : ` (expected score ${g.expect.score} ${g.expect.perfects}p ${g.expect.checksum.toString(16)})`}`);
  }
  const ms = performance.now() - t0;
  const head = `Chain Pop selftest ${pass ? 'PASS' : 'FAIL'} · ${RULES_VERSION} · ${golden.length} runs in ${ms.toFixed(0)} ms`;
  return { pass, text: [head, ...lines, '', navigator.userAgent].join('\n') };
}

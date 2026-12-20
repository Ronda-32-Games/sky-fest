/**
 * Side-by-side test of the two effect synths (open the game with ?sfxlab).
 * Each row plays one cue with the classic Web Audio sound or the ZzFX one.
 */
import type { Sound, SfxStyle } from './audio.ts';
import { type Cue, SCALE } from './cues.ts';

const ROWS: Array<[string, Cue | 'click']> = [
  ['Dive (first)', { cue: 'dive', note: SCALE[0] }],
  ['Dive (streak top)', { cue: 'dive', note: SCALE[SCALE.length - 1] }],
  ['Bonk', { cue: 'bonk' }],
  ['Clear', { cue: 'clear' }],
  ['End', { cue: 'end' }],
  ['Button click', 'click'],
];

export function showSfxLab(sound: Sound) {
  const box = document.createElement('div');
  box.id = 'sfxlab';
  box.style.cssText = 'position:fixed;inset:0;z-index:99;background:#0b1e33;color:#fff;font:16px system-ui;padding:16px;overflow:auto';
  box.innerHTML = '<h2 style="margin:0 0 12px">SFX lab: Classic vs ZzFX</h2>';
  for (const [label, cue] of ROWS) {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;margin:8px 0';
    const name = document.createElement('span');
    name.textContent = label; name.style.flex = '1';
    row.append(name);
    for (const style of ['classic', 'zzfx'] as SfxStyle[]) {
      const b = document.createElement('button');
      b.textContent = style === 'classic' ? 'Classic' : 'ZzFX';
      b.style.cssText = 'padding:12px 16px;font:inherit;border-radius:10px;border:0;background:' + (style === 'classic' ? '#3a6ea5' : '#e0794a') + ';color:#fff';
      b.onclick = async () => {
        sound.unlock();
        await sound.whenZzfx();
        sound.style = style;
        if (cue === 'click') sound.click(); else sound.play(cue);
      };
      row.append(b);
    }
    box.append(row);
  }
  document.body.append(box);
}

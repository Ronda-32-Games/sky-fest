/**
 * Side-by-side test of the two effect synths (open the game with ?sfxlab).
 * Each row plays one cue with the classic Web Audio sound or the ZzFX one.
 */
import type { Sound, SfxStyle } from './audio.ts';
import { BASE_NOTE, burstNote, type Cue, MAX_STEP } from './cues.ts';

const ROWS: Array<[string, Cue | 'click']> = [
  ['Launch (whistle + pop)', { cue: 'launch', note: BASE_NOTE }],
  ['Pop (first of a chain)', { cue: 'pop', note: burstNote(1) }],
  ['Pop (top of the climb)', { cue: 'pop', note: burstNote(MAX_STEP) }],
  ['Fizzle (short of par / dud)', { cue: 'fizzle' }],
  ['Perfect (crackle + chime)', { cue: 'perfect' }],
  ['End of round', { cue: 'end' }],
  ['Button click', 'click'],
];

export function showSfxLab(sound: Sound) {
  const box = document.createElement('div');
  box.id = 'sfxlab';
  box.style.cssText = 'position:fixed;inset:0;z-index:99;background:#1A0F2E;color:#FFF4E0;font:16px system-ui;padding:16px;overflow:auto';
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
      b.style.cssText = 'padding:12px 16px;font:inherit;border-radius:10px;border:0;background:' + (style === 'classic' ? '#2A1B47' : '#FFB627') + ';color:' + (style === 'classic' ? '#FFF4E0' : '#1A0F2E') + '';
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

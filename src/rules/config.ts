import raw from './config.json';

export type RawConfig = typeof raw;

export interface Rules extends RawConfig {
  /** ticks in the official 60 s round (before any chain overrun) */
  roundTicks: number;
}

export const RULES_VERSION = raw.rulesVersion;

export function makeRules(overrides: Partial<RawConfig> = {}): Rules {
  const c = { ...raw, ...overrides } as RawConfig;
  return { ...c, roundTicks: Math.round(c.roundMs / c.tickMs) };
}

/** Official rules: the only ones valid for the Daily and challenges. */
export const RULES: Rules = makeRules();

/** Tick cap of any run: the round plus the longest allowed chain overrun. */
export function maxTicks(r: Rules): number {
  return Math.round((r.roundMs + r.overrunMs) / r.tickMs);
}

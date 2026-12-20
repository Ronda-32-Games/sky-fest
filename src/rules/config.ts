import raw from './config.json';

export type RawConfig = typeof raw;

/** Parameters already converted to ticks. */
export interface Rules extends RawConfig {
  dt: number;
  /** length of a round in ticks without crashes */
  maxRunTicks: number;
  crashTicks: number;
}

export const RULES_VERSION = raw.rulesVersion;

export function makeRules(overrides: Partial<RawConfig> = {}): Rules {
  const c = { ...raw, ...overrides } as RawConfig;
  return { ...c, dt: 1 / c.tickHz, maxRunTicks: Math.round(c.roundSeconds * c.tickHz), crashTicks: Math.round(c.crashSeconds * c.tickHz) };
}

/** Official rules: the only ones valid for the Daily and challenges. */
export const RULES: Rules = makeRules();

/** Tick cap of an official run. */
export function maxTicks(r: Rules): number {
  return r.maxRunTicks;
}

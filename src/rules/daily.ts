/** Daily number shown in the share text ("Chain Pop #N"): days since the first Daily, 1-based. */
export const FIRST_DAILY = '2026-12-21';

export function dailyNumber(day: string): number {
  const ms = Date.parse(`${day}T00:00:00Z`) - Date.parse(`${FIRST_DAILY}T00:00:00Z`);
  return Math.max(1, Math.floor(ms / 86400000) + 1);
}

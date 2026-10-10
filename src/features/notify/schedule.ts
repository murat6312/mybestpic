export const QUIET_START_HOUR = 22;
export const MORNING_HOUR = 9;

/** Local calendar day, e.g. 2026-10-10. */
export function dayKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** Now during the day; the next 09:00 during quiet hours (22:00–09:00). */
export function deliveryTime(now: Date): Date {
  const hour = now.getHours();
  if (hour >= MORNING_HOUR && hour < QUIET_START_HOUR) return now;
  const morning = new Date(now);
  morning.setHours(MORNING_HOUR, 0, 0, 0);
  if (hour >= QUIET_START_HOUR) morning.setDate(morning.getDate() + 1);
  return morning;
}

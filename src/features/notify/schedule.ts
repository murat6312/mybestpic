/** Evening digest: people review photos when they are back home, not while they are out filming. */
export const EVENING = { hour: 20, minute: 30 };
export const QUIET_START_HOUR = 22;
export const MORNING_HOUR = 9;

/** Local calendar day, e.g. 2026-10-10. */
export function dayKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

function at(base: Date, hour: number, minute: number, addDays = 0): Date {
  const date = new Date(base);
  date.setDate(date.getDate() + addDays);
  date.setHours(hour, minute, 0, 0);
  return date;
}

/**
 * When to deliver a digest for frames found at `now`:
 * - daytime (09:00–20:30): this evening at 20:30
 * - evening window (20:30–22:00): right away
 * - late night (22:00–24:00): tomorrow 09:00
 * - early morning (00:00–09:00, e.g. iOS overnight processing): today 09:00
 */
export function deliveryTime(now: Date): Date {
  const evening = at(now, EVENING.hour, EVENING.minute);
  const hour = now.getHours();
  if (hour < MORNING_HOUR) return at(now, MORNING_HOUR, 0);
  if (now < evening) return evening;
  if (hour < QUIET_START_HOUR) return now;
  return at(now, MORNING_HOUR, 0, 1);
}

/** Which recording days a digest delivered at `when` talks about, from its videos' recording times. */
export function digestPeriod(oldest: number, newest: number, when: Date): 'today' | 'yesterday' | 'earlier' {
  const first = dayKey(new Date(oldest));
  if (first !== dayKey(new Date(newest))) return 'earlier';
  if (first === dayKey(when)) return 'today';
  const yesterday = new Date(when);
  yesterday.setDate(yesterday.getDate() - 1);
  return first === dayKey(yesterday) ? 'yesterday' : 'earlier';
}

/**
 * At most one digest per calendar day. A digest scheduled for later today may be replaced
 * (with an updated count); one that has already gone out today blocks further ones.
 */
export function canSchedule(lastDeliveryMs: number, when: Date, now: Date): boolean {
  if (!lastDeliveryMs) return true;
  const last = new Date(lastDeliveryMs);
  const alreadyDelivered = lastDeliveryMs <= now.getTime();
  return !(alreadyDelivered && dayKey(last) === dayKey(when));
}

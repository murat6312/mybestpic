import { dayKey, deliveryTime } from './schedule';

describe('deliveryTime', () => {
  it('delivers immediately during the day', () => {
    const now = new Date(2026, 9, 10, 14, 30);
    expect(deliveryTime(now)).toBe(now);
  });

  it('waits until 09:00 the same day after midnight', () => {
    const when = deliveryTime(new Date(2026, 9, 10, 3, 15));
    expect([when.getDate(), when.getHours(), when.getMinutes()]).toEqual([10, 9, 0]);
  });

  it('waits until 09:00 the next day late in the evening', () => {
    const when = deliveryTime(new Date(2026, 9, 31, 23, 0));
    expect([when.getMonth(), when.getDate(), when.getHours()]).toEqual([10, 1, 9]);
  });
});

describe('dayKey', () => {
  it('formats the local date', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

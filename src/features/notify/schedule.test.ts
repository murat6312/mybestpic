import { canSchedule, dayKey, deliveryTime, isMorningDelivery } from './schedule';

const hm = (d: Date) => [d.getDate(), d.getHours(), d.getMinutes()];

describe('deliveryTime', () => {
  it('holds daytime finds until 20:30 the same evening', () => {
    expect(hm(deliveryTime(new Date(2026, 9, 10, 14, 30)))).toEqual([10, 20, 30]);
    expect(hm(deliveryTime(new Date(2026, 9, 10, 9, 0)))).toEqual([10, 20, 30]);
  });

  it('delivers right away inside the evening window', () => {
    const now = new Date(2026, 9, 10, 21, 15);
    expect(deliveryTime(now)).toBe(now);
  });

  it('moves late-night finds to 09:00 the next morning', () => {
    expect(hm(deliveryTime(new Date(2026, 9, 31, 23, 0)))).toEqual([1, 9, 0]);
  });

  it('delivers overnight finds at 09:00 the same morning', () => {
    expect(hm(deliveryTime(new Date(2026, 9, 10, 3, 15)))).toEqual([10, 9, 0]);
  });
});

describe('isMorningDelivery', () => {
  it('tells morning digests from evening ones', () => {
    expect(isMorningDelivery(new Date(2026, 9, 10, 9, 0))).toBe(true);
    expect(isMorningDelivery(new Date(2026, 9, 10, 20, 30))).toBe(false);
  });
});

describe('canSchedule', () => {
  const now = new Date(2026, 9, 10, 15, 0);
  const evening = new Date(2026, 9, 10, 20, 30);

  it('allows the first digest', () => {
    expect(canSchedule(0, evening, now)).toBe(true);
  });

  it('allows replacing a digest that has not gone out yet', () => {
    expect(canSchedule(evening.getTime(), evening, now)).toBe(true);
  });

  it('blocks a second digest on a day one was delivered', () => {
    const later = new Date(2026, 9, 10, 21, 0);
    expect(canSchedule(evening.getTime(), later, later)).toBe(false);
  });

  it('allows a new digest the next day', () => {
    const tomorrow = new Date(2026, 9, 11, 20, 30);
    expect(canSchedule(evening.getTime(), tomorrow, new Date(2026, 9, 11, 12, 0))).toBe(true);
  });
});

describe('dayKey', () => {
  it('formats the local date', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

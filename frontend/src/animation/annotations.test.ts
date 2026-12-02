import { describe, it, expect } from 'vitest';
import { formatClock, formatDate, valueAt, timeHistogram, elapsedHours } from './annotations';

describe('Animate helpers', () => {
  it('clock adds simulated time to the start time', () => {
    expect(formatClock(0, 'Minutes', '06:00')).toBe('06:00');
    expect(formatClock(90, 'Minutes', '06:00')).toBe('07:30');
    expect(formatClock(19, 'Hours', '06:00')).toBe('01:00');          // wraps past midnight
    expect(formatClock(390, 'Minutes', '06:00', '12h')).toBe('12:30 PM');
    expect(formatClock(1.5, 'Days', '00:00', '24h', 8)).toBe('12:00'); // 1.5 days of 8 hours
    expect(elapsedHours(3600, 'Seconds')).toBe(1);
  });

  it('date rolls over days', () => {
    expect(formatDate(0, 'Hours', '2026-01-31', '22:00')).toBe('31/01/2026 22:00');
    expect(formatDate(3, 'Hours', '2026-01-31', '22:00')).toBe('01/02/2026 01:00');
  });

  it('value at time t is the last sample before it', () => {
    const s = { t: [0, 2, 5], v: [1, 4, 0] };
    expect(valueAt(s, -1)).toBeNull();
    expect(valueAt(s, 0)).toBe(1);
    expect(valueAt(s, 4.9)).toBe(4);
    expect(valueAt(s, 100)).toBe(0);
  });

  it('histogram is the share of time spent in each cell', () => {
    // value 1 for 2 time units, 4 for 3, 0 for 5 (up to t = 10), cells of width 2 on [0, 6)
    const bins = timeHistogram({ t: [0, 2, 5], v: [1, 4, 0] }, 10, 0, 6, 3);
    expect(bins).toEqual([0.7, 0, 0.3]);
  });
});

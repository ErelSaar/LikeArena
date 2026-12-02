import { describe, expect, it } from 'vitest';
import { parseValues, pText } from './inputAnalyzer';

describe('Input Analyzer helpers', () => {
  it('reads numbers separated by lines, spaces, commas and semicolons', () => {
    expect(parseValues('1.5\n2, 3;4\t5\r\n').values).toEqual([1.5, 2, 3, 4, 5]);
    expect(parseValues('').values).toEqual([]);
  });

  it('reports the first value that is not a number', () => {
    const r = parseValues('1 2 x3 4');
    expect(r.error).toContain('"x3"');
  });

  it('formats p-values like Arena', () => {
    expect(pText(null)).toBe('—');
    expect(pText({ statistic: 1, pValue: 0.001 })).toBe('< 0.005');
    expect(pText({ statistic: 1, pValue: 0.9 })).toBe('> 0.75');
    expect(pText({ statistic: 1, pValue: 0.1234 })).toBe('0.123');
  });
});

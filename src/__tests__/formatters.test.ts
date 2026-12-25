import {
  formatCurrencyTR,
  formatDateTR,
  formatKmTR,
  formatMonthTR,
  isValidIsoDate,
  parseDecimalInput,
  parseIntegerInput,
} from '../utils/formatters';

describe('formatters (Turkish locale & parsing)', () => {
  test('formats Turkish currency deterministically', () => {
    expect(formatCurrencyTR(0)).toBe('0,00 ₺');
    expect(formatCurrencyTR(1250.5)).toBe('1.250,50 ₺');
    expect(formatCurrencyTR(148500)).toBe('148.500,00 ₺');
    expect(formatCurrencyTR(-350.25)).toBe('-350,25 ₺');
  });

  test('formats mileage with dot thousands separator', () => {
    expect(formatKmTR(42500)).toBe('42.500 km');
    expect(formatKmTR(0)).toBe('0 km');
    expect(formatKmTR(null)).toBe('—');
  });

  test('formats ISO dates and months into Turkish labels', () => {
    expect(formatDateTR('2026-12-28')).toBe('28.12.2026');
    expect(formatDateTR(null)).toBe('—');
    expect(formatMonthTR('2026-12')).toBe('Ara 2026');
    expect(formatMonthTR('2026-02')).toBe('Şub 2026');
  });

  test('validates real ISO calendar dates', () => {
    expect(isValidIsoDate('2026-12-28')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('28.12.2026')).toBe(false);
  });

  test('parses Turkish decimal and integer inputs', () => {
    expect(parseDecimalInput('1250,75')).toBe(1250.75);
    expect(parseDecimalInput('1.250,75')).toBe(1250.75);
    expect(parseDecimalInput('3500.5')).toBe(3500.5);
    expect(parseDecimalInput('')).toBeNull();

    expect(parseIntegerInput('45.000')).toBe(45000);
    expect(parseIntegerInput('12000')).toBe(12000);
    expect(parseIntegerInput('abc')).toBeNull();
  });
});

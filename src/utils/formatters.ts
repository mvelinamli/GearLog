import { TURKISH_MONTHS_SHORT } from '../constants/maintenance';

/**
 * Formats a numeric amount in Turkish Lira deterministically (e.g., 1.250,50 ₺).
 */
export function formatCurrencyTR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const fixed = abs.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}${grouped},${decPart} ₺`;
}

/**
 * Formats mileage in Turkish grouping (e.g., 42.500 km).
 */
export function formatKmTR(km: number | null | undefined): string {
  if (km === null || km === undefined || !Number.isFinite(km)) {
    return '—';
  }
  const rounded = Math.round(km);
  const grouped = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${grouped} km`;
}

/**
 * Formats YYYY-MM-DD into DD.MM.YYYY for Turkish UI display.
 */
export function formatDateTR(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

/**
 * Formats YYYY-MM into Turkish short month + year (e.g., Ara 2026).
 */
export function formatMonthTR(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) return monthKey;
  return `${TURKISH_MONTHS_SHORT[monthIndex]} ${match[1]}`;
}

/**
 * Validates that a string is a real YYYY-MM-DD calendar date.
 */
export function isValidIsoDate(value: string): boolean {
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Returns today's local date as YYYY-MM-DD.
 */
export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a decimal number from Turkish or standard input (accepts comma or dot).
 */
export function parseDecimalInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return null;

  // If both dot and comma exist, assume dot is thousands separator and comma is decimal
  let normalized = cleaned;
  if (cleaned.includes('.') && cleaned.includes(',')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Parses a non-negative integer from input, ignoring thousands dots/spaces.
 */
export function parseIntegerInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/[.\s]/g, '');
  if (!cleaned) return null;
  if (!/^-?\d+$/.test(cleaned)) return null;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

import { formatDateTime } from './formatters';

export interface SaleDateLike {
  saleDate?: string | null;
  sale_date?: string | null;
  createdAt?: string | null;
  created_at?: string | null;
}

const YMD_EXACT_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Returns local calendar date formatted as YYYY-MM-DD.
 * Avoids UTC shifts from Date.prototype.toISOString().slice(0, 10).
 */
export function getLocalYMD(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses a local YYYY-MM-DD string into a local Date at midnight (or optional time).
 */
export function parseYMDLocal(
  ymd?: string | null,
  hours = 0,
  minutes = 0,
  seconds = 0,
  ms = 0
): Date | null {
  if (!ymd || typeof ymd !== 'string') return null;
  const match = YMD_EXACT_RE.exec(ymd.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(year, month - 1, day, hours, minutes, seconds, ms);
  if (
    Number.isNaN(d.getTime()) ||
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d;
}

/**
 * Extracts a clean YYYY-MM-DD date string from a raw sale_date / saleDate / ISO value.
 * - Exact YYYY-MM-DD strings are validated and preserved as-is.
 * - Full ISO timestamps are converted to the local calendar YYYY-MM-DD.
 */
export function extractSaleDateYMD(raw?: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (YMD_EXACT_RE.test(trimmed)) {
    return parseYMDLocal(trimmed) ? trimmed : undefined;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return getLocalYMD(parsed);
  }

  const prefixMatch = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (prefixMatch && parseYMDLocal(prefixMatch[1])) {
    return prefixMatch[1];
  }

  return undefined;
}

/**
 * Returns the canonical accounting date (YYYY-MM-DD) a sale belongs to.
 * Priority:
 *   1. sale.saleDate / sale.sale_date (explicit accounting date set by PC or Mobile POS)
 *   2. Local calendar date of sale.createdAt / sale.created_at
 *   3. Today's local YYYY-MM-DD as last resort
 */
export function getSaleAccountingDate(sale?: SaleDateLike | null): string {
  if (!sale) return getLocalYMD();

  const explicit =
    extractSaleDateYMD(sale.saleDate) || extractSaleDateYMD(sale.sale_date);
  if (explicit) return explicit;

  const createdRaw = sale.createdAt || sale.created_at;
  if (createdRaw) {
    const fromCreated = extractSaleDateYMD(createdRaw);
    if (fromCreated) return fromCreated;
  }

  return getLocalYMD();
}

export const getSaleEffectiveDateYMD = getSaleAccountingDate;

/**
 * Returns true if the sale's accounting date differs from the local date it was recorded.
 */
export function isSaleBackdated(sale?: SaleDateLike | null): boolean {
  if (!sale) return false;
  const explicit =
    extractSaleDateYMD(sale.saleDate) || extractSaleDateYMD(sale.sale_date);
  if (!explicit) return false;

  const createdRaw = sale.createdAt || sale.created_at;
  const createdYMD = extractSaleDateYMD(createdRaw);
  if (!createdYMD) return false;

  return explicit !== createdYMD;
}

/**
 * Returns a Date whose calendar day matches the sale's accounting date,
 * preserving the local time-of-day from createdAt when available.
 */
export function getSaleEffectiveDateObj(sale?: SaleDateLike | null): Date | null {
  if (!sale) return null;
  const ymd = getSaleAccountingDate(sale);
  const createdRaw = sale.createdAt || sale.created_at;
  const createdObj = createdRaw ? new Date(createdRaw) : null;
  const hasValidCreated = Boolean(createdObj && !Number.isNaN(createdObj.getTime()));

  if (hasValidCreated && createdObj) {
    return parseYMDLocal(
      ymd,
      createdObj.getHours(),
      createdObj.getMinutes(),
      createdObj.getSeconds(),
      createdObj.getMilliseconds()
    );
  }
  return parseYMDLocal(ymd, 12, 0, 0, 0);
}

/**
 * Checks whether a sale's accounting date falls within [fromYMD, toYMD] (inclusive).
 */
export function isSaleInDateRange(
  sale?: SaleDateLike | null,
  fromYMD?: string,
  toYMD?: string
): boolean {
  if (!sale) return false;
  const saleYMD = getSaleAccountingDate(sale);

  if (fromYMD) {
    const normFrom = extractSaleDateYMD(fromYMD);
    if (normFrom && saleYMD < normFrom) return false;
  }

  if (toYMD) {
    const normTo = extractSaleDateYMD(toYMD);
    if (normTo && saleYMD > normTo) return false;
  }

  return true;
}

/**
 * Formats YYYY-MM-DD into a concise human date like "11 Dec 2026".
 */
export function formatSaleDateHuman(ymd?: string | null): string {
  if (!ymd) return '';
  const d = parseYMDLocal(ymd);
  if (!d) return ymd;
  return d.toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Formats a sale's effective accounting date & time for receipts, dashboards, PDFs, and tables.
 * - Regular sales: identical to formatDateTime(sale.createdAt).
 * - Backdated sales: displays the accounting date (saleDate) with the sale's recorded time.
 */
export function formatSaleDisplayDateTime(sale?: SaleDateLike | null): string {
  if (!sale) return 'N/A';
  const createdRaw = sale.createdAt || sale.created_at || '';
  if (!isSaleBackdated(sale)) {
    return createdRaw ? formatDateTime(createdRaw) : formatSaleDateHuman(getSaleAccountingDate(sale));
  }
  const effective = getSaleEffectiveDateObj(sale);
  if (!effective) return formatSaleDateHuman(getSaleAccountingDate(sale));
  return formatDateTime(effective.toISOString());
}

/**
 * Comparator sorting sales newest accounting date first,
 * breaking ties on the same accounting day by createdAt descending.
 */
export function compareSalesByAccountingDateDesc(
  a?: SaleDateLike | null,
  b?: SaleDateLike | null
): number {
  const ymdA = getSaleAccountingDate(a);
  const ymdB = getSaleAccountingDate(b);
  if (ymdA !== ymdB) {
    return ymdB.localeCompare(ymdA);
  }
  const timeA = new Date(a?.createdAt || a?.created_at || 0).getTime() || 0;
  const timeB = new Date(b?.createdAt || b?.created_at || 0).getTime() || 0;
  return timeB - timeA;
}

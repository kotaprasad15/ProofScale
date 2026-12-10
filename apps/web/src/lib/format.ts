/** Formatting helpers for measured values. Every value shown on screen goes through one of these. */

const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const integerFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

export const dash = '—';

export function isNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function fmtMs(value: unknown): string {
  return isNum(value) ? `${integerFormat.format(value)} ms` : dash;
}

export function fmtRps(value: unknown): string {
  return isNum(value) ? `${numberFormat.format(value)} req/s` : dash;
}

/** Percent from a value that is already a percentage (e.g. 0.17 means 0.17%). */
export function fmtPct(value: unknown, digits = 2): string {
  if (!isNum(value)) return dash;
  if (value === 0) return '0%';
  if (Math.abs(value) < 0.01) return '<0.01%';
  return `${value.toFixed(digits).replace(/\.?0+$/, '')}%`;
}

/** Percent from a ratio (e.g. 0.0017 means 0.17%). */
export function fmtRatioPct(value: unknown, digits = 2): string {
  return isNum(value) ? fmtPct(value * 100, digits) : dash;
}

export function fmtInt(value: unknown): string {
  return isNum(value) ? integerFormat.format(value) : dash;
}

export function fmtSeconds(value: unknown): string {
  if (!isNum(value)) return dash;
  if (value < 120) return `${integerFormat.format(value)} s`;
  const minutes = Math.floor(value / 60);
  const seconds = Math.round(value % 60);
  return seconds ? `${minutes} min ${seconds} s` : `${minutes} min`;
}

export function fmtSigned(value: unknown, unit = ''): string {
  if (!isNum(value)) return dash;
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? '+' : rounded < 0 ? '−' : '±'}${numberFormat.format(Math.abs(rounded))}${unit}`;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

export function fmtDate(value: unknown): string {
  const date = toDate(value);
  return date ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : dash;
}

export function fmtDateTime(value: unknown): string {
  const date = toDate(value);
  return date ? date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : dash;
}

export function fmtTime(value: unknown): string {
  const date = toDate(value);
  return date ? date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : dash;
}

export function fmtRelative(value: unknown, now = Date.now()): string {
  const date = toDate(value);
  if (!date) return dash;
  const seconds = Math.round((date.getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (abs < 60) return rtf.format(seconds, 'second');
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour');
  return rtf.format(Math.round(seconds / 86400), 'day');
}

/** Strip the scheme for display; keep the full URL in titles and links. */
export function hostOf(url: string | null | undefined): string {
  if (!url) return dash;
  return url.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'object' && error && 'message' in error && typeof (error as { message: unknown }).message === 'string') {
    return (error as { message: string }).message;
  }
  return fallback;
}

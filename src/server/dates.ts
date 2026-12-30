import { config } from './config';

const DAY = 86_400_000;

export interface DateRange {
  dateRange?: string;
  dateFrom?: string;
  dateTo?: string;
  timezone?: string;
}

/** Unknown zone names fall back to the default instead of failing the page. */
export function resolveZone(name?: string) {
  for (const zone of [name, config.timezone]) {
    try {
      if (zone) return new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone;
    } catch { /* try the next one */ }
  }
  return 'Asia/Kolkata';
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function offsetAt(utc: number, zone: string) {
  let format = formatters.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', era: 'short', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    formatters.set(zone, format);
  }
  const part = Object.fromEntries(format.formatToParts(utc).map(({ type, value }) => [type, value]));
  const local = new Date(0);
  local.setUTCFullYear(part.era === 'BC' ? 1 - +part.year : +part.year, +part.month - 1, +part.day);
  local.setUTCHours(+part.hour, +part.minute, +part.second);
  return local.getTime() - Math.floor(utc / 1000) * 1000;
}

// "Local" values below are wall-clock times stored as if they were UTC, so plain arithmetic works on them.
export const toLocal = (utc: number, zone: string) => utc + offsetAt(utc, zone);

function toUtc(local: number, zone: string) {
  const before = local - offsetAt(local - DAY, zone);
  if (toLocal(before, zone) === local) return before;
  const after = local - offsetAt(local + DAY, zone);
  return toLocal(after, zone) === local ? after : before; // the hour skipped by a clock change
}

export const startOfDay = (local: number) => Math.floor(local / DAY) * DAY;
/** Monday is the first day of the week. */
export const startOfWeek = (local: number) => startOfDay(local) - ((new Date(local).getUTCDay() + 6) % 7) * DAY;
export const isoDay = (local: number) => new Date(local).toISOString().slice(0, 10);

const ROLLING: Record<string, number> = {
  '7d': 7, '1w': 7, last_7_days: 7, '14d': 14, '30d': 30, '1m': 30, '90d': 90, '1y': 365,
};

function parseLocal(text: string, zone: string, endOfDay: boolean) {
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?$/.exec(text.trim());
  if (!match) return undefined;
  const [, day, time, offset] = match;
  const midnight = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(midnight) || isoDay(midnight) !== day || day < '0002' || day > '9998') return undefined;
  if (!time) return toUtc(endOfDay ? midnight + DAY - 1 : midnight, zone);
  const value = Date.parse(`${day}T${time}${offset ?? 'Z'}`);
  if (Number.isNaN(value)) return undefined;
  return offset ? value : toUtc(value, zone);
}

/** UTC bounds for calendar periods in the teacher's time zone. Unusable input means no bound. */
export function dateBounds({ dateRange, dateFrom, dateTo, timezone }: DateRange): { start?: string; end?: string } {
  const zone = resolveZone(timezone);
  const utc = Date.now();
  const local = toLocal(utc, zone);
  const key = (dateRange ?? '').toLowerCase().trim().replaceAll(' ', '_');
  let start: number | undefined;
  let end: number | undefined;

  if (key === 'today') {
    start = toUtc(startOfDay(local), zone);
    end = toUtc(startOfDay(local) + DAY - 1, zone);
  } else {
    if (key in ROLLING) start = toUtc(local - ROLLING[key] * DAY, zone);
    else if (key === 'this_week') start = toUtc(startOfWeek(local), zone);
    else if (key === 'this_month') start = toUtc(Date.parse(`${isoDay(local).slice(0, 7)}-01T00:00:00Z`), zone);
    else if (key === 'this_year') start = toUtc(Date.parse(`${isoDay(local).slice(0, 4)}-01-01T00:00:00Z`), zone);
    if (start !== undefined) end = utc;
  }
  start = (dateFrom && parseLocal(dateFrom, zone, false)) || start;
  end = (dateTo && parseLocal(dateTo, zone, true)) || end;
  return {
    start: start === undefined ? undefined : new Date(start).toISOString(),
    end: end === undefined ? undefined : new Date(end).toISOString(),
  };
}

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dateBounds } from '../dates';

const at = (time: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(time) });

describe('calendar periods', () => {
  // 01:00 on Tuesday 29 December in India, while UTC is still on Monday.
  beforeEach(() => { at('2026-12-28T19:30:00Z'); });

  it('uses Indian midnight for today', () => {
    expect(dateBounds({ dateRange: 'today' })).toEqual({ start: '2026-12-28T18:30:00.000Z', end: '2026-12-29T18:29:59.999Z' });
  });

  it.each([
    ['this_week', '2026-12-27T18:30:00.000Z'], ['This Month', '2026-11-30T18:30:00.000Z'],
    ['this_year', '2025-12-31T18:30:00.000Z'], ['last 7 days', '2026-12-21T19:30:00.000Z'],
    ['14d', '2026-12-14T19:30:00.000Z'],
  ])('starts %s at %s', (dateRange, start) => {
    expect(dateBounds({ dateRange })).toEqual({ start, end: '2026-12-28T19:30:00.000Z' });
  });

  it('includes the whole last day of a custom range', () => {
    expect(dateBounds({ dateFrom: '2026-12-01', dateTo: '2026-12-02' }))
      .toEqual({ start: '2026-11-30T18:30:00.000Z', end: '2026-12-02T18:29:59.999Z' });
  });

  it('accepts times with and without an offset', () => {
    expect(dateBounds({ dateFrom: '2026-12-01T10:00:00Z', dateTo: '2026-12-01T10:00:00' }))
      .toEqual({ start: '2026-12-01T10:00:00.000Z', end: '2026-12-01T04:30:00.000Z' });
  });

  it.each(['nope', '2026-02-31', '0000-01-01', ''])('ignores the unusable date "%s"', dateFrom => {
    expect(dateBounds({ dateFrom })).toEqual({});
  });

  it('falls back to the default zone when the requested one does not exist', () => {
    expect(dateBounds({ dateRange: 'today', timezone: 'Nope/Zone' })).toEqual(dateBounds({ dateRange: 'today' }));
  });
});

it('follows clock changes', () => {
  // New York moved its clocks forward on 8 March 2026, so that day had 23 hours.
  at('2026-03-08T20:00:00Z');
  expect(dateBounds({ dateRange: 'today', timezone: 'America/New_York' }))
    .toEqual({ start: '2026-03-08T05:00:00.000Z', end: '2026-03-09T03:59:59.999Z' });
});

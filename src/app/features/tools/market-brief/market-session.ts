export type SessionState = 'open' | 'pre' | 'after' | 'closed';

export interface MarketClock {
  timeZone: string;
  weekday: number;
  hour: number;
  minute: number;
  label: string;
}

export interface SessionChip {
  id: 'tw' | 'us' | 'crypto';
  name: string;
  state: SessionState;
  stateLabel: string;
  hint: string;
}

export interface MarketSessionSnapshot {
  taipeiLabel: string;
  chips: SessionChip[];
}

const WEEKDAY_SHORT = ['日', '一', '二', '三', '四', '五', '六'];

function zonedClock(timeZone: string, now = new Date()): MarketClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';

  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  return {
    timeZone,
    weekday: weekdayMap[read('weekday')] ?? 0,
    hour: Number(read('hour')),
    minute: Number(read('minute')),
    label: `${read('year')}-${read('month')}-${read('day')} ${read('hour')}:${read('minute')}`,
  };
}

function minutesOf(clock: MarketClock): number {
  return clock.hour * 60 + clock.minute;
}

function isWeekday(clock: MarketClock): boolean {
  return clock.weekday >= 1 && clock.weekday <= 5;
}

function twState(clock: MarketClock): SessionState {
  if (!isWeekday(clock)) return 'closed';
  const m = minutesOf(clock);
  if (m >= 8 * 60 + 30 && m < 9 * 60) return 'pre';
  if (m >= 9 * 60 && m < 13 * 60 + 30) return 'open';
  if (m >= 13 * 60 + 30 && m < 14 * 60 + 30) return 'after';
  return 'closed';
}

function usState(clock: MarketClock): SessionState {
  if (!isWeekday(clock)) return 'closed';
  const m = minutesOf(clock);
  if (m >= 4 * 60 && m < 9 * 60 + 30) return 'pre';
  if (m >= 9 * 60 + 30 && m < 16 * 60) return 'open';
  if (m >= 16 * 60 && m < 20 * 60) return 'after';
  return 'closed';
}

function stateLabel(state: SessionState): string {
  switch (state) {
    case 'open':
      return '開市';
    case 'pre':
      return '盤前';
    case 'after':
      return '盤後';
    default:
      return '休市';
  }
}

function dailyHint(state: SessionState): string {
  return state === 'open' ? '日資料仍為最近交易日' : '顯示最近交易日';
}

export function getMarketSession(now = new Date()): MarketSessionSnapshot {
  const taipei = zonedClock('Asia/Taipei', now);
  const newYork = zonedClock('America/New_York', now);
  const tw = twState(taipei);
  const us = usState(newYork);

  return {
    taipeiLabel: `${taipei.label.replace(
      /^(\d+)-(\d+)-(\d+)/,
      (_, y, m, d) => `${y}/${m}/${d}`
    )}（週${WEEKDAY_SHORT[taipei.weekday]}）`,
    chips: [
      {
        id: 'tw',
        name: '台股',
        state: tw,
        stateLabel: stateLabel(tw),
        hint: dailyHint(tw),
      },
      {
        id: 'us',
        name: '美股',
        state: us,
        stateLabel: stateLabel(us),
        hint: dailyHint(us),
      },
      {
        id: 'crypto',
        name: '加密',
        state: 'open',
        stateLabel: '24小時',
        hint: '可近即時輪詢',
      },
    ],
  };
}

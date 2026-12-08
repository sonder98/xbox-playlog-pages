export const NINTENDO_HEATMAP_MIN_MONTH = '2026-01';

export type NintendoDailyActivity = {
  date: string;
  minutes: number;
  source?: 'video-history';
  approximate?: boolean;
};

export type NintendoDayState = 'activity' | 'no-play' | 'unknown' | 'future';

export type NintendoCalendarCell =
  | { kind: 'blank'; key: string }
  | {
      kind: 'day';
      key: string;
      date: string;
      day: number;
      state: NintendoDayState;
      minutes: number | null;
      approximate?: boolean;
      level: number;
    };

export type NintendoMonthSummary = {
  hasCoverage: boolean;
  recordedMinutes: number;
  activeDays: number;
  coveredDays: number;
  approximate?: boolean;
};

function validDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

function monthParts(month: string): [number, number] {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('月份格式必须为 YYYY-MM。');
  const [year, value] = month.split('-').map(Number);
  if (value < 1 || value > 12) throw new Error('月份无效。');
  return [year, value];
}

export function dateKeyInShanghai(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const part = (type: string) => parts.find(item => item.type === type)?.value || '';
  return part('year') + '-' + part('month') + '-' + part('day');
}

export function currentMonthInShanghai(date = new Date()): string {
  return dateKeyInShanghai(date).slice(0, 7);
}

export function shiftNintendoMonth(month: string, offset: number): string {
  const [year, value] = monthParts(month);
  const shifted = new Date(Date.UTC(year, value - 1 + offset, 1));
  return shifted.getUTCFullYear() + '-' + String(shifted.getUTCMonth() + 1).padStart(2, '0');
}

export function clampNintendoMonth(month: string, currentMonth: string): string {
  if (month < NINTENDO_HEATMAP_MIN_MONTH) return NINTENDO_HEATMAP_MIN_MONTH;
  if (month > currentMonth) return currentMonth;
  return month;
}

function activityForMonth(month: string, activity: readonly NintendoDailyActivity[]) {
  const result = new Map<string, number>();
  for (const item of activity) {
    if (!item || !validDateKey(item.date) || !item.date.startsWith(month)) continue;
    if (typeof item.minutes !== 'number' || !Number.isFinite(item.minutes) || item.minutes < 0) continue;
    result.set(item.date, (result.get(item.date) || 0) + item.minutes);
  }
  return result;
}

export function summarizeNintendoMonth(
  month: string,
  activity: readonly NintendoDailyActivity[],
  coverageDates: readonly string[]
): NintendoMonthSummary {
  const activityMap = activityForMonth(month, activity);
  const coverage = new Set(coverageDates.filter(date => validDateKey(date) && date.startsWith(month)));
  const recordedMinutes = [...activityMap.values()].reduce((sum, minutes) => sum + minutes, 0);
  const activeDays = [...activityMap.values()].filter(minutes => minutes > 0).length;
  const coveredDays = coverage.size;
  return {
    hasCoverage: coveredDays > 0 || activityMap.size > 0,
    recordedMinutes,
    activeDays,
    coveredDays,
    ...(activity.some(item=>item.date.startsWith(month)&&item.approximate===true)?{approximate:true}:{})
  };
}

export function buildNintendoMonthCalendar(
  month: string,
  options: {
    today?: string;
    activity: readonly NintendoDailyActivity[];
    coverageDates: readonly string[];
  }
): NintendoCalendarCell[] {
  const [year, value] = monthParts(month);
  const firstWeekday = new Date(Date.UTC(year, value - 1, 1)).getUTCDay();
  const leadingBlanks = (firstWeekday + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, value, 0)).getUTCDate();
  const today = options.today && validDateKey(options.today) ? options.today : dateKeyInShanghai();
  const activityMap = activityForMonth(month, options.activity);
  const coverage = new Set(options.coverageDates.filter(date => validDateKey(date)));
  const maxMinutes = Math.max(0, ...activityMap.values());
  const cells: NintendoCalendarCell[] = [];

  for (let index = 0; index < leadingBlanks; index++) {
    cells.push({ kind: 'blank', key: 'blank-start-' + index });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const date = month + '-' + String(day).padStart(2, '0');
    const minutes = activityMap.get(date);
    let state: NintendoDayState;
    if (date > today) state = 'future';
    else if (minutes !== undefined && minutes > 0) state = 'activity';
    else if (coverage.has(date) || minutes !== undefined) state = 'no-play';
    else state = 'unknown';

    const level = state === 'activity' && maxMinutes > 0
      ? Math.max(1, Math.min(4, Math.ceil((minutes as number) / maxMinutes * 4)))
      : 0;

    cells.push({
      kind: 'day',
      key: date,
      date,
      day,
      state,
      minutes: minutes ?? null,
      ...(options.activity.some(item=>item.date===date&&item.approximate===true)?{approximate:true}:{}),
      level
    });
  }

  // Reserve six complete week rows for every month so switching months
  // never changes the detail dialog's height on mobile.
  while (cells.length < 42) {
    cells.push({ kind: 'blank', key: 'blank-end-' + cells.length });
  }
  return cells;
}

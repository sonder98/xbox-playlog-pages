import {useMemo,useState} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {
  NINTENDO_HEATMAP_MIN_MONTH,
  buildNintendoMonthCalendar,
  clampNintendoMonth,
  currentMonthInShanghai,
  shiftNintendoMonth,
  summarizeNintendoMonth,
  type NintendoDailyActivity
} from '../nintendo-monthly-heatmap';
import './nintendo-monthly-heatmap.css';

export type NintendoMonthlyHeatmapProps = {
  activity: readonly NintendoDailyActivity[];
  coverageDates: readonly string[];
  today?: string;
};

const weekdays = ['一','二','三','四','五','六','日'];

function formatHours(minutes: number): string {
  return (minutes / 60).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + ' h';
}

function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours && rest) return hours + ' 小时 ' + rest + ' 分钟';
  if (hours) return hours + ' 小时';
  return rest + ' 分钟';
}

function formatMonth(month: string): string {
  const [year, value] = month.split('-');
  return year + '年' + Number(value) + '月';
}

function formatDay(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return month + '月' + day + '日';
}

export function NintendoMonthlyHeatmap({
  activity,
  coverageDates,
  today
}: NintendoMonthlyHeatmapProps) {
  const todayKey = today || undefined;
  const currentMonth = currentMonthInShanghai(todayKey ? new Date(todayKey + 'T12:00:00+08:00') : new Date());
  const maxMonth = currentMonth < NINTENDO_HEATMAP_MIN_MONTH
    ? NINTENDO_HEATMAP_MIN_MONTH
    : currentMonth;
  const [month, setMonth] = useState(maxMonth);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const visibleMonth = clampNintendoMonth(month, maxMonth);
  const cells = useMemo(
    () => buildNintendoMonthCalendar(visibleMonth, {
      today: todayKey,
      activity,
      coverageDates
    }),
    [visibleMonth, todayKey, activity, coverageDates]
  );
  const summary = useMemo(
    () => summarizeNintendoMonth(visibleMonth, activity, coverageDates),
    [visibleMonth, activity, coverageDates]
  );
  const selectedCell = selectedDate
    ? cells.find(cell => cell.kind === 'day' && cell.date === selectedDate)
    : undefined;
  const previousDisabled = visibleMonth <= NINTENDO_HEATMAP_MIN_MONTH;
  const nextDisabled = visibleMonth >= maxMonth;

  function moveMonth(offset: number) {
    setMonth(clampNintendoMonth(shiftNintendoMonth(visibleMonth, offset), maxMonth));
    setSelectedDate(null);
  }

  function dayDescription(cell: Extract<(typeof cells)[number], { kind: 'day' }>): string {
    if (cell.state === 'future') return '尚未到来';
    if (cell.state === 'unknown') return '暂无记录';
    if (cell.state === 'no-play') return '0 分钟';
    return formatMinutes(cell.minutes || 0);
  }

  return <section className="nintendo-monthly-heatmap" aria-label="每日游玩时长" data-testid="nintendo-monthly-heatmap" data-month={visibleMonth}>
    <div className="nintendo-monthly-head">
      <h3>每日游玩</h3>
      <div className="nintendo-month-navigation">
        <button
          type="button"
          aria-label="上个月"
          data-testid="month-prev"
          disabled={previousDisabled}
          onClick={() => moveMonth(-1)}
        ><ChevronLeft size={18}/></button>
        <span className="nintendo-month-label" data-testid="month-label">{formatMonth(visibleMonth)}</span>
        <button
          type="button"
          aria-label="下个月"
          data-testid="month-next"
          disabled={nextDisabled}
          onClick={() => moveMonth(1)}
        ><ChevronRight size={18}/></button>
      </div>
    </div>

    <div className="nintendo-month-summary">
      <div className="nintendo-month-summary-item">
        <strong data-testid="month-recorded-hours">{summary.hasCoverage ? formatHours(summary.recordedMinutes) : '—'}</strong>
        <span>记录时长</span>
      </div>
      <div className="nintendo-month-summary-item">
        <strong data-testid="month-active-days">{summary.hasCoverage ? summary.activeDays + ' 天' : '—'}</strong>
        <span>游玩天数</span>
      </div>
    </div>

    <div className="nintendo-calendar-grid" data-testid="calendar-grid">
      {weekdays.map(day => <span className="nintendo-calendar-weekday" key={day}>{day}</span>)}
      {cells.map(cell => cell.kind === 'blank'
        ? <span className="nintendo-calendar-blank" key={cell.key} aria-hidden="true"/>
        : <button
            type="button"
            key={cell.key}
            className={'nintendo-calendar-day nintendo-calendar-day--' + cell.state + (cell.date === selectedDate ? ' is-selected' : '')}
            data-state={cell.state}
            data-level={cell.level}
            data-date={cell.date}
            data-testid={'day-' + cell.date}
            aria-label={cell.date + '，' + dayDescription(cell)}
            title={cell.date + ' · ' + dayDescription(cell)}
            disabled={cell.state === 'future'}
            onClick={() => setSelectedDate(cell.date)}
          >{cell.day}</button>
      )}
    </div>

    <div className="nintendo-calendar-legend" aria-label="游玩时长深浅">
      <span>无记录</span>
      <i className="level-0"/>
      <i className="level-1"/>
      <i className="level-2"/>
      <i className="level-3"/>
      <i className="level-4"/>
      <span>多</span>
    </div>

    {selectedCell?.kind === 'day'&&<div className={'nintendo-calendar-day-detail nintendo-calendar-day-detail--' + selectedCell.state} data-testid="selected-day-detail">
      <span>{formatDay(selectedCell.date)}</span>
      <strong>{dayDescription(selectedCell)}</strong>
    </div>}
  </section>;
}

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
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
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
  const activeDate = hoveredDate || selectedDate;
  const activeCell = activeDate
    ? cells.find(cell => cell.kind === 'day' && cell.date === activeDate)
    : undefined;
  const previousDisabled = visibleMonth <= NINTENDO_HEATMAP_MIN_MONTH;
  const nextDisabled = visibleMonth >= maxMonth;

  function moveMonth(offset: number) {
    setMonth(clampNintendoMonth(shiftNintendoMonth(visibleMonth, offset), maxMonth));
    setSelectedDate(null);
    setHoveredDate(null);
  }

  function dayDescription(cell: Extract<(typeof cells)[number], { kind: 'day' }>): string {
    if (cell.state === 'future') return '尚未到来';
    if (cell.state === 'unknown') return '暂无记录';
    if (cell.state === 'no-play') return '0 分钟';
    return (cell.approximate?'约 ':'')+formatMinutes(cell.minutes || 0);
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
        <strong data-testid="month-recorded-hours">{summary.hasCoverage ? (summary.approximate?'≈ ':'')+formatHours(summary.recordedMinutes) : '—'}</strong>
        <span>记录时长</span>
      </div>
      <div className="nintendo-month-summary-item">
        <strong data-testid="month-active-days">{summary.hasCoverage ? summary.activeDays + ' 天' : '—'}</strong>
        <span>游玩天数</span>
      </div>
    </div>

    <div className="nintendo-calendar-grid" data-testid="calendar-grid">
      {weekdays.map(day => <span className="nintendo-calendar-weekday" key={day}>{day}</span>)}
      {cells.map((cell,index) => cell.kind === 'blank'
        ? <span className="nintendo-calendar-blank" key={cell.key} aria-hidden="true"/>
        : <span
            key={cell.key}
            className={'nintendo-calendar-cell' + (cell.date === activeDate ? ' is-active' : '')}
            data-row={Math.floor(index / 7)}
            data-column={index % 7}
            data-tooltip-placement={Math.floor(index / 7) >= Math.max(0, Math.ceil(cells.length / 7) - 2) ? 'above' : 'below'}
            onMouseEnter={() => setHoveredDate(cell.date)}
            onMouseLeave={() => setHoveredDate(current => current === cell.date ? null : current)}
          >
          <button
            type="button"
            className={'nintendo-calendar-day nintendo-calendar-day--' + cell.state + (cell.date === selectedDate ? ' is-selected' : '')}
            data-state={cell.state}
            data-level={cell.level}
            data-date={cell.date}
            data-testid={'day-' + cell.date}
            aria-label={cell.date + '，' + dayDescription(cell)}
            disabled={cell.state === 'future'}
            onFocus={() => setHoveredDate(cell.date)}
            onBlur={() => setHoveredDate(current => current === cell.date ? null : current)}
            onClick={() => setSelectedDate(current => current === cell.date ? null : cell.date)}
          >{cell.day}</button>
          {activeDate === cell.date && cell.state !== 'future' && <div className={'nintendo-calendar-day-detail nintendo-calendar-day-detail--' + cell.state} data-testid="selected-day-detail" role="status">
            <span>{formatDay(cell.date)}</span>
            <strong>{dayDescription(cell)}</strong>
          </div>}
        </span>
      )}
    </div>



  </section>;
}

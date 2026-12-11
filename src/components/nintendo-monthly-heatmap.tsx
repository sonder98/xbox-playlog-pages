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
import {getNintendoLatestActivityDate} from '../nintendo-game-detail';
import './nintendo-monthly-heatmap.css';

export type NintendoMonthlyHeatmapProps={
 activity:readonly NintendoDailyActivity[];
 coverageDates:readonly string[];
 initialMonth:string;
 today?:string;
};

const weekdays=['一','二','三','四','五','六','日'];

function formatHours(minutes:number):string {
 return (minutes/60).toLocaleString('zh-CN',{maximumFractionDigits:1})+' h';
}
function formatMinutes(minutes:number):string {
 const hours=Math.floor(minutes/60),rest=minutes%60;
 if(hours&&rest)return hours+' 小时 '+rest+' 分钟';
 if(hours)return hours+' 小时';
 return rest+' 分钟';
}
function formatMonth(month:string):string {
 const [year,value]=month.split('-');
 return year+'年'+Number(value)+'月';
}
function formatDate(date:string):string {
 return date.replace(/-/g,'/');
}

export function NintendoMonthlyHeatmap({activity,coverageDates,initialMonth,today}:NintendoMonthlyHeatmapProps){
 const todayKey=today||undefined;
 const currentMonth=currentMonthInShanghai(todayKey?new Date(todayKey+'T12:00:00+08:00'):new Date());
 const maxMonth=currentMonth<NINTENDO_HEATMAP_MIN_MONTH?NINTENDO_HEATMAP_MIN_MONTH:currentMonth;
 const defaultMonth=clampNintendoMonth(initialMonth,maxMonth);
 const [month,setMonth]=useState(defaultMonth);
 const [selectedDate,setSelectedDate]=useState<string|null>(()=>getNintendoLatestActivityDate(activity,defaultMonth));
 const visibleMonth=clampNintendoMonth(month,maxMonth);
 const cells=useMemo(()=>buildNintendoMonthCalendar(visibleMonth,{
  today:todayKey,activity,coverageDates
 }),[visibleMonth,todayKey,activity,coverageDates]);
 const summary=useMemo(()=>summarizeNintendoMonth(visibleMonth,activity,coverageDates),[visibleMonth,activity,coverageDates]);
 const selectedCell=selectedDate?cells.find((cell):cell is Extract<(typeof cells)[number],{kind:'day'}>=>cell.kind==='day'&&cell.date===selectedDate)??null:null;
 const maxDailyMinutes=cells.reduce((max,cell)=>cell.kind==='day'&&cell.state==='activity'?Math.max(max,cell.minutes??0):max,0);
 const previousDisabled=visibleMonth<=NINTENDO_HEATMAP_MIN_MONTH;
 const nextDisabled=visibleMonth>=maxMonth;

 function moveMonth(offset:number){
  const nextMonth=clampNintendoMonth(shiftNintendoMonth(visibleMonth,offset),maxMonth);
  setMonth(nextMonth);
  setSelectedDate(getNintendoLatestActivityDate(activity,nextMonth));
 }

 function dayDescription(cell:Extract<(typeof cells)[number],{kind:'day'}>):string {
  if(cell.state==='future')return '尚未到来';
  if(cell.state==='unknown')return '暂无记录';
  if(cell.state==='no-play')return '0 分钟';
  return (cell.approximate?'约 ':'')+formatMinutes(cell.minutes||0);
 }

 return <section className="nintendo-monthly-heatmap" aria-label="每日游玩时长" data-testid="nintendo-monthly-heatmap" data-month={visibleMonth}>
  <div className="nintendo-monthly-head">
   <h3>每日游玩</h3>
   <div className="nintendo-month-navigation">
    <button type="button" aria-label="上个月" data-testid="month-prev" disabled={previousDisabled} onClick={()=>moveMonth(-1)}><ChevronLeft size={17}/></button>
    <span className="nintendo-month-label" data-testid="month-label">{formatMonth(visibleMonth)}</span>
    <button type="button" aria-label="下个月" data-testid="month-next" disabled={nextDisabled} onClick={()=>moveMonth(1)}><ChevronRight size={17}/></button>
   </div>
  </div>
  <div className="nintendo-month-summary">
   <div className="nintendo-month-summary-item">
    <strong data-testid="month-recorded-hours">{(summary.approximate?'≈ ':'')+formatHours(summary.recordedMinutes)}</strong>
    <span>本月时长</span>
   </div>
   <div className="nintendo-month-summary-item">
    <strong data-testid="month-active-days">{summary.activeDays} 天</strong>
    <span>游玩天数</span>
   </div>
  </div>
  <div className="nintendo-calendar-weekdays" aria-hidden="true">
   {weekdays.map(day=><span className="nintendo-calendar-weekday" key={day}>{day}</span>)}
  </div>
  <div className="nintendo-calendar-grid" data-testid="calendar-grid">
   {cells.map(cell=>cell.kind==='blank'
    ?<span className="nintendo-calendar-blank" key={cell.key} aria-hidden="true"/>
    :<span className="nintendo-calendar-cell" key={cell.key}>
      <button
       type="button"
       className={'nintendo-calendar-day nintendo-calendar-day--'+cell.state+(cell.date===selectedDate?' is-selected':'')}
       data-state={cell.state}
       data-level={cell.level}
       data-date={cell.date}
       data-testid={'day-'+cell.date}
       aria-label={cell.date+'，'+dayDescription(cell)}
       aria-pressed={cell.date===selectedDate}
       disabled={cell.state==='future'}
       onClick={()=>setSelectedDate(current=>current===cell.date?null:cell.date)}
      >{cell.day}</button>
     </span>
   )}
  </div>
  <div className="nintendo-selected-date-bar" data-testid="selected-day-detail" role="status">
   {selectedCell&&selectedCell.state!=='future'?(
    <>
     <div className="nintendo-selected-date-copy">
      <span className="nintendo-selected-date-dot" aria-hidden="true"/>
      <strong>{formatDate(selectedCell.date)}</strong>
      <span className="nintendo-selected-date-separator">·</span>
      <span>{selectedCell.state==='activity'?'游玩 '+(selectedCell.approximate?'约 ':'')+formatMinutes(selectedCell.minutes??0):selectedCell.state==='no-play'?'当日无游玩记录':'暂无记录'}</span>
     </div>
     {selectedCell.state==='activity'&&selectedCell.minutes===maxDailyMinutes&&maxDailyMinutes>0&&<span className="nintendo-selected-date-peak">单日最高</span>}
    </>
   ):<span className="nintendo-selected-date-empty">本月暂无每日游玩记录</span>}
  </div>
 </section>;
}

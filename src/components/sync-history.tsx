import type {DailyPlaytimeLedger} from '../playtime-ledger';
import {useMemo} from 'react';
import {ChevronRight} from 'lucide-react';
import {compareRecords,syncMechanismLabel,type RecordData} from '../data';
import type {NintendoSyncEntry} from '../nintendo';
import type {PlayStationSyncEntry} from '../playstation';
import type {SteamSyncEntry} from '../steam-history';
import {NintendoMark,XboxOutlineMark,PlayStationMark,SteamMark} from './platform-mark';

type HistoryItem={
 key:string;
 platform:'xbox'|'nintendo'|'playstation'|'steam';
 at:string;
 mechanism:string;
 warning?:string;
 result:string;
 resultDetail?:string;
};

const hours=(minutes:number|null)=>minutes===null?'基线记录':(minutes/60).toLocaleString('zh-CN',{maximumFractionDigits:1})+' 小时';
const timestamp=(value:string)=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'});
const nintendoMechanism=(value:NintendoSyncEntry['mechanism'])=>({
 manual:'手动同步',schedule:'自动同步','code-update':'代码更新'
})[value];

const playstationMechanism=(value:PlayStationSyncEntry['mechanism'])=>({manual:'手动同步',schedule:'自动同步',unknown:'来源未记录'})[value];
const platformNames={xbox:'Xbox',nintendo:'Nintendo Switch',playstation:'PlayStation',steam:'Steam'} as const;
const steamMechanism:Record<SteamSyncEntry['mechanism'],string>={manual:'手动同步',schedule:'自动同步','code-update':'代码更新',unknown:'来源未记录'};
export function SyncHistory({records,playtimeLedger,nintendoHistory,playstationHistory,steamHistory=[],checking,onCheckCloud}:{
 records:RecordData[];
 playtimeLedger?:DailyPlaytimeLedger|null;
 nintendoHistory:NintendoSyncEntry[];
 playstationHistory:PlayStationSyncEntry[];
 steamHistory?:SteamSyncEntry[];
 checking:boolean;
 onCheckCloud:()=>void;
}){
 const items=useMemo(()=>{
  const xbox:HistoryItem[]=records.map((record,index)=>{
   const delta=compareRecords(record,records[index+1],playtimeLedger);
   return {
    key:'xbox:'+record.id,platform:'xbox' as const,at:record.at,
    mechanism:syncMechanismLabel(record.syncMechanism)+(record.syncReusedFromAt?' · 复用快照':''),
    warning:record.warnings.join('；'),
    result:delta.minutes===null?'基线记录':'+'+hours(delta.minutes),
    resultDetail:[delta.achievements===null?'':'+'+delta.achievements+' 个成就',delta.corrections>0?'时长修正':''].filter(Boolean).join(' · ')
   };
  });
  const nintendo:HistoryItem[]=nintendoHistory.map((entry,index)=>({
   key:'nintendo:'+entry.at+':'+index,platform:'nintendo' as const,at:entry.at,
   mechanism:nintendoMechanism(entry.mechanism),
   result:entry.games+' 款'
  }));
  const playstation:HistoryItem[]=playstationHistory.map(entry=>({
   key:'playstation:'+entry.at,platform:'playstation' as const,at:entry.at,
   mechanism:playstationMechanism(entry.mechanism),result:entry.games+' 款'
  }));
  const steam:HistoryItem[]=steamHistory.map(entry=>({key:'steam:'+entry.at,platform:'steam',at:entry.at,mechanism:steamMechanism[entry.mechanism],result:entry.games+' 款'}));
  return [...xbox,...nintendo,...playstation,...steam].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.key.localeCompare(b.key)).slice(0,100);
 },[records,playtimeLedger,nintendoHistory,playstationHistory,steamHistory]);
 return <section className="panel sync-history-panel">
  <div className="section-title sync-history-title">
   <div><h2><span className="sync-history-mobile-label">同步历史</span><span className="sync-history-desktop-count">{items.length} 次</span></h2><span className="sync-history-mobile-count">共 {items.length} 次</span></div>
   <button type="button" className="text-button" disabled={checking} onClick={onCheckCloud}>{checking?'检查中…':'检查云端更新'}<ChevronRight className="sync-history-mobile-arrow" size={14} aria-hidden="true"/></button>
  </div>
  {items.length?<div className="sync-history-list">
   {items.map(item=><div className="history-row sync-history-row" key={item.key} data-platform={item.platform}>
    <span className="history-icon sync-history-icon" role="img" aria-label={platformNames[item.platform]} title={platformNames[item.platform]}>{item.platform==='nintendo'?<NintendoMark/>:item.platform==='playstation'?<PlayStationMark/>:item.platform==='steam'?<SteamMark/>:<XboxOutlineMark/>}</span>
    <div className="sync-history-copy">
     <div className="sync-history-heading"><span className="history-sync-mechanism"><span className="sync-history-platform-prefix">{item.platform==='nintendo'?'Switch':platformNames[item.platform]} · </span>{item.mechanism}</span></div>
     <time dateTime={item.at}>{timestamp(item.at)}</time>
     {item.warning&&<small className="sync-history-warning">{item.warning}</small>}
    </div>
    <div className="history-delta"><b>{item.result}</b>{item.resultDetail&&<small>{item.resultDetail}</small>}</div>
   </div>)}
  </div>:<p className="sync-history-empty">暂无同步记录</p>}
 </section>;
}

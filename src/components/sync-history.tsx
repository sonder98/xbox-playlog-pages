import {useMemo} from 'react';
import {compareRecords,syncMechanismLabel,type RecordData} from '../data';
import type {NintendoSyncEntry} from '../nintendo';
import {NintendoOutlineMark,XboxOutlineMark} from './platform-mark';

type HistoryItem={
 key:string;
 platform:'xbox'|'nintendo';
 at:string;
 mechanism:string;
 summary:string;
 result:string;
 resultDetail:string;
};

const hours=(minutes:number|null)=>minutes===null?'基线记录':(minutes/60).toLocaleString('zh-CN',{maximumFractionDigits:1})+' 小时';
const timestamp=(value:string)=>new Date(value).toLocaleString('zh-CN',{
 timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',
 hour:'2-digit',minute:'2-digit',second:'2-digit'
});
const nintendoMechanism=(value:NintendoSyncEntry['mechanism'])=>({
 manual:'手动同步',schedule:'自动同步','code-update':'代码更新'
})[value];

export function SyncHistory({records,nintendoHistory,checking,onCheckCloud}:{
 records:RecordData[];
 nintendoHistory:NintendoSyncEntry[];
 checking:boolean;
 onCheckCloud:()=>void;
}){
 const items=useMemo(()=>{
  const xbox:HistoryItem[]=records.map((record,index)=>{
   const delta=compareRecords(record,records[index+1]);
   return {
    key:'xbox:'+record.id,platform:'xbox' as const,at:record.at,
    mechanism:syncMechanismLabel(record.syncMechanism)+(record.syncReusedFromAt?' · 复用先前手动同步数据（未重新扫描）':''),
    summary:record.source+' · '+record.games.length+' 个游戏'+(record.warnings.length?' · '+record.warnings.join('；'):''),
    result:delta.minutes===null?'基线记录':'+'+hours(delta.minutes),
    resultDetail:(delta.achievements===null?'从此刻开始':'+'+delta.achievements+' 个成就')+(delta.corrections>0?' · 存在时长修正':'')
   };
  });
  const nintendo:HistoryItem[]=nintendoHistory.map((entry,index)=>({
   key:'nintendo:'+entry.at+':'+index,platform:'nintendo' as const,at:entry.at,
   mechanism:nintendoMechanism(entry.mechanism),
   summary:'Nintendo Switch 游戏数据',
   result:entry.games+' 款游戏',
   resultDetail:'已保存游玩记录'
  }));
  return [...xbox,...nintendo].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.key.localeCompare(b.key));
 },[records,nintendoHistory]);
 return <section className="panel sync-history-panel">
  <div className="section-title sync-history-title">
   <div><h2>全部记录</h2><span>{items.length} 次</span></div>
   <button type="button" className="text-button" disabled={checking} onClick={onCheckCloud}>{checking?'检查中…':'检查云端更新'}</button>
  </div>
  {items.length?<div className="sync-history-list">
   {items.map(item=><div className="history-row sync-history-row" key={item.key} data-platform={item.platform}>
    <span className="history-icon sync-history-icon">{item.platform==='nintendo'?<NintendoOutlineMark/>:<XboxOutlineMark/>}</span>
    <div className="sync-history-copy">
     <div className="sync-history-heading"><strong>{item.platform==='nintendo'?'Nintendo Switch':'Xbox'}</strong><span className="history-sync-mechanism">{item.mechanism}</span></div>
     <time dateTime={item.at}>{timestamp(item.at)}</time>
     <small>{item.summary}</small>
    </div>
    <div className="history-delta"><b>{item.result}</b><small>{item.resultDetail}</small></div>
   </div>)}
  </div>:<p className="sync-history-empty">暂无同步记录</p>}
 </section>;
}

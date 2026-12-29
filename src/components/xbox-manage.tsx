import {Image as ImageIcon,RefreshCw} from 'lucide-react';
import {type RecordData} from '../data';
import {XboxOutlineMark} from './platform-mark';
import {platformHealth,type HealthFeed} from '../platform-health';
import {PlatformCardStatus,PlatformHealthBadge} from './platform-health-badge';
type SyncPhase='idle'|'queued'|'running'|'deploying'|'ready'|'error';
const syncTime=(value:string|undefined)=>value?new Date(value).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
export function XboxManage({record,loading,phase,onSync,onArtwork,healthFeed,healthNow,onCheckHealth}:{record:RecordData|undefined;loading:boolean;phase:SyncPhase;onSync:()=>void;onArtwork:()=>void;healthFeed:HealthFeed;healthNow:number;onCheckHealth:()=>void}){
 const active=['queued','running','deploying'].includes(phase);
 const health=platformHealth({platform:'xbox',feed:healthFeed,archiveAt:record?.at,active,now:healthNow});
 const syncing=active||health.state==='syncing';
 return <section className="panel platform-sync-card xbox-sync-card" data-platform="xbox">
  <div className="platform-card-desktop">
   <header className="platform-sync-card-header"><span className="platform-sync-mark"><XboxOutlineMark/></span><div className="platform-sync-identity"><h2>Xbox</h2></div><PlatformHealthBadge health={health} onCheck={onCheckHealth}/></header>
   <div className="platform-sync-meta"><div><span>最近同步</span><strong>{record?new Date(record.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'尚未同步'}</strong></div><div><span>游戏数量</span><strong>{record?record.games.length+' 款':'—'}</strong></div></div>
   <div className="platform-sync-actions">
    <button type="button" className="primary overview-refresh" data-testid="xbox-sync-button" aria-label={active?'查看同步进度':'立即同步'} disabled={loading} onClick={onSync}><RefreshCw size={16} className={active?'spin':''}/><span>{active?'同步中…':'立即同步'}</span></button>
    <button type="button" className="secondary" aria-label="刷新游戏封面" disabled={!record||loading} onClick={onArtwork}><ImageIcon size={16}/>刷新封面</button>
   </div>
  </div>
  <div className="platform-card-mobile">
   <header className="platform-sync-card-header"><span className="platform-sync-mark"><XboxOutlineMark/></span><div className="platform-sync-identity"><h2>Xbox</h2></div><button type="button" className="platform-card-sync overview-refresh" aria-label="立即同步" disabled={loading||syncing} onClick={onSync}><RefreshCw size={18} className={syncing?'spin':''}/></button></header>
   <div className="platform-card-middle"><PlatformCardStatus health={health}/><p className="platform-card-meta">{record?record.games.length:0} 款 <span>·</span> {syncTime(record?.at)} 同步</p></div>
   <div className="platform-card-footer"><button type="button" className="platform-card-action" aria-label="刷新游戏封面" disabled={!record||loading||syncing} onClick={onArtwork}><ImageIcon size={16}/><span>刷新封面</span></button></div>
  </div>
 </section>;
}

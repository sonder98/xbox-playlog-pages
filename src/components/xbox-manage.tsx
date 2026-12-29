import {Image as ImageIcon,RefreshCw} from 'lucide-react';
import {type RecordData} from '../data';
import {XboxOutlineMark} from './platform-mark';
import {platformHealth,type HealthFeed} from '../platform-health';
import {PlatformCardStatus} from './platform-health-badge';
type SyncPhase='idle'|'queued'|'running'|'deploying'|'ready'|'error';
const syncTime=(value:string|undefined)=>value?new Date(value).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
export function XboxManage({record,loading,phase,onSync,onArtwork,healthFeed,healthNow,onCheckHealth}:{record:RecordData|undefined;loading:boolean;phase:SyncPhase;onSync:()=>void;onArtwork:()=>void;healthFeed:HealthFeed;healthNow:number;onCheckHealth:()=>void}){
 const active=['queued','running','deploying'].includes(phase);
 const health=platformHealth({platform:'xbox',feed:healthFeed,archiveAt:record?.at,active,now:healthNow});
 return <section className="panel platform-sync-card xbox-sync-card" data-platform="xbox">
  <header className="platform-sync-card-header">
   <span className="platform-sync-mark"><XboxOutlineMark/></span>
   <div className="platform-sync-identity"><h2>Xbox</h2></div>
   <button type="button" className="platform-card-sync" data-testid="xbox-sync-button" aria-label="立即同步" disabled={loading||active} onClick={onSync}><RefreshCw size={18} className={active?'spin':''}/></button>
  </header>
  <div className="platform-card-middle">
   <PlatformCardStatus health={health}/>
   <p className="platform-card-meta">{record?record.games.length:0} 款 <span>·</span> {syncTime(record?.at)} 同步</p>
  </div>
  <div className="platform-card-footer">
   <button type="button" className="platform-card-action" aria-label="刷新封面" disabled={!record||loading||active} onClick={onArtwork}><ImageIcon size={16}/><span>刷新封面</span></button>
  </div>
 </section>;
}

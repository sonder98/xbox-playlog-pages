import {Image as ImageIcon,RefreshCw,SlidersHorizontal} from 'lucide-react';
import {syncMechanismLabel,type RecordData} from '../data';
import {XboxOutlineMark} from './platform-mark';

type SyncPhase='idle'|'queued'|'running'|'deploying'|'ready'|'error';

export function XboxManage({record,loading,phase,onSync,onArtwork,onDisplay}:{
 record:RecordData|undefined;
 loading:boolean;
 phase:SyncPhase;
 onSync:()=>void;
 onArtwork:()=>void;
 onDisplay:()=>void;
}){
 const active=['queued','running','deploying'].includes(phase);
 const lastSync=record?new Date(record.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'尚未同步';
 return <section className="panel platform-sync-card xbox-sync-card" data-platform="xbox">
  <header className="platform-sync-card-header">
   <span className="platform-sync-mark"><XboxOutlineMark/></span>
   <div className="platform-sync-identity"><h2>Xbox</h2><span>Microsoft Xbox 官方数据</span></div>
   <span className={'platform-sync-status'+(active?' is-syncing':'')}>{active?'同步中':record?'已连接':'待同步'}</span>
  </header>
  <div className="platform-sync-meta">
   <div><span>最近同步</span><strong>{lastSync}</strong><small>{record?syncMechanismLabel(record.syncMechanism):'等待首次同步'}</small></div>
   <div><span>游戏数量</span><strong>{record?record.games.length+' 款':'—'}</strong></div>
  </div>
  <div className="platform-sync-actions">
   <button type="button" className="primary overview-refresh" data-testid="xbox-sync-button" aria-label={active?'查看同步进度':'立即同步'} disabled={loading} onClick={onSync}>
    <RefreshCw size={16} className={active?'spin':''}/><span>{active?'同步中…':'立即同步'}</span>
   </button>
   <button type="button" className="secondary" aria-label="刷新游戏封面" disabled={!record||loading} onClick={onArtwork}><ImageIcon size={16}/>刷新封面</button>
   <button type="button" className="secondary" aria-label="管理展示" disabled={!record||loading} onClick={onDisplay}><SlidersHorizontal size={16}/>管理展示</button>
  </div>
 </section>;
}

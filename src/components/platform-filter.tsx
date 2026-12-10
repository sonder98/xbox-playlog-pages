import {LayoutGrid,CircleDashed,Medal,Crown} from 'lucide-react';
import {XboxLogoMark} from './xbox-brand-mark';
import {PlayStationMark} from './platform-mark';
import type {GameLibraryFilter} from '../game-library-sort';
import {togglePlatform,type PlatformFilter} from '../nintendo';
const options=[['all','全部',LayoutGrid],['playing','未完成',CircleDashed],['mythic','Mythic',Medal],['full','Apex',Crown]] as const;
export function NintendoMark(){return <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M10.7 2H8.2A6.2 6.2 0 0 0 2 8.2v7.6A6.2 6.2 0 0 0 8.2 22h2.5V2ZM8.7 4v16h-.5A4.2 4.2 0 0 1 4 15.8V8.2A4.2 4.2 0 0 1 8.2 4h.5Z"/><circle cx="6.4" cy="9.1" r="1.7"/><path fillRule="evenodd" d="M13.3 2h2.5A6.2 6.2 0 0 1 22 8.2v7.6a6.2 6.2 0 0 1-6.2 6.2h-2.5V2Zm4.2 12.1a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8Z"/></svg>;}
export function PlatformFilters({filter,platform,onFilter,onPlatform,onOpenMythic,mythicDisabled,hasPlayStation=false}:{filter:GameLibraryFilter;platform:PlatformFilter;onFilter:(v:GameLibraryFilter)=>void;onPlatform:(v:PlatformFilter)=>void;onOpenMythic:()=>void;mythicDisabled:boolean;hasPlayStation?:boolean}){
 return <div className="library-filter-row">
  <div className="library-platform-pills" role="group" aria-label="平台筛选">
   <button type="button" data-platform="xbox" aria-label="Xbox" title="Xbox" aria-pressed={platform==='all'||platform==='xbox'} onClick={()=>onPlatform(togglePlatform(platform,'xbox'))}><XboxLogoMark/></button>
   <button type="button" data-platform="nintendo" aria-label="Nintendo Switch" title="Nintendo Switch" aria-pressed={platform==='all'||platform==='nintendo'} onClick={()=>onPlatform(togglePlatform(platform,'nintendo'))}><NintendoMark/></button>
   {hasPlayStation&&<button type="button" data-platform="playstation" aria-label="PlayStation" title="PlayStation" aria-pressed={platform==='all'||platform==='playstation'} onClick={()=>onPlatform(togglePlatform(platform,'playstation'))}><PlayStationMark/></button>}
  </div>
  {platform!=='nintendo'&&<button type="button" className="mythic-wall-entry library-mythic-wall-entry" onClick={onOpenMythic}
   disabled={mythicDisabled} aria-label="打开Mythic纪念墙" title="打开Mythic纪念墙">
   <Medal size={15} aria-hidden="true"/><span>{hasPlayStation?'纪念墙':'Mythic纪念墙'}</span>
  </button>}
  <div className="filter-pills library-icon-pills" role="group" aria-label="筛选游戏">{platform!=='nintendo'&&options.map(([id,label,Icon])=><button type="button" key={id} aria-label={platform==='playstation'&&id==='mythic'?'Platinum':platform==='playstation'&&id==='full'?'全成就':label} title={platform==='playstation'&&id==='mythic'?'Platinum':platform==='playstation'&&id==='full'?'全成就':label} aria-pressed={filter===id} className={filter===id?'active':''} onClick={()=>onFilter(id)}><Icon size={17} aria-hidden="true"/></button>)}</div>
 </div>;
}

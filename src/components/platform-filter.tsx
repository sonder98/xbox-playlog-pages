import {LayoutGrid,CircleDashed,Medal,Crown} from 'lucide-react';
import {XboxLogoMark} from './xbox-brand-mark';
import {PlayStationMark} from './platform-mark';
import type {GameLibraryFilter} from '../game-library-sort';
import {togglePlatform,type PlatformFilter} from '../nintendo';
/** Simplified line artwork traced from the bundled Mythic star and PS platinum trophy.
 * Inline vector paths keep the marks crisp at toolbar size and use the theme ink. */
function MythicCollectionMark(){return <svg data-collection-mark="mythic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
 <path d="M12 1.9Q13.8 9.9 22.1 12Q13.8 14.1 12 22.1Q10.2 14.1 1.9 12Q10.2 9.9 12 1.9Z"/>
 <path d="m12 8.2 3.8 3.8-3.8 3.8L8.2 12 12 8.2Z M5.2 5.2l4 1.8m5.6 0 4-1.8-1.8 4m0 5.6 1.8 4-4-1.8m-5.6 0-4 1.8 1.8-4m0-5.6-1.8-4"/>
 </svg>;}
function PlatinumCollectionMark(){return <svg data-collection-mark="platinum" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
 <circle cx="12" cy="7.7" r="6.3"/>
 <path d="M5.8 4.9C1.8 11.1 5.8 15 8 17.2c1.4 1.7 1.8 3.1.9 4.2H7.1v1.2h9.8v-1.2h-1.8c-.9-1.1-.5-2.5.9-4.2 2.2-2.2 6.2-6.1 2.2-12.3M5.8 13c3.5 2 6.2 4.7 6.2 7.4 0-2.7 2.7-5.4 6.2-7.4"/>
 <path d="M8.4 4.6h2.5v2.5H8.4z M13.1 7.1l1.4-2.5 1.4 2.5z M8.4 9.1l2.5 2.5m0-2.5-2.5 2.5"/>
 <circle cx="14.5" cy="10.4" r="1.35"/>
 </svg>;}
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
   disabled={mythicDisabled} aria-label={hasPlayStation?'打开纪念墙':'打开Mythic纪念墙'} title={hasPlayStation?'打开纪念墙':'打开Mythic纪念墙'}>
   <MythicCollectionMark/>{hasPlayStation&&<PlatinumCollectionMark/>}
  </button>}
  <div className="filter-pills library-icon-pills" role="group" aria-label="筛选游戏">{platform!=='nintendo'&&options.map(([id,label,Icon])=><button type="button" key={id} aria-label={platform==='playstation'&&id==='mythic'?'Platinum':platform==='playstation'&&id==='full'?'全成就':label} title={platform==='playstation'&&id==='mythic'?'Platinum':platform==='playstation'&&id==='full'?'全成就':label} aria-pressed={filter===id} className={filter===id?'active':''} onClick={()=>onFilter(id)}><Icon size={17} aria-hidden="true"/></button>)}</div>
 </div>;
}

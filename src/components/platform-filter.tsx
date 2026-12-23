import {LayoutGrid,CircleDashed,Medal,Crown} from 'lucide-react';
import {XboxLogoMark} from './xbox-brand-mark';
import {NintendoMark,PlayStationMark,SteamMark} from './platform-mark';
import {UserRound} from 'lucide-react';
export {NintendoMark};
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
 <path d="M5.8 5C2.5 10.5 5 14.5 8.4 18c1.1 1.2 1.4 2.2 1.1 3H7.2v1.4h9.6V21h-2.3c-.3-.8 0-1.8 1.1-3C19 14.5 21.5 10.5 18.2 5"/>
 </svg>;}
const options=[['all','全部',LayoutGrid],['playing','未完成',CircleDashed],['mythic','Mythic',Medal],['full','Apex',Crown]] as const;
export function PlatformFilters({filter,platform,onFilter,onPlatform,onOpenMythic,mythicDisabled,hasPlayStation=false,hasSteam=false,steamAccounts=[],steamAccount='all',onSteamAccount}:{filter:GameLibraryFilter;platform:PlatformFilter;onFilter:(v:GameLibraryFilter)=>void;onPlatform:(v:PlatformFilter)=>void;onOpenMythic:()=>void;mythicDisabled:boolean;hasPlayStation?:boolean;hasSteam?:boolean;steamAccounts?:number[];steamAccount?:'all'|number;onSteamAccount?:(v:'all'|number)=>void}){
 return <div className={'library-filter-row'+(hasSteam?' has-steam-platform':'')+(platform==='steam'&&steamAccounts.length?' has-steam-account-filter':'')}>
  <div className="library-platform-pills" role="group" aria-label="平台筛选">
   <button type="button" data-platform="xbox" aria-label="Xbox" title="Xbox" aria-pressed={platform==='all'||platform==='xbox'} onClick={()=>onPlatform(togglePlatform(platform,'xbox'))}><XboxLogoMark/></button>
   <button type="button" data-platform="nintendo" aria-label="Nintendo Switch" title="Nintendo Switch" aria-pressed={platform==='all'||platform==='nintendo'} onClick={()=>onPlatform(togglePlatform(platform,'nintendo'))}><NintendoMark/></button>
   {hasPlayStation&&<button type="button" data-platform="playstation" aria-label="PlayStation" title="PlayStation" aria-pressed={platform==='all'||platform==='playstation'} onClick={()=>onPlatform(togglePlatform(platform,'playstation'))}><PlayStationMark/></button>}
   {hasSteam&&<button type="button" data-platform="steam" aria-label="Steam" title="Steam" aria-pressed={platform==='all'||platform==='steam'} onClick={()=>onPlatform(togglePlatform(platform,'steam'))}><SteamMark/></button>}
  </div>
  {platform!=='nintendo'&&platform!=='steam'&&<button type="button" className="mythic-wall-entry library-mythic-wall-entry" onClick={onOpenMythic}
   disabled={mythicDisabled} aria-label={hasPlayStation?'打开纪念墙':'打开Mythic纪念墙'} title={hasPlayStation?'打开纪念墙':'打开Mythic纪念墙'}>
   <MythicCollectionMark/>{hasPlayStation&&<PlatinumCollectionMark/>}
  </button>}
  {platform==='steam'&&steamAccounts.length>0&&<div className="steam-account-filter-row" role="group" aria-label="Steam 账号筛选"><button type="button" aria-pressed={steamAccount==='all'} onClick={()=>onSteamAccount?.('all')}><SteamMark/><span>合并</span></button>{steamAccounts.map((account,index)=><button type="button" key={account} aria-pressed={steamAccount===account} onClick={()=>onSteamAccount?.(account)} title={index===0?'主账号':'副账号'}><UserRound size={14}/><span>{account}</span></button>)}</div>}
  <div className="filter-pills library-icon-pills" role="group" aria-label="筛选游戏">{platform!=='nintendo'&&options.map(([id,label,Icon])=><button type="button" key={id} aria-label={platform==='playstation'&&id==='mythic'?'Platinum':platform==='playstation'&&id==='full'?'全成就':platform==='steam'&&id==='mythic'?'本体全成就':platform==='steam'&&id==='full'?'Perfect Game':label} title={platform==='playstation'&&id==='mythic'?'Platinum':platform==='playstation'&&id==='full'?'全成就':platform==='steam'&&id==='mythic'?'本体全成就':platform==='steam'&&id==='full'?'Perfect Game':label} aria-pressed={filter===id} className={filter===id?'active':''} onClick={()=>onFilter(id)}><Icon size={17} aria-hidden="true"/></button>)}</div>
 </div>;
}

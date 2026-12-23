import {useEffect,useId,useRef,useState} from 'react';
import {LayoutGrid,CircleDashed,Trophy,Award,Filter,Check} from 'lucide-react';
import {XboxLogoMark} from './xbox-brand-mark';
import {NintendoMark,PlayStationMark,SteamMark} from './platform-mark';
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
function SteamCollectionMark(){return <svg data-collection-mark="perfect-game" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
 <path d="M7 15.4 5.3 22l4-2.1 2.2 2.5 1-5.7m4.5-1.3 1.7 6.6-4-2.1-2.2 2.5-1-5.7"/>
 <path d="m12 1.5 1.8 2.1 2.6-.9.6 2.7 2.7.6-.9 2.6 2.1 1.9-2.1 1.8.9 2.6-2.7.6-.6 2.7-2.6-.9-1.8 2.1-1.8-2.1-2.6.9-.6-2.7-2.7-.6.9-2.6-2.1-1.8 2.1-1.9-.9-2.6 2.7-.6.6-2.7 2.6.9Z"/>
 <circle cx="12" cy="10.5" r="4.4"/>
 </svg>;}
export function LibraryCollectionEntry({onOpen,disabled,hasPlayStation=false}:{onOpen:()=>void;disabled:boolean;hasPlayStation?:boolean}){
 return <button type="button" className="library-mythic-wall-entry library-collection-entry" onClick={onOpen} disabled={disabled} aria-label={hasPlayStation?'打开纪念墙':'打开Mythic纪念墙'} title="打开纪念墙">
  <span className="library-collection-marks"><MythicCollectionMark/><PlatinumCollectionMark/><SteamCollectionMark/></span><span>纪念卡</span>
 </button>;
}
export function PlatformFilters({platform,onPlatform,hasPlayStation=false,hasSteam=false}:{platform:PlatformFilter;onPlatform:(v:PlatformFilter)=>void;hasPlayStation?:boolean;hasSteam?:boolean}){
 return <div className="library-filter-row"><div className="library-platform-pills" data-selection={platform==='all'?'all':'filtered'} role="group" aria-label="平台筛选">
   <button type="button" data-platform="xbox" aria-label="Xbox" title="Xbox" aria-pressed={platform==='all'||platform==='xbox'} onClick={()=>onPlatform(togglePlatform(platform,'xbox'))}><XboxLogoMark/></button>
   <button type="button" data-platform="nintendo" aria-label="Nintendo Switch" title="Nintendo Switch" aria-pressed={platform==='all'||platform==='nintendo'} onClick={()=>onPlatform(togglePlatform(platform,'nintendo'))}><NintendoMark/></button>
   {hasPlayStation&&<button type="button" data-platform="playstation" aria-label="PlayStation" title="PlayStation" aria-pressed={platform==='all'||platform==='playstation'} onClick={()=>onPlatform(togglePlatform(platform,'playstation'))}><PlayStationMark/></button>}
   {hasSteam&&<button type="button" data-platform="steam" aria-label="Steam" title="Steam" aria-pressed={platform==='all'||platform==='steam'} onClick={()=>onPlatform(togglePlatform(platform,'steam'))}><SteamMark/></button>}
 </div></div>;
}
const options=[['all','全部',LayoutGrid],['playing','未完成',CircleDashed],['mythic','本体达成',Trophy],['full','全成就',Award]] as const;
export function LibraryProgressFilter({filter,onChange}:{filter:GameLibraryFilter;onChange:(v:GameLibraryFilter)=>void}){
 const [open,setOpen]=useState(false),id=useId();
 const wrapper=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!open)return;
  const outside=(e:PointerEvent)=>{if(!wrapper.current?.contains(e.target as Node))setOpen(false);};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setOpen(false);trigger.current?.focus();}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape,true);
  menu.current?.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus();
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape,true);};
 },[open]);
 return <div className="library-progress-filter" ref={wrapper}>
  <button type="button" ref={trigger} className="library-progress-trigger" data-active={filter!=='all'} aria-label="筛选游戏" aria-haspopup="menu" aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>setOpen(v=>!v)} onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setOpen(true);}}}>
   <Filter size={19} strokeWidth={1.7} aria-hidden="true"/>{filter!=='all'&&!open&&<span className="library-filter-dot" aria-hidden="true"/>}
  </button>
  {open&&<div ref={menu} id={id} className="library-progress-menu" role="menu" aria-label="游戏进度筛选" onKeyDown={e=>{
   if(e.key==='Tab'){setOpen(false);return;}
   if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
   e.preventDefault();const items=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]'));const current=items.indexOf(document.activeElement as HTMLButtonElement);
   items[e.key==='Home'?0:e.key==='End'?items.length-1:(current+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus();
  }}>
   {options.map(([value,label,Icon])=><button type="button" key={value} role="menuitemradio" aria-checked={filter===value} onClick={()=>{onChange(value);setOpen(false);trigger.current?.focus();}}>
    <Icon size={17} strokeWidth={1.5} aria-hidden="true"/><span>{label}</span>{filter===value&&<Check className="library-filter-check" size={17} strokeWidth={2} aria-hidden="true"/>}
   </button>)}
  </div>}
 </div>;
}

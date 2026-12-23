import {useId} from 'react';
import badgeUrl from '../assets/steam-perfect-badge.svg?url';

export function SteamPerfectBadge(){
 return <img className="steam-perfect-game-icon" src={badgeUrl} alt="" aria-hidden="true" width={364} height={438} decoding="async" draggable={false}/>;
}
export const SteamPerfectGameArt=SteamPerfectBadge;

export function SteamPerfectLaurel({variant='cover'}:{variant?:'card'|'cover'}){
 const blue=useId(),gold=useId(),leaf=useId();
 const card=variant==='card';
 return <svg className="steam-completion-laurel" data-laurel-variant={variant} viewBox="0 0 240 76" aria-hidden="true" focusable="false">
  <defs>
   <linearGradient id={blue} x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#f1fbff"/><stop offset=".42" stopColor="#c5e8fc"/><stop offset=".77" stopColor="#78b8e4"/><stop offset="1" stopColor="#487cae"/></linearGradient>
   <linearGradient id={gold} x1="0" y1="0" x2=".8" y2="1"><stop stopColor="#fff4c7"/><stop offset=".5" stopColor="#ddc994"/><stop offset="1" stopColor="#9f8b57"/></linearGradient>
   <g id={leaf}>
    <path d="M101 66Q45 69 12 19" fill="none" stroke={card?'#cdbb84':'#b5dbf2'} strokeWidth="1.6"/>
    <g fill={'url(#'+blue+')'} stroke="#e6f5ff" strokeWidth=".65">
     <path d="M23 34Q5 29 3 15Q20 15 29 35Z M31 41Q21 16 29 4Q45 20 31 41Z M43 49Q20 52 12 38Q32 34 43 49Z M52 55Q39 31 47 20Q64 32 52 55Z"/>
    </g>
    <g fill={'url(#'+(card?gold:blue)+')'} stroke={card?'#f6e8b8':'#d3efff'} strokeWidth=".65">
     <path d="M64 61Q40 67 31 52Q53 46 64 61Z M71 63Q59 42 70 32Q85 45 71 63Z M94 65Q68 76 58 64Q77 54 94 65Z"/>
    </g>
   </g>
  </defs>
  <use href={'#'+leaf}/><use href={'#'+leaf} transform="translate(240 0) scale(-1 1)"/>
 </svg>;
}

export function SteamCompletionOrnament({showLaurel=true,variant='cover'}:{showLaurel?:boolean;variant?:'card'|'cover'}){
 return <span className={'steam-completion-ornament'+(variant==='card'?' steam-card-ornament':'')+(showLaurel?' has-laurel':'')} aria-hidden="true">
  {showLaurel&&<SteamPerfectLaurel variant={variant}/>}<SteamPerfectBadge/>
 </span>;
}

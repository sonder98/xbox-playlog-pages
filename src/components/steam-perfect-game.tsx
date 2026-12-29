import {useId} from 'react';
import badgeUrl from '../assets/steam-perfect-game-v2.webp';

type Layout='cover'|'compact'|'card';
type Part='left'|'right'|'ribbon'|'medal';
type Rect=readonly [number,number,number,number];
const source:Record<Part,string>={
 left:'0 65 370 329',right:'590 65 370 329',ribbon:'340 245 280 139',medal:'330 0 300 290'
};
const layouts:Record<Layout,{viewBox:string;parts:Record<Part,Rect>}>={
 cover:{viewBox:'0 0 140 34',parts:{left:[16,12,42,21],right:[82,12,42,21],ribbon:[56,23,28,10],medal:[55,0,30,29]}},
 compact:{viewBox:'0 0 36 30',parts:{left:[0,15,11,12],right:[25,15,11,12],ribbon:[8,20,20,9],medal:[7,0,22,21.3]}},
 card:{viewBox:'0 0 140 112',parts:{left:[4,64,44,36],right:[92,64,44,36],ribbon:[31,80,78,28],medal:[23,0,94,91]}}
};
const order:Part[]=['left','right','ribbon','medal'];

export function SteamPerfectBadge({layout='compact'}:{layout?:Layout}){
 const id=useId(),config=layouts[layout];
 return <svg className="steam-perfect-game-icon" data-steam-badge="complete" data-steam-layout={layout} viewBox={config.viewBox} aria-hidden="true" focusable="false">
  <defs>
   <image id={id+'-art'} href={badgeUrl} width="960" height="394"/>
   <clipPath id={id+'-left'}><path d="M0 0H330V250L367 294L345 394H0Z"/></clipPath>
   <clipPath id={id+'-right'}><path d="M960 0H630V250L593 294L615 394H960Z"/></clipPath>
   <clipPath id={id+'-ribbon'}><path d="M380 246H580L618 344L554 333L524 382L480 292L436 382L406 333L342 344Z"/></clipPath>
   <clipPath id={id+'-medal'}><ellipse cx="480" cy="144" rx="150" ry="146"/></clipPath>
  </defs>
  {order.map(part=>{
   const [x,y,width,height]=config.parts[part];
   return <svg key={part} data-steam-part={part} x={x} y={y} width={width} height={height} viewBox={source[part]} preserveAspectRatio="none" overflow="hidden">
    <use href={'#'+id+'-art'} clipPath={`url(#${id}-${part})`}/>
   </svg>;
  })}
 </svg>;
}
export const SteamPerfectGameArt=SteamPerfectBadge;

export function SteamCompletionOrnament({variant='cover'}:{variant?:'card'|'cover'}){
 return <span className={'steam-completion-ornament has-laurel'+(variant==='card'?' steam-card-ornament':'')} data-laurel-variant={variant} aria-hidden="true">
  <SteamPerfectBadge layout={variant}/>
 </span>;
}

import {useId} from 'react';
import badgeUrl from '../assets/steam-perfect-game-v2.webp';

type Layout='cover'|'compact'|'card';
type Part='left'|'right'|'ribbon'|'medal';
type Rect=readonly [number,number,number,number];
const source:Record<Part,string>={
 left:'0 65 370 329',right:'590 65 370 329',ribbon:'340 245 280 139',medal:'330 0 300 290'
};
const layouts:Record<Layout,{viewBox:string;parts:Partial<Record<Part,Rect>>}>={
 cover:{viewBox:'0 0 140 40',parts:{left:[16,8,45,24],right:[79,8,45,24],ribbon:[56,24,28,13.9],medal:[55,0,30,29]}},
 compact:{viewBox:'0 0 28 30',parts:{ribbon:[2,18,24,11.9],medal:[1,0,26,25.13]}},
 card:{viewBox:'0 0 140 112',parts:{ribbon:[31,73,78,38.7],medal:[23,0,94,91]}}
};
const order:Part[]=['left','right','ribbon','medal'];

export function SteamPerfectBadge({layout='compact'}:{layout?:Layout}){
 const id=useId(),config=layouts[layout];
 return <svg className="steam-perfect-game-icon" data-steam-badge="complete" data-steam-layout={layout} viewBox={config.viewBox} aria-hidden="true" focusable="false">
  <defs>
   <image id={id+'-art'} href={badgeUrl} width="960" height="394"/>
   {layout==='cover'&&<>
    <clipPath id={id+'-left'}><path d="M0 0H330V250L367 294L345 394H0Z"/></clipPath>
    <clipPath id={id+'-right'}><path d="M960 0H630V250L593 294L615 394H960Z"/></clipPath>
   </>}
   <clipPath id={id+'-ribbon'}><path d="M383 243L478 270L436 380L405 333L349 342Z M577 243L482 270L524 380L555 333L611 342Z"/></clipPath>
   <clipPath id={id+'-medal'}><ellipse cx="480" cy="144" rx="150" ry="146"/></clipPath>
  </defs>
  {order.map(part=>{
   const rect=config.parts[part];if(!rect)return null;
   const [x,y,width,height]=rect;
   return <svg key={part} data-steam-part={part} x={x} y={y} width={width} height={height} viewBox={source[part]} preserveAspectRatio="none" overflow="hidden">
    <use href={'#'+id+'-art'} clipPath={`url(#${id}-${part})`}/>
   </svg>;
  })}
 </svg>;
}
export const SteamPerfectGameArt=SteamPerfectBadge;

export function SteamCompletionOrnament({variant='cover'}:{variant?:'card'|'cover'}){
 return <span className={'steam-completion-ornament'+(variant==='card'?' steam-card-ornament':' has-laurel')} data-laurel-variant={variant==='cover'?'cover':undefined} aria-hidden="true">
  <SteamPerfectBadge layout={variant}/>
 </span>;
}

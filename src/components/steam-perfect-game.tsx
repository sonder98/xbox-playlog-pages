import {useId} from 'react';

function rosettePath(cx:number,cy:number,outer:number,inner:number,petals:number){
 const samples=petals*16;
 return Array.from({length:samples},(_,index)=>{
  const angle=-Math.PI/2+index/samples*Math.PI*2;
  const wave=(1+Math.cos(petals*(angle+Math.PI/petals)))/2;
  const radius=inner+(outer-inner)*Math.pow(wave,.72);
  return (index===0?'M':'L')+(cx+Math.cos(angle)*radius).toFixed(2)+' '+(cy+Math.sin(angle)*radius).toFixed(2);
 }).join(' ')+' Z';
}

export function SteamPerfectGameArt(){
 const ribbon=useId(),ribbonFold=useId(),rosette=useId(),rosetteEdge=useId(),rosetteGloss=useId(),goldRim=useId(),gold=useId(),shadow=useId();
 const petals=18;
 const flower=rosettePath(32,27.5,25.7,22.5,petals);
 const flowerBase=rosettePath(32,28.1,25.7,22.5,petals);
 return <svg className="steam-perfect-game-icon" viewBox="0 0 64 64" data-petal-count={petals} aria-hidden="true" focusable="false">
  <defs>
   <linearGradient id={ribbon} x1="0" y1="0" x2="0" y2="1">
    <stop stopColor="#3373db"/><stop offset=".5" stopColor="#2458b5"/><stop offset="1" stopColor="#163b82"/>
   </linearGradient>
   <linearGradient id={ribbonFold} x1="0" y1="0" x2="1" y2=".2">
    <stop stopColor="#9ccaff" stopOpacity=".56"/><stop offset=".45" stopColor="#6ea9f2" stopOpacity=".12"/><stop offset="1" stopColor="#102f70" stopOpacity=".34"/>
   </linearGradient>
   <linearGradient id={rosette} x1="0" y1="0" x2=".92" y2="1">
    <stop stopColor="#6cb4ff"/><stop offset=".5" stopColor="#2a66cc"/><stop offset="1" stopColor="#184291"/>
   </linearGradient>
   <linearGradient id={rosetteEdge} x1="0" y1="0" x2=".15" y2="1">
    <stop stopColor="#4e91e7"/><stop offset=".58" stopColor="#2456b1"/><stop offset="1" stopColor="#163b80"/>
   </linearGradient>
   <linearGradient id={rosetteGloss} x1="0" y1="0" x2="0" y2="1">
    <stop stopColor="#eff8ff" stopOpacity=".26"/><stop offset=".38" stopColor="#d8edff" stopOpacity=".07"/><stop offset="1" stopColor="#071c50" stopOpacity=".2"/>
   </linearGradient>
   <linearGradient id={goldRim} x1="0" y1="0" x2=".9" y2="1">
    <stop stopColor="#fff0ae"/><stop offset=".42" stopColor="#e3b84e"/><stop offset="1" stopColor="#a66b19"/>
   </linearGradient>
   <radialGradient id={gold} cx="31%" cy="24%" r="78%">
    <stop stopColor="#fff4b8"/><stop offset=".48" stopColor="#f2be44"/><stop offset="1" stopColor="#c5871b"/>
   </radialGradient>
   <filter id={shadow} x="-18%" y="-18%" width="136%" height="145%">
    <feGaussianBlur in="SourceAlpha" stdDeviation="1.05" result="blur"/>
    <feOffset dy="1.1" result="offset"/>
    <feComponentTransfer><feFuncA type="linear" slope=".24"/></feComponentTransfer>
    <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
   </filter>
  </defs>

  <g className="steam-medal-ribbons">
   <path d="M26 34.5C22.5 35.1 20.5 37.3 18.7 40.7L12.3 54.5 22.5 51.8 27.1 59.2 34.4 40.4Z"
    fill={'url(#'+ribbon+')'}/>
   <path d="M38 34.5C41.5 35.1 43.5 37.3 45.3 40.7L51.7 54.5 41.5 51.8 36.9 59.2 29.6 40.4Z"
    fill={'url(#'+ribbon+')'}/>
   <path d="M24.8 38.3C21.9 42.2 20.5 46.3 16.1 52.1L22.5 50.1 27.1 57.1"
    fill="none" stroke="#b9dcff" strokeOpacity=".52" strokeWidth=".72" strokeLinecap="round" strokeLinejoin="round"/>
   <path d="M39.2 38.3C42.1 42.2 43.5 46.3 47.9 52.1L41.5 50.1 36.9 57.1"
    fill="none" stroke="#b9dcff" strokeOpacity=".52" strokeWidth=".72" strokeLinecap="round" strokeLinejoin="round"/>
   <path d="M27.8 42.5 31.7 48.2 27.1 59.2 22.5 51.8Z M36.2 42.5 32.3 48.2 36.9 59.2 41.5 51.8Z"
    fill={'url(#'+ribbonFold+')'} opacity=".58"/>
  </g>

  <path d={flowerBase} fill={'url(#'+rosetteEdge+')'} filter={'url(#'+shadow+')'}/>
  <path d={flower} fill={'url(#'+rosette+')'} stroke="#c5e5ff" strokeOpacity=".58" strokeWidth=".72" strokeLinejoin="round"/>
  <path d={flower} fill={'url(#'+rosetteGloss+')'}/>
  <path d="M15.8 20.4C19.2 13.2 25.1 8.4 32 7.4C39.3 7.4 45.4 12 48.8 19.2"
   fill="none" stroke="#e4f3ff" strokeOpacity=".42" strokeWidth=".72" strokeLinecap="round"/>
  <circle cx="32" cy="27.5" r="13.35" fill={'url(#'+goldRim+')'}/>
  <circle cx="32" cy="27.5" r="12.25" fill={'url(#'+gold+')'} stroke="#fff0ac" strokeOpacity=".7" strokeWidth=".68"/>
  <circle cx="32" cy="27.5" r="11.35" fill="none" stroke="#c5871b" strokeOpacity=".38" strokeWidth=".62"/>
  <path d="M22.7 23.5C24.8 18.8 29.2 16.4 33.8 16.7"
   fill="none" stroke="#fff8d2" strokeOpacity=".72" strokeWidth="1.05" strokeLinecap="round"/>
  <ellipse cx="28.8" cy="21.1" rx="4.1" ry="2.05" fill="#fff9d7" opacity=".24" transform="rotate(-23 28.8 21.1)"/>
 </svg>;
}

export function SteamCompletionOrnament(){
 const silver=useId(),leaf=useId();
 return <span className="steam-completion-ornament" aria-hidden="true">
  <svg className="steam-completion-laurel" viewBox="0 0 150 42" focusable="false">
   <defs><linearGradient id={silver} x2=".15" y2="1"><stop stopColor="#e5f5ff"/><stop offset=".48" stopColor="#9ac9eb"/><stop offset=".6" stopColor="#477fae"/><stop offset="1" stopColor="#b2d9f5"/></linearGradient><g id={leaf}><path d="M63 34Q28 34 13 10" fill="none" stroke="#9dc8e9" strokeWidth="1.4"/><path d="M21 20Q8 20 5 11Q17 10 21 20ZM29 26Q15 29 11 22Q23 17 29 26ZM41 31Q28 36 22 29Q33 23 41 31ZM53 34Q39 40 34 33Q44 28 53 34ZM21 19Q12 9 17 3Q27 11 21 19ZM31 26Q22 15 28 11Q36 19 31 26ZM42 31Q35 21 41 16Q49 25 42 31Z" fill={'url(#'+silver+')'}/></g></defs>
   <use href={'#'+leaf}/><use href={'#'+leaf} transform="translate(150 0) scale(-1 1)"/>
  </svg><SteamPerfectGameArt/>
 </span>;
}

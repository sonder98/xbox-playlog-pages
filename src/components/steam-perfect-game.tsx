import {useId} from 'react';

function rosettePath(cx:number,cy:number,outer:number,inner:number,petals:number){
 const samples=petals*36;
 return Array.from({length:samples},(_,index)=>{
  const angle=-Math.PI/2+index/samples*Math.PI*2;
  const wave=Math.max(0,(1+Math.cos(petals*angle))/2);
  const radius=inner+(outer-inner)*Math.pow(wave,1.12);
  return (index===0?'M':'L')+(cx+Math.cos(angle)*radius).toFixed(2)+' '+(cy+Math.sin(angle)*radius).toFixed(2);
 }).join(' ')+' Z';
}

export function SteamPerfectGameArt(){
 const ribbon=useId(),ribbonFold=useId(),rosette=useId(),rosetteShade=useId(),goldBevel=useId(),gold=useId(),shadow=useId();
 const petals=12;
 const flower=rosettePath(50,43.8,37.2,31,petals);
 const flowerShadow=rosettePath(50,44.7,37.2,31,petals);
 return <svg className="steam-perfect-game-icon" viewBox="0 0 100 100" data-petal-count={petals} data-ribbon-tails="2" aria-hidden="true" focusable="false">
  <defs>
   <linearGradient id={ribbon} x1=".15" y1="0" x2=".78" y2="1">
    <stop stopColor="#4c8fe8"/><stop offset=".46" stopColor="#2e69c3"/><stop offset="1" stopColor="#1a4489"/>
   </linearGradient>
   <linearGradient id={ribbonFold} x1="0" y1="0" x2="1" y2="1">
    <stop stopColor="#c5e5ff" stopOpacity=".7"/><stop offset=".52" stopColor="#83bdf5" stopOpacity=".24"/><stop offset="1" stopColor="#103775" stopOpacity=".24"/>
   </linearGradient>
   <linearGradient id={rosette} x1=".15" y1="0" x2=".78" y2="1">
    <stop stopColor="#82c1fa"/><stop offset=".48" stopColor="#5999e6"/><stop offset="1" stopColor="#3b76c6"/>
   </linearGradient>
   <linearGradient id={rosetteShade} x1="0" y1="0" x2="0" y2="1">
    <stop stopColor="#f0f8ff" stopOpacity=".16"/><stop offset=".44" stopColor="#b8ddff" stopOpacity=".025"/><stop offset="1" stopColor="#173f83" stopOpacity=".22"/>
   </linearGradient>
   <linearGradient id={goldBevel} x1="0" y1="0" x2=".8" y2="1">
    <stop stopColor="#fff2b8"/><stop offset=".5" stopColor="#e7bb58"/><stop offset="1" stopColor="#b77b20"/>
   </linearGradient>
   <radialGradient id={gold} cx="29%" cy="21%" r="84%">
    <stop stopColor="#fff6ca"/><stop offset=".3" stopColor="#ffe38d"/><stop offset=".68" stopColor="#f2bf49"/><stop offset="1" stopColor="#c8891d"/>
   </radialGradient>
   <filter id={shadow} x="-25%" y="-25%" width="150%" height="160%">
    <feGaussianBlur in="SourceAlpha" stdDeviation=".75" result="blur"/>
    <feOffset in="blur" dy=".8" result="offset"/>
    <feComponentTransfer in="offset" result="soft-shadow"><feFuncA type="linear" slope=".23"/></feComponentTransfer>
    <feMerge><feMergeNode in="soft-shadow"/><feMergeNode in="SourceGraphic"/></feMerge>
   </filter>
  </defs>

  <g className="steam-medal-ribbons" filter={'url(#'+shadow+')'}>
   <path className="steam-medal-ribbon-tail" d="M39.4 56.5 C35.6 58.4 32.8 62.3 30.7 67.5 L23.5 82.9 L33.2 79.8 L39.2 89.4 L47.3 69.6 C45.5 63.9 42.8 59.4 39.4 56.5Z"
    fill={'url(#'+ribbon+')'} stroke="#91c7ff" strokeOpacity=".58" strokeWidth=".72" strokeLinejoin="round"/>
   <path className="steam-medal-ribbon-tail" d="M60.6 56.5 C64.4 58.4 67.2 62.3 69.3 67.5 L76.5 82.9 L66.8 79.8 L60.8 89.4 L52.7 69.6 C54.5 63.9 57.2 59.4 60.6 56.5Z"
    fill={'url(#'+ribbon+')'} stroke="#91c7ff" strokeOpacity=".58" strokeWidth=".72" strokeLinejoin="round"/>
   <path d="M40 62 C36.5 66.8 34.2 73.1 29.1 80.3 L33 79.1 L39 87.1"
    fill="none" stroke={'url(#'+ribbonFold+')'} strokeWidth=".95" strokeLinecap="round" strokeLinejoin="round"/>
   <path d="M60 62 C63.5 66.8 65.8 73.1 70.9 80.3 L67 79.1 L61 87.1"
    fill="none" stroke={'url(#'+ribbonFold+')'} strokeWidth=".95" strokeLinecap="round" strokeLinejoin="round"/>
   <path d="M43.3 66.9 L46.2 71.8 L39.2 89.4 L33.2 79.8Z M56.7 66.9 L53.8 71.8 L60.8 89.4 L66.8 79.8Z"
    fill="#143c7c" opacity=".28"/>
  </g>

  <path className="steam-medal-rosette-shadow" d={flowerShadow} fill="#102d68" opacity=".58" filter={'url(#'+shadow+')'}/>
  <path className="steam-medal-rosette" d={flower} fill={'url(#'+rosette+')'} stroke="#c5e7ff" strokeWidth=".68" strokeOpacity=".68" strokeLinejoin="round"/>
  <path className="steam-medal-rosette-shade" d={flower} fill={'url(#'+rosetteShade+')'}/>
  <path className="steam-medal-inner-arc" d="M26.6 43 C30 29.5 39.2 21.4 50 20.8 C60.8 21.4 70 29.5 73.4 43"
   fill="none" stroke="#d8efff" strokeWidth=".92" strokeOpacity=".46" strokeLinecap="round"/>

  <g className="steam-medal-gold-center" filter={'url(#'+shadow+')'}>
   <circle cx="50" cy="43.8" r="17.35" fill="#9b6d22" opacity=".32" transform="translate(0 .7)"/>
   <circle cx="50" cy="43.8" r="17.1" fill={'url(#'+goldBevel+')'}/>
   <circle cx="50" cy="43.8" r="15.7" fill={'url(#'+gold+')'} stroke="#fff1b8" strokeWidth=".66" strokeOpacity=".82"/>
   <circle cx="50" cy="43.8" r="14.85" fill="none" stroke="#b77c20" strokeWidth=".48" strokeOpacity=".34"/>
   <path d="M38.8 40.2 C41.4 33.8 46.8 30.7 52.4 31.2" fill="none" stroke="#fff9dc" strokeWidth=".98" strokeOpacity=".66" strokeLinecap="round"/>
   <ellipse cx="44.8" cy="35.4" rx="5.4" ry="2.3" fill="#fffbe3" opacity=".22" transform="rotate(-23 44.8 35.4)"/>
  </g>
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

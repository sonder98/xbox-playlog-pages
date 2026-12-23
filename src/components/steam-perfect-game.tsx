import {useId} from 'react';

export function SteamPerfectGameArt(){
 const blue=useId(),edge=useId(),gold=useId();
 return <svg className="steam-perfect-game-icon" viewBox="0 0 64 68" aria-hidden="true" focusable="false">
  <defs>
   <linearGradient id={blue} x2=".25" y2="1"><stop stopColor="#a8dcff"/><stop offset=".48" stopColor="#69b4e9"/><stop offset="1" stopColor="#3e87c4"/></linearGradient>
   <linearGradient id={edge} x2=".2" y2="1"><stop stopColor="#397ea6"/><stop offset="1" stopColor="#17496e"/></linearGradient>
   <linearGradient id={gold} x2=".2" y2="1"><stop stopColor="#fff092"/><stop offset=".42" stopColor="#ffd543"/><stop offset="1" stopColor="#edaa14"/></linearGradient>
  </defs>
  <path d="M13 43 7 60 18 56 23 66 31 47M33 47 41 66 46 56 57 60 51 43" fill={`url(#${blue})`} stroke={`url(#${edge})`} strokeWidth="2.5" strokeLinejoin="round"/>
  <path d="M32 2 38 8 47 5 49 14 58 16 55 25 62 32 55 39 58 48 49 50 47 59 38 56 32 62 26 56 17 59 15 50 6 48 9 39 2 32 9 25 6 16 15 14 17 5 26 8Z" transform="translate(3 1) scale(.90625 .82)" fill={`url(#${blue})`} stroke={`url(#${edge})`} strokeWidth="3" strokeLinejoin="round"/>
  <circle cx="32" cy="27" r="17.1" fill={`url(#${gold})`} stroke="#d99a15" strokeWidth="2.4"/>
  <circle cx="32" cy="27" r="14.9" fill="none" stroke="#fff0a1" strokeOpacity=".55" strokeWidth=".75"/>
 </svg>;
}

export function SteamCompletionOrnament(){
 const silver=useId(),leaf=useId();
 return <span className="steam-completion-ornament" aria-hidden="true">
  <svg className="steam-completion-laurel" viewBox="0 0 150 42" focusable="false">
   <defs><linearGradient id={silver} x2=".15" y2="1"><stop stopColor="#e5f5ff"/><stop offset=".48" stopColor="#9ac9eb"/><stop offset=".6" stopColor="#477fae"/><stop offset="1" stopColor="#b2d9f5"/></linearGradient><g id={leaf}><path d="M63 34Q28 34 13 10" fill="none" stroke="#9dc8e9" strokeWidth="1.4"/><path d="M21 20Q8 20 5 11Q17 10 21 20ZM29 26Q15 29 11 22Q23 17 29 26ZM41 31Q28 36 22 29Q33 23 41 31ZM53 34Q39 40 34 33Q44 28 53 34ZM21 19Q12 9 17 3Q27 11 21 19ZM31 26Q22 15 28 11Q36 19 31 26ZM42 31Q35 21 41 16Q49 25 42 31Z" fill={`url(#${silver})`}/></g></defs>
   <use href={'#'+leaf}/><use href={'#'+leaf} transform="translate(150 0) scale(-1 1)"/>
  </svg><SteamPerfectGameArt/>
 </span>;
}

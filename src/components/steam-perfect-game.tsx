import {useId} from 'react';

export function SteamPerfectGameArt(){
 const blue=useId(),edge=useId(),gold=useId(),ribbon=useId();
 return <svg className="steam-perfect-game-icon" viewBox="0 0 64 68" aria-hidden="true" focusable="false">
  <defs>
   <linearGradient id={blue} x1="0" y1="0" x2=".22" y2="1">
    <stop stopColor="#b9e6ff"/><stop offset=".22" stopColor="#8bcaf2"/><stop offset=".56" stopColor="#5ba5d9"/><stop offset="1" stopColor="#3476aa"/>
   </linearGradient>
   <linearGradient id={edge} x1="0" y1="0" x2=".1" y2="1">
    <stop stopColor="#5c9ec7"/><stop offset=".38" stopColor="#245d84"/><stop offset="1" stopColor="#123c5d"/>
   </linearGradient>
   <linearGradient id={ribbon} x1="0" y1="0" x2=".15" y2="1">
    <stop stopColor="#a9ddff"/><stop offset=".46" stopColor="#5ca9dc"/><stop offset="1" stopColor="#28638f"/>
   </linearGradient>
   <radialGradient id={gold} cx="31%" cy="23%" r="78%">
    <stop stopColor="#fff9a7"/><stop offset=".32" stopColor="#ffe35a"/><stop offset=".72" stopColor="#ffc20c"/><stop offset="1" stopColor="#df8700"/>
   </radialGradient>
  </defs>
  <g className="steam-medal-ribbons">
   <path d="M15 39 5 60 17 56 22 67 33 44 27 37Z M37 37 31 44 42 67 47 56 59 60 49 39Z"
    fill={'url(#'+ribbon+')'} stroke="#174d73" strokeWidth="2.2" strokeLinejoin="round"/>
   <path d="M14.8 44 9.2 55.8 17.7 52.9 21.9 61.1 28.8 45.2 25.7 41.3Z M38.3 41.3 35.2 45.2 42.1 61.1 46.3 52.9 54.8 55.8 49.2 44Z"
    fill="none" stroke="#c5eaff" strokeOpacity=".72" strokeWidth="1.05" strokeLinejoin="round"/>
   <path d="m5 60 12-4-4.2 7.7-5.2-1.4z M59 60l-12-4 4.2 7.7 5.2-1.4z"
    fill="#17496d" opacity=".8"/>
   <path d="m25.7 41.3 6.1 3.1-3.7 6.2-3.7-5.2z M38.3 41.3l-6.1 3.1 3.7 6.2 3.7-5.2z"
    fill="#1b527b" opacity=".85"/>
  </g>
  <path className="steam-medal-rosette" d="M32 1.5 38.2 8.4 47.2 4.8 49.2 14.2 58.9 16.4 55.4 25.6 62.2 32.2 55.2 38.9 58.7 48.1 49 50.3 47 59.7 38 56.1 32 63 26 56.1 17 59.7 15 50.3 5.3 48.1 8.8 38.9 1.8 32.2 8.6 25.6 5.1 16.4 14.8 14.2 16.8 4.8 25.8 8.4Z"
   fill={'url(#'+edge+')'} stroke="#123d5d" strokeWidth="1.35" strokeLinejoin="round"/>
  <path className="steam-medal-inner-rosette" d="M32 3.5 38.5 10.2 46.4 7.1 48.7 15.4 57 17.8 53.9 26 59.7 32.2 53.8 38.4 57 46.6 48.7 49 46.4 57.3 38.5 54.2 32 60.9 25.5 54.2 17.6 57.3 15.3 49 7 46.6 10.1 38.4 4.3 32.2 10.1 26 7 17.8 15.3 15.4 17.6 7.1 25.5 10.2Z"
   fill={'url(#'+blue+')'} stroke="#9ed8fa" strokeOpacity=".82" strokeWidth="1.05" strokeLinejoin="round"/>
  <path d="M32 5.6 38.1 12 45.3 9.3 47.4 16.8 54.8 18.9 52.1 26.1 57.2 32.2 52.1 38.3 54.8 45.5 47.4 47.6 45.3 55.1 38.1 52.4 32 58.8 25.9 52.4 18.7 55.1 16.6 47.6 9.2 45.5 11.9 38.3 6.8 32.2 11.9 26.1 9.2 18.9 16.6 16.8 18.7 9.3 25.9 12Z"
   fill="none" stroke="#e2f5ff" strokeOpacity=".34" strokeWidth=".75" strokeLinejoin="round"/>
  <g className="steam-medal-rim-details" fill="#d9f1ff">
   <path d="m32 6.2 1.2 2.1-1.2 1.1-1.2-1.1z M55.5 31l2.1 1.2-2.1 1.2-1.1-1.2z M32 55.1l1.2 2.1-1.2 1.1-1.2-1.1z M8.5 31l2.1 1.2-2.1 1.2-1.1-1.2z" opacity=".72"/>
   <circle cx="17.3" cy="16.8" r="1.15" opacity=".75"/><circle cx="46.7" cy="16.8" r="1.15" opacity=".75"/>
  </g>
  <circle className="steam-medal-gold-rim" cx="32" cy="27.2" r="18.1" fill="#c77c09" stroke="#f8d95b" strokeWidth="1.15"/>
  <circle cx="32" cy="27.2" r="16.2" fill={'url(#'+gold+')'} stroke="#ffe982" strokeWidth="1.25"/>
  <circle cx="32" cy="27.2" r="14.35" fill="none" stroke="#fff6a7" strokeOpacity=".58" strokeWidth=".75"/>
  <path d="M19.8 21.1Q22.2 13.9 32 12.9Q39.8 12.9 44 18.1" fill="none" stroke="#fffbd0" strokeOpacity=".75" strokeWidth="1.5" strokeLinecap="round"/>
  <path d="M19.1 29.7Q20.1 39.4 31.9 41.8" fill="none" stroke="#e58d05" strokeOpacity=".46" strokeWidth="1.05" strokeLinecap="round"/>
  <path d="m22.1 16.6 1.2 1.8-1.2 1.8-1.2-1.8z M43.1 33.1l.8 1.2-.8 1.2-.8-1.2z"
   fill="#fff9c0" opacity=".76"/>
  <path d="M32 11.2 33 13.1 32 14.1 31 13.1Z M47.5 27.2 45.5 28.2 44.5 27.2 45.5 26.2Z M32 43.2 31 41.3 32 40.3 33 41.3Z M16.5 27.2 18.5 26.2 19.5 27.2 18.5 28.2Z"
   fill="#eaf7ff" opacity=".8"/>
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

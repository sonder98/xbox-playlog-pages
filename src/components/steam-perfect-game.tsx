import {useId} from 'react';

const STEAM_PERFECT_GAME_BADGE_URL=(import.meta.env?.BASE_URL??'/xbox-playlog-pages/')+'steam-perfect-game-medal-hollow.webp';

export function SteamPerfectGameArt(){
 return <img className="steam-perfect-game-icon" src={STEAM_PERFECT_GAME_BADGE_URL} alt="" aria-hidden="true"
  width={448} height={448} loading="eager" decoding="async" draggable={false}/>;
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

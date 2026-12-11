import type {Game} from '../data';
import {isNintendoGame} from '../nintendo';
import {isPlayStationGame} from '../playstation';
import {XboxLogoMark} from './xbox-brand-mark';

export function XboxOutlineMark({className}:{className?:string}){
 return <XboxLogoMark className={className}/>;
}

export function NintendoOutlineMark({className}:{className?:string}){
 return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M8.5 2.5H7A4.5 4.5 0 0 0 2.5 7v10A4.5 4.5 0 0 0 7 21.5h1.5z"/>
  <path d="M15.5 2.5H17A4.5 4.5 0 0 1 21.5 7v10a4.5 4.5 0 0 1-4.5 4.5h-1.5z"/>
  <circle cx="6.2" cy="8.2" r="1.1"/>
  <circle cx="17.8" cy="15.8" r="1.1"/>
 </svg>;
}

export function NintendoMark(){return <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M10.7 2H8.2A6.2 6.2 0 0 0 2 8.2v7.6A6.2 6.2 0 0 0 8.2 22h2.5V2ZM8.7 4v16h-.5A4.2 4.2 0 0 1 4 15.8V8.2A4.2 4.2 0 0 1 8.2 4h.5Z"/><circle cx="6.4" cy="9.1" r="1.7"/><path fillRule="evenodd" d="M13.3 2h2.5A6.2 6.2 0 0 1 22 8.2v7.6a6.2 6.2 0 0 1-6.2 6.2h-2.5V2Zm4.2 12.1a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8Z"/></svg>;}

export function PlayStationMark({className}:{className?:string}){return <svg className={className} viewBox="0 0 150 117" fill="currentColor" aria-hidden="true"><path d="M56 1L61 1Q105 9 113 25Q121 41 113 60Q106 70 91 65V25Q90 18 84 18Q79 19 79 26V105L57 108Z M50 67L20 77Q1 83 1 89Q-1 98 18 102Q34 107 48 102L50 90L33 96Q20 98 20 91Q24 86 49 80Z M85 77Q109 69 129 76Q148 80 148 87Q148 95 119 102L86 112V99L124 87Q134 83 123 80Q117 78 85 91Z"/></svg>;}

export function PlatformTitleMark({game}:{game:Game}){
 const nintendo=isNintendoGame(game),ps=isPlayStationGame(game);
 const platform=nintendo?'nintendo':ps?'playstation':'xbox';
 const label=nintendo?'Nintendo Switch':ps?'PlayStation':'Xbox';
 return <span className="detail-platform-mark" data-platform={platform} role="img" aria-label={label}>
  {nintendo?<NintendoMark/>:ps?<PlayStationMark/>:<XboxOutlineMark/>}
 </span>;
}

export function PlatformBadge({game,solidNintendo=false}:{game:Game;solidNintendo?:boolean}){
 const nintendo=isNintendoGame(game),ps=isPlayStationGame(game);
 return <span className="platform-badge" data-platform={nintendo?'nintendo':ps?'playstation':'xbox'} role="img" aria-label={nintendo?'Nintendo Switch':ps?'PlayStation':'Xbox'}>
  {nintendo?(solidNintendo?<NintendoMark/>:<NintendoOutlineMark/>):ps?<PlayStationMark/>:<XboxOutlineMark/>}
 </span>;
}

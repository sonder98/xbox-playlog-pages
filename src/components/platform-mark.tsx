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

export function PlayStationMark({className}:{className?:string}){return <svg className={className} viewBox="0 0 150 117" fill="currentColor" aria-hidden="true"><path d="M56 1L61 1Q105 9 113 25Q121 41 113 60Q106 70 91 65V25Q90 18 84 18Q79 19 79 26V105L57 108Z M50 67L20 77Q1 83 1 89Q-1 98 18 102Q34 107 48 102L50 90L33 96Q20 98 20 91Q24 86 49 80Z M85 77Q109 69 129 76Q148 80 148 87Q148 95 119 102L86 112V99L124 87Q134 83 123 80Q117 78 85 91Z"/></svg>;}

export function PlatformBadge({game}:{game:Game}){
 const nintendo=isNintendoGame(game),ps=isPlayStationGame(game);
 return <span className="platform-badge" data-platform={nintendo?'nintendo':ps?'playstation':'xbox'} role="img" aria-label={nintendo?'Nintendo Switch':ps?'PlayStation':'Xbox'}>
  {nintendo?<NintendoOutlineMark/>:ps?<PlayStationMark/>:<XboxOutlineMark/>}
 </span>;
}

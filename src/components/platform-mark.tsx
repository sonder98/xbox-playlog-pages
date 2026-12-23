import type {Game} from '../data';
import {isNintendoGame} from '../nintendo';
import {isPlayStationGame} from '../playstation';
import {XboxLogoMark} from './xbox-brand-mark';

export function XboxOutlineMark({className}:{className?:string}){
 return <XboxLogoMark className={className}/>;
}

// Canonical filled Joy-Con artwork, shared with Overview / Monthly Played.
export function NintendoMark({className}:{className?:string}={}){return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M10.7 2H8.2A6.2 6.2 0 0 0 2 8.2v7.6A6.2 6.2 0 0 0 8.2 22h2.5V2ZM8.7 4v16h-.5A4.2 4.2 0 0 1 4 15.8V8.2A4.2 4.2 0 0 1 8.2 4h.5Z"/><circle cx="6.4" cy="9.1" r="1.7"/><path fillRule="evenodd" d="M13.3 2h2.5A6.2 6.2 0 0 1 22 8.2v7.6a6.2 6.2 0 0 1-6.2 6.2h-2.5V2Zm4.2 12.1a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8Z"/></svg>;}

export function PlayStationMark({className}:{className?:string}){return <svg className={className} viewBox="0 0 150 117" fill="currentColor" aria-hidden="true"><path d="M56 1L61 1Q105 9 113 25Q121 41 113 60Q106 70 91 65V25Q90 18 84 18Q79 19 79 26V105L57 108Z M50 67L20 77Q1 83 1 89Q-1 98 18 102Q34 107 48 102L50 90L33 96Q20 98 20 91Q24 86 49 80Z M85 77Q109 69 129 76Q148 80 148 87Q148 95 119 102L86 112V99L124 87Q134 83 123 80Q117 78 85 91Z"/></svg>;}

export function SteamMark({className}:{className?:string}={}){
 return <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11.98 0C5.68 0 .51 4.86.02 11.04l6.44 2.66a3.4 3.4 0 0 1 1.92-.58l2.86-4.15v-.06a4.52 4.52 0 1 1 4.52 4.52h-.1l-4.09 2.92a3.4 3.4 0 0 1-6.6 1.08L.36 15.53A12 12 0 1 0 11.98 0ZM7.67 18.42l-1.48-.61a2.55 2.55 0 0 0 4.58-.43 2.54 2.54 0 0 0-1.44-3.3l1.53.63a1.99 1.99 0 1 1-1.53 3.68l-1.66-.68Zm8.1-6.49a3.02 3.02 0 1 0 0-6.04 3.02 3.02 0 0 0 0 6.04Zm0-1a2.02 2.02 0 1 1 0-4.04 2.02 2.02 0 0 1 0 4.04Z"/></svg>;
}
export function PlatformTitleMark({game}:{game:Game}){
 if(game.platform==='steam'||game.id.startsWith('steam:'))return <span className="detail-platform-mark" data-platform="steam" role="img" aria-label="Steam"><SteamMark/></span>;
 const nintendo=isNintendoGame(game),ps=isPlayStationGame(game);
 const platform=nintendo?'nintendo':ps?'playstation':'xbox';
 const label=nintendo?'Nintendo Switch':ps?'PlayStation':'Xbox';
 return <span className="detail-platform-mark" data-platform={platform} role="img" aria-label={label}>
  {nintendo?<NintendoMark/>:ps?<PlayStationMark/>:<XboxOutlineMark/>}
 </span>;
}

export function PlatformBadge({game}:{game:Game}){
 const nintendo=isNintendoGame(game),ps=isPlayStationGame(game),steam=game.platform==='steam'||game.id.startsWith('steam:');
 return <span className="platform-badge" data-platform={steam?'steam':nintendo?'nintendo':ps?'playstation':'xbox'} role="img" aria-label={steam?'Steam':nintendo?'Nintendo Switch':ps?'PlayStation':'Xbox'}>
  {steam?<SteamMark/>:nintendo?<NintendoMark/>:ps?<PlayStationMark/>:<XboxOutlineMark/>}
 </span>;
}

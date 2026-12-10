import type {Game} from '../data';
import {isNintendoGame} from '../nintendo';
import {XboxLogoMark} from './xbox-brand-mark';
import {isPlayStationGame} from '../playstation';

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

export function PlayStationOutlineMark({className}:{className?:string}){
 return <span className={'playstation-wordmark'+(className?' '+className:'')} aria-hidden="true">PS</span>;
}

export function PlatformBadge({game}:{game:Game}){
 const nintendo=isNintendoGame(game),playstation=isPlayStationGame(game);
 return <span className="platform-badge" data-platform={nintendo?'nintendo':playstation?'playstation':'xbox'} role="img" aria-label={nintendo?'Nintendo Switch':playstation?'PlayStation':'Xbox'}>
  {nintendo?<NintendoOutlineMark/>:playstation?<PlayStationOutlineMark/>:<XboxOutlineMark/>}
 </span>;
}

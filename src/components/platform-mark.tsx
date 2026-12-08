import type {Game} from '../data';
import {isNintendoGame} from '../nintendo';

export function XboxOutlineMark({className}:{className?:string}){
 return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <circle cx="12" cy="12" r="10.5"/>
  <path d="M4.65 4.5C6.9 4.1 9.6 6.5 12 9.4C15.7 13.8 18.4 17.8 18.9 19.9M19.35 4.5C17.1 4.1 14.4 6.5 12 9.4C8.3 13.8 5.6 17.8 5.1 19.9M7.15 2.7Q9.6 2.7 12 5.05Q14.4 2.7 16.85 2.7"/>
 </svg>;
}

export function NintendoOutlineMark({className}:{className?:string}){
 return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M8.5 2.5H7A4.5 4.5 0 0 0 2.5 7v10A4.5 4.5 0 0 0 7 21.5h1.5z"/>
  <path d="M15.5 2.5H17A4.5 4.5 0 0 1 21.5 7v10a4.5 4.5 0 0 1-4.5 4.5h-1.5z"/>
  <circle cx="6.2" cy="8.2" r="1.1"/>
  <circle cx="17.8" cy="15.8" r="1.1"/>
 </svg>;
}

export function PlatformBadge({game}:{game:Game}){
 const nintendo=isNintendoGame(game);
 return <span className="platform-badge" data-platform={nintendo?'nintendo':'xbox'} role="img" aria-label={nintendo?'Nintendo Switch':'Xbox'}>
  {nintendo?<NintendoOutlineMark/>:<XboxOutlineMark/>}
 </span>;
}

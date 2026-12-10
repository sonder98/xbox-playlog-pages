import {useId} from 'react';
import type {TrophyType} from '../playstation';
const names={bronze:'铜杯',silver:'银杯',gold:'金杯',platinum:'白金杯'};
export function PlayStationTrophy({type}:{type?:TrophyType}){
 if(!type)return null;
 return <img className="ps-trophy" src={import.meta.env.BASE_URL+'ps-trophy-'+type+'-hd.png'} alt={names[type]} draggable={false}/>;
}
export function PlayStationLaurel({apex=false}:{apex?:boolean}){
 const id=useId(),leaf=useId();
 return <span className="ps-completion-ornament" aria-hidden="true">
 <svg viewBox="0 0 150 42"><defs><linearGradient id={id} x1="0" y1="0" x2=".2" y2="1"><stop stopColor="#f3fbff"/><stop offset=".48" stopColor="#b9d9ef"/><stop offset=".65" stopColor="#607e9e"/><stop offset="1" stopColor="#d8ebf9"/></linearGradient><g id={leaf}><path d="M65 34Q26 34 12 8" stroke={apex?'#dce9f4':'#abc9e4'} strokeWidth="1.4" fill="none"/><path d="M20 19Q8 19 5 10Q17 9 20 19ZM28 26Q14 29 10 21Q22 16 28 26ZM40 31Q26 36 21 28Q32 23 40 31ZM52 34Q37 40 33 33Q44 27 52 34ZM20 19Q12 8 17 2Q26 11 20 19ZM30 26Q22 15 28 10Q36 18 30 26ZM42 31Q35 20 41 15Q49 23 42 31Z" fill={'url(#'+id+')'}/></g></defs><use href={'#'+leaf}/><use href={'#'+leaf} transform="translate(150 0) scale(-1 1)"/></svg>
 <PlayStationTrophy type="platinum"/></span>;
}

import {scoreTitle,uniqueScoreMatch} from '../src/score-title.ts';
export type SteamItem={id:number;name:string;type?:string};
export type SteamDetails={type?:string;name?:string;platforms?:{windows?:boolean};metacritic?:{score?:number;url?:string}};
export const keyName=scoreTitle;
export function chooseSteam(title:string,items:SteamItem[]){
 const opts=items.filter(c=>Number.isSafeInteger(c.id)&&c.id>0&&(c.type==='app'||c.type==='game'||!c.type));
 return uniqueScoreMatch(title,opts,c=>c.name)?.id??null;
}
export function pcScore(data:SteamDetails|null,title:string):number|null{
 if(!data||data.type!=='game'||data.platforms?.windows!==true||keyName(data.name||'')!==keyName(title))return null;
 const score=data.metacritic?.score;
 return typeof score==='number'&&Number.isInteger(score)&&score>=0&&score<=100?score:null;
}

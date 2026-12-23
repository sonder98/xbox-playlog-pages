import type {Game} from './data.ts';
import {completion} from './completion.ts';
import {isNintendoGame} from './nintendo.ts';
import {isPlayStationGame} from './playstation.ts';
export type OverviewPlatform='xbox'|'nintendo'|'playstation'|'steam';
export function platformOverview(games:Game[]){
 const rows=(['xbox','nintendo','playstation','steam'] as const).map(platform=>({platform,games:0,minutes:0,known:0,earned:0,honors:0}));
 for(const g of games){
  const platform=isNintendoGame(g)?'nintendo':isPlayStationGame(g)?'playstation':g.platform==='steam'||g.id.startsWith('steam:')?'steam':'xbox';
  const row=rows.find(value=>value.platform===platform)!;
  row.games++;
  if(g.minutes!==null){row.minutes+=g.minutes;row.known++;}
  if(row.platform!=='nintendo'){row.earned+=g.earned;row.honors+=Number(platform==='steam'?completion(g).full:completion(g).mythic);}
 }
 return {rows,minutes:rows.reduce((s,r)=>s+r.minutes,0),known:rows.reduce((s,r)=>s+r.known,0),games:games.length};
}

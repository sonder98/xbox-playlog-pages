import type {Game} from './data.ts';
import {completion} from './completion.ts';
import {isNintendoGame} from './nintendo.ts';
import {isPlayStationGame} from './playstation.ts';
export type OverviewPlatform='xbox'|'nintendo'|'playstation';
export function platformOverview(games:Game[]){
 const rows=(['xbox','nintendo','playstation'] as const).map(platform=>({platform,games:0,minutes:0,known:0,earned:0,honors:0}));
 for(const g of games){
  const row=rows[isNintendoGame(g)?1:isPlayStationGame(g)?2:0];
  row.games++;
  if(g.minutes!==null){row.minutes+=g.minutes;row.known++;}
  if(row.platform!=='nintendo'){row.earned+=g.earned;row.honors+=Number(completion(g).mythic);}
 }
 return {rows,minutes:rows.reduce((s,r)=>s+r.minutes,0),known:rows.reduce((s,r)=>s+r.known,0),games:games.length};
}

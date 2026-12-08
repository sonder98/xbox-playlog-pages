import {heatLevel,type Activity} from './achievement-activity.ts';
import {isNintendoId} from './nintendo.ts';
import type {DailyPlaytimeLedger} from './playtime-ledger.ts';

export const COMBINED_HEATMAP_SINCE='2026-11-07';
export const HEATMAP_PLAYTIME_WEIGHT=0.7;
export const HEATMAP_ACHIEVEMENT_WEIGHT=0.3;

export type HeatmapIntensitySource='legacy'|'achievement-only'|'combined'|'playtime-only'|'nintendo';
export type HeatmapDayIntensity={
 level:number;
 score:number|null;
 minutes:number|null;
 source:HeatmapIntensitySource;
};

/** Sum only positive, actually credited daily increments across every game.
 * An absent/empty day is unknown, not proof of zero playtime. */
export function dailyTotalPlaytimeMinutes(ledger:DailyPlaytimeLedger|null|undefined,day:string):number|null{
 const games=ledger?.days?.[day];
 if(!games||typeof games!=='object'||Array.isArray(games))return null;
 let total=0;
 for(const value of Object.values(games)){
  if(Number.isSafeInteger(value)&&value>0)total+=value;
 }
 return total>0?total:null;
}

function scoreLevel(score:number):number{
 if(!Number.isFinite(score)||score<=0)return 0;
 if(score<0.25)return 1;
 if(score<0.5)return 2;
 if(score<0.75)return 3;
 return 4;
}

/** Build one consistent scale across the complete history, not separately per month.
 * Days before Nov 7 retain the original achievement-only levels. From Nov 7,
 * days with measured playtime use 70% normalized daily minutes + 30% normalized
 * unlock count. Missing duration remains unknown and falls back to achievements. */
export function buildHeatmapIntensities(activity:Activity,ledger:DailyPlaytimeLedger|null|undefined):Map<string,HeatmapDayIntensity>{
 const dates=new Set<string>([
  ...activity.byDay.keys(),
  ...Object.keys(ledger?.days||{})
 ]);
 const rows=[...dates].filter(day=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&day<=activity.today)
  .map(day=>({
   day,
   count:activity.byDay.get(day)?.events.length||0,
   minutes:dailyTotalPlaytimeMinutes(ledger,day),
   nintendoMinutes:Object.entries(ledger?.days?.[day]||{}).filter(([id,n])=>isNintendoId(id)&&Number.isSafeInteger(n)&&n>0).reduce((sum,[,n])=>sum+n,0)
  }));
 const combined=rows.filter(row=>row.day>=COMBINED_HEATMAP_SINCE);
 const maxMinutes=Math.max(0,...combined.map(row=>row.minutes??0));
 const maxAchievements=Math.max(0,...combined.map(row=>row.count));
 const maxNintendo=Math.max(0,...rows.map(row=>row.nintendoMinutes));
 const result=new Map<string,HeatmapDayIntensity>();
 for(const row of rows){
  if(row.nintendoMinutes>0&&row.count===0&&row.minutes===row.nintendoMinutes){const score=row.nintendoMinutes/maxNintendo;result.set(row.day,{level:scoreLevel(score),score,minutes:row.minutes,source:'nintendo'});continue;}
  if(row.day<COMBINED_HEATMAP_SINCE){
   if(row.nintendoMinutes>0){const score=row.nintendoMinutes/maxNintendo;result.set(row.day,{level:Math.max(heatLevel(row.count),scoreLevel(score)),score,minutes:row.nintendoMinutes,source:'combined'});continue;}
   result.set(row.day,{level:heatLevel(row.count),score:null,minutes:null,source:'legacy'});
   continue;
  }
  if(row.minutes===null||maxMinutes<=0){
   result.set(row.day,{level:heatLevel(row.count),score:null,minutes:null,source:'achievement-only'});
   continue;
  }
  const timeScore=Math.min(1,row.minutes/maxMinutes);
  if(maxAchievements<=0){
   result.set(row.day,{level:scoreLevel(timeScore),score:timeScore,minutes:row.minutes,source:'playtime-only'});
   continue;
  }
  const achievementScore=Math.min(1,row.count/maxAchievements);
  const score=HEATMAP_PLAYTIME_WEIGHT*timeScore+HEATMAP_ACHIEVEMENT_WEIGHT*achievementScore;
  result.set(row.day,{level:scoreLevel(score),score,minutes:row.minutes,source:'combined'});
 }
 return result;
}

/** Empty calendar dates have no map entry; preserve the original count behavior. */
export function heatmapDayIntensity(day:string,count:number,intensities:ReadonlyMap<string,HeatmapDayIntensity>):HeatmapDayIntensity{
 return intensities.get(day)||{
  level:heatLevel(count),score:null,minutes:null,
  source:day<COMBINED_HEATMAP_SINCE?'legacy':'achievement-only'
 };
}

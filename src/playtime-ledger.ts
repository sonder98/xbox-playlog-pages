/** Privacy-preserving daily playtime sampling. This lives INSIDE the encrypted vault.
 * Xbox MinutesPlayed is cumulative, not a timestamped per-session play log.
 * Each positive difference is assigned to the PREVIOUS sample's calendar
 * day in Asia/Shanghai, including intervals crossing midnight. This is
 * a deliberate estimate, not a Microsoft per-day activity record. */
export const PLAYTIME_TIME_ZONE='Asia/Shanghai' as const;
export const PLAYTIME_SINCE='2026-11-01';
export type PlaytimeSample={id:string;minutes:number;at:string};
export type DailyPlaytimeLedger={
 version:1;timeZone:typeof PLAYTIME_TIME_ZONE;since:typeof PLAYTIME_SINCE;
 latest:Record<string,{at:string;minutes:number;creditedMinutes?:number}>;
 days:Record<string,Record<string,number>>;
 crossDay:Record<string,Record<string,number>>;
 corrections:Record<string,number>;
};
const key=(date:string,id:string)=>date+'|'+id;
export function shanghaiDate(at:string):string{
 const time=Date.parse(at);
 if(!Number.isFinite(time))throw Error('游玩时长采样时间无效。');
 return new Date(time+8*3600_000).toISOString().slice(0,10);
}
/** The start time of the Xbox scan; these windows receive a full stats sweep.
 * 23:40–23:59 and 00:00–00:12 (Asia/Shanghai). */
export function boundaryPlaytimeSweep(at:string):boolean{
 const time=Date.parse(at);
 if(!Number.isFinite(time))return false;
 const hhmm=new Date(time+8*3600_000).toISOString().slice(11,16);
 return hhmm>='23:40'||hhmm<='00:12';
}
export function emptyPlaytimeLedger():DailyPlaytimeLedger{
 return {version:1,timeZone:PLAYTIME_TIME_ZONE,since:PLAYTIME_SINCE,
  latest:Object.create(null),days:Object.create(null),crossDay:Object.create(null),corrections:Object.create(null)};
}
function validLedger(value:unknown):value is DailyPlaytimeLedger{
 const d=value as DailyPlaytimeLedger;
 return !!d&&d.version===1&&d.timeZone===PLAYTIME_TIME_ZONE&&d.since===PLAYTIME_SINCE
  &&!!d.latest&&typeof d.latest==='object'&&!Array.isArray(d.latest)
  &&!!d.days&&typeof d.days==='object'&&!Array.isArray(d.days)
  &&!!d.crossDay&&typeof d.crossDay==='object'&&!Array.isArray(d.crossDay)
  &&!!d.corrections&&typeof d.corrections==='object'&&!Array.isArray(d.corrections);
}
export function appendPlaytimeSamples(existing:unknown,samples:PlaytimeSample[]):DailyPlaytimeLedger{
 if(existing!==undefined&&!validLedger(existing))throw Error('加密历史中的每日游玩时长账本格式无效，已停止覆盖。');
 const ledger:DailyPlaytimeLedger=existing?structuredClone(existing as DailyPlaytimeLedger):emptyPlaytimeLedger();
 // Migrate any cross-day minutes already stored by the previous algorithm.
 // Clearing the legacy buckets makes the migration idempotent.
 for(const [interval,gameTotals] of Object.entries(ledger.crossDay)){
  const previousDate=interval.split('..')[0];
  if(!/^\d{4}-\d{2}-\d{2}$/.test(previousDate))continue;
  const daily=ledger.days[previousDate]??={};
  for(const [id,minutes] of Object.entries(gameTotals)){
   if(Number.isSafeInteger(minutes)&&minutes>0)daily[id]=(daily[id]??0)+minutes;
  }
  delete ledger.crossDay[interval];
 }
 for(const sample of samples){
  const {id,minutes,at}=sample;
  if(!/^\d{1,15}$/.test(id)||!Number.isSafeInteger(minutes)||minutes<0)continue;
  const date=shanghaiDate(at),ms=Date.parse(at);
  if(date<PLAYTIME_SINCE)continue;
  const previous=ledger.latest[id];
  if(previous&&ms<=Date.parse(previous.at))continue;
  const highWater=previous?Math.max(previous.minutes,previous.creditedMinutes??previous.minutes):minutes;
  if(previous){
   const delta=minutes-highWater;
   if(delta>0){
    const oldDate=shanghaiDate(previous.at);
    const target=ledger.days[oldDate]??={};
    target[id]=(target[id]??0)+delta;
   }
   if(minutes<previous.minutes)ledger.corrections[key(date,id)]=(ledger.corrections[key(date,id)]??0)+1;
  }
  // Record the actual observation, but never count recovery to an already credited value.
  ledger.latest[id]={minutes,at:new Date(ms).toISOString(),...(minutes<highWater?{creditedMinutes:highWater}:{})};
  ledger.days[date]??={};
 }
 return ledger;
}

/** Earliest calendar day on which this game has a recorded positive playtime increase.
 * The ledger begins at PLAYTIME_SINCE; this is a first *recorded* play day,
 * not proof of the game's lifetime first session if it was played earlier. */
function* recordedPlayBuckets(ledger:DailyPlaytimeLedger){
 for(const [day,games] of Object.entries(ledger.days||{}))yield [day,games] as const;
 for(const [interval,games] of Object.entries(ledger.crossDay||{}))yield [interval.split('..')[0],games] as const;
}
const validRecordedDay=(day:string,ledger:DailyPlaytimeLedger)=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&day>=ledger.since;
const positiveMinutes=(minutes:unknown)=>Number.isSafeInteger(minutes)&&Number(minutes)>0;
export function firstRecordedPlayDate(ledger:DailyPlaytimeLedger|null|undefined,id:string):string|null{
 if(!ledger||!/^\d{1,15}$/.test(id))return null;
 let earliest:string|null=null;
 for(const [day,games] of recordedPlayBuckets(ledger)){
  if(validRecordedDay(day,ledger)&&positiveMinutes(games?.[id])&&(!earliest||day<earliest))earliest=day;
 }
 return earliest;
}
/** Same first-recorded-play rule, indexed in one pass for a library view. */
export function firstRecordedPlayDates(ledger:DailyPlaytimeLedger|null|undefined):Map<string,string>{
 const dates=new Map<string,string>();
 if(!ledger)return dates;
 for(const [day,games] of recordedPlayBuckets(ledger)){
  if(!validRecordedDay(day,ledger))continue;
  for(const [id,minutes] of Object.entries(games||{})){
   if(!/^\d{1,15}$/.test(id)||!positiveMinutes(minutes))continue;
   const prior=dates.get(id);if(!prior||day<prior)dates.set(id,day);
  }
 }
 return dates;
}

/** A missing measured increase is unknown, not zero minutes of playtime. */
export function dailyGameMinutes(ledger:DailyPlaytimeLedger|null|undefined,day:string,id:string):number|null{
 const value=ledger?.days[day]?.[id];
 return typeof value==='number'&&Number.isFinite(value)?value:null;
}

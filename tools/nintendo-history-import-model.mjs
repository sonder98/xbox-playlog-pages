import {START_DATE} from './nintendo-sync-state.mjs';
const isDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const positive=n=>Number.isSafeInteger(n)&&n>0&&n<=1440;
const key=(id,date)=>id+'\0'+date;
/** Strip only branding, accents, and punctuation; no fuzzy matches. */
export function historicalTitleKey(value){
 return String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[™®]/g,'').replace(/\b(?:tm|r)\b(?=[\s:])/gi,'').replace(/(?:\s*[-–—:（(]?\s*Nintendo\s+Switch\s+2\s+Edition[）)]?)$/i,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
}
export function importNintendoHistory(state,input,{batchId,now=new Date()}={}){
 if(!state||state.schemaVersion!==1||!Array.isArray(state.games)||!Array.isArray(state.dailyLedger)||!Array.isArray(state.dailyCoverageDates))throw Error('Nintendo checkpoint invalid.');
 if(!input||input.schemaVersion!==1||input.source!=='video-history'||!Array.isArray(input.days)||!input.days.length||input.days.length>3660)throw Error('Historical import format invalid.');
 if(!/^[a-f0-9]{64}$/.test(batchId||''))throw Error('Historical import ID invalid.');
 if(state.historyImports?.includes(batchId))return {state,added:0,skipped:0,approximate:0,alreadyImported:true};
 const lookup=new Map();
 for(const g of state.games){const k=historicalTitleKey(g.titleName);const values=lookup.get(k)||[];values.push(g);lookup.set(k,values);}
 const ledger=new Map(state.dailyLedger.map(e=>[key(e.gameId,e.date),e]));
 const coverage=new Set(state.dailyCoverageDates),seenDays=new Set();
 const today=now.toISOString().slice(0,10);
 let added=0,skipped=0,approximate=0,sourceMinutes=0;
 for(const d of input.days){
  if(!isDay(d?.date)||d.date<START_DATE||d.date>today||seenDays.has(d.date)||!positive(d.totalMinutes)||!Array.isArray(d.games)||!d.games.length||d.games.length>20)throw Error('Historical date or total invalid.');
  seenDays.add(d.date);
  const seenGames=new Set();
  let sum=0;
  for(const row of d.games){
   if(typeof row?.title!=='string'||!positive(row.minutes))throw Error('Historical game duration invalid.');
   const matches=lookup.get(historicalTitleKey(row.title))||[];
   if(matches.length!==1)throw Error('Historical title match missing or ambiguous; checkpoint retained.');
   const gameId=matches[0].gameId;
   if(seenGames.has(gameId))throw Error('Historical duplicate game on same date.');
   seenGames.add(gameId);sum+=row.minutes;
   const id=key(gameId,d.date);
   if(ledger.has(id)){skipped++;continue;}
   const entry={gameId,date:d.date,minutes:row.minutes,source:'video-history',...(row.approximate===true?{approximate:true,displayedHours:String(row.displayedHours),sourceDayTotalMinutes:d.totalMinutes}:{})};
   ledger.set(id,entry);added++;if(row.approximate===true)approximate++;
  }
  if(sum!==d.totalMinutes)throw Error('Historical per-title sum differs from daily total.');
  sourceMinutes+=sum;coverage.add(d.date);
 }
 const dailyLedger=[...ledger.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId));
 const perGame=new Map();
 for(const {gameId,date,minutes,source,approximate} of dailyLedger){
  if(!perGame.has(gameId))perGame.set(gameId,[]);
  perGame.get(gameId).push({date,minutes,...(source==='video-history'?{source}:{}),...(approximate===true?{approximate:true}:{})});
 }
 const games=state.games.map(g=>{const dailyActivity=perGame.get(g.gameId)||[];return {...g,dailyActivity,dailyRecordedMinutes:dailyActivity.reduce((sum,d)=>sum+d.minutes,0)};});
 return {state:{...state,fetchedAt:now.toISOString(),games,dailyLedger,dailyCoverageDates:[...coverage].sort(),historyImports:[...new Set([...(state.historyImports||[]),batchId])]},added,skipped,approximate,sourceMinutes,days:input.days.length,alreadyImported:false};
}

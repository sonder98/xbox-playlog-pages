import { buildNintendoLibrary } from './nintendo-library-model.mjs';
export const START_DATE='2026-01-01';
const dateKey=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const minutes=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
export function mergeNintendoState(previous,history,{subject=null,now=new Date()}={}){
  if(previous&&(previous.schemaVersion!==1||!Array.isArray(previous.games)||!Array.isArray(previous.dailyCoverageDates)||!Array.isArray(previous.dailyLedger)))throw Error('Nintendo checkpoint schema invalid.');
  if(previous?.subject&&subject&&previous.subject!==subject)throw Error('Nintendo account differs from existing checkpoint.');
  if(!Array.isArray(history?.playHistories)||!Array.isArray(history?.recentPlayHistories))throw Error('Nintendo play history schema changed.');
  const library=buildNintendoLibrary(history);
  if(!library.games.length||library.diagnostics.missingTitleIdRows||library.games.some(g=>!minutes(g.totalPlayedMinutes)||!g.titleName))throw Error('Nintendo game inventory incomplete; checkpoint retained.');
  // The account has only demonstrated a single row per title, not independent
  // duplicate cross-system counters. Stop rather than guessing on that new shape.
  if(library.diagnostics.multiSystemTitleIdCount)throw Error('Ambiguous Nintendo cross-system totals; checkpoint retained.');
  const today=now.toISOString().slice(0,10);
  const inRange=d=>dateKey(d)&&d>=START_DATE&&d<=today;
  const coverage=new Set((previous?.dailyCoverageDates||[]).filter(inRange));
  for(const day of library.dailyCoverageDates)if(inRange(day))coverage.add(day);
  const ledger=new Map();
  for(const entry of previous?.dailyLedger||[]){
    if(!entry||typeof entry.gameId!=='string'||!inRange(entry.date)||!minutes(entry.minutes))throw Error('Nintendo checkpoint ledger invalid.');
    ledger.set(entry.gameId+'\0'+entry.date,entry);
  }
  // Each reported daily total is a snapshot, not a new session. Replace the
  // overlapping value, and never discard a day simply because it rolls out.
  for(const game of library.games)for(const entry of game.dailyActivity){
    if(inRange(entry.date)&&minutes(entry.minutes))ledger.set(game.gameId+'\0'+entry.date,{gameId:game.gameId,date:entry.date,minutes:entry.minutes});
  }
  const dailyLedger=[...ledger.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId));
  const perGame=new Map();
  for(const {gameId,date,minutes,source,approximate} of dailyLedger){
    if(!perGame.has(gameId))perGame.set(gameId,[]);
    perGame.get(gameId).push({date,minutes,...(source==='video-history'?{source}:{}),...(approximate===true?{approximate:true}:{})});
  }
  const games=library.games.map(g=>{const dailyActivity=perGame.get(g.gameId)||[];return {...g,dailyActivity,dailyRecordedMinutes:dailyActivity.reduce((s,x)=>s+x.minutes,0)};});
  return {schemaVersion:1,platform:'Nintendo Switch',subject:subject||previous?.subject||null,fetchedAt:now.toISOString(),games,dailyCoverageDates:[...coverage].sort(),dailyLedger,...(Array.isArray(previous?.historyImports)?{historyImports:previous.historyImports}:{})};
}

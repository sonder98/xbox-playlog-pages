import test from 'node:test';
import assert from 'node:assert/strict';
import {importNintendoHistory,historicalTitleKey} from '../tools/nintendo-history-import-model.mjs';
import {mergeNintendoState} from '../tools/nintendo-sync-state.mjs';
const now=new Date('2026-12-08T12:00:00Z'),batchId='a'.repeat(64);
const game={titleId:'fixture',titleName:'Test Game – Nintendo Switch™ 2 Edition',platform:'BEE',totalPlayedMinutes:10000,firstPlayedAt:'2025-01-01T00:00:00Z',lastPlayedAt:'2026-12-02T00:00:00Z'};
const history=(days=[])=>({playHistories:[game],recentPlayHistories:days});
const day=(date,minutes)=>({playedDate:date,dailyPlayHistories:[{titleId:'fixture',platform:'BEE',totalPlayedMinutes:minutes}]});
const source={schemaVersion:1,source:'video-history',days:[{date:'2026-01-02',totalMinutes:23,games:[{title:'Test Game',minutes:23,approximate:true,displayedHours:'0.4'}]},{date:'2026-12-02',totalMinutes:40,games:[{title:'Test Game',minutes:40}]}]};
test('match exact canonical names despite edition and trademark punctuation',()=>{
 assert.equal(historicalTitleKey(game.titleName),historicalTitleKey('Test Game'));
 assert.notEqual(historicalTitleKey('Test Game 2'),historicalTitleKey('Test Game'));
});
test('backfill is idempotent, official data wins and older history persists after the rolling window',()=>{
 const initial=mergeNintendoState(null,history([day('2026-12-02',45)]),{now});
 const imported=importNintendoHistory(initial,source,{batchId,now});
 assert.equal(imported.added,1);assert.equal(imported.skipped,1);
 assert.equal(imported.state.games[0].totalPlayedMinutes,10000);
 assert.equal(imported.state.games[0].dailyActivity[0].approximate,true);
 assert.equal(imported.state.games[0].dailyActivity[1].minutes,45);
 assert.equal(importNintendoHistory(imported.state,source,{batchId,now}).alreadyImported,true);
 const next=mergeNintendoState(imported.state,history([day('2026-12-03',60)]),{now});
 assert.equal(next.dailyLedger.length,3);assert.equal(next.games[0].dailyActivity[0].approximate,true);assert.deepEqual(next.historyImports,[batchId]);
 const official=mergeNintendoState(next,history([day('2026-01-02',24)]),{now});
 assert.deepEqual(official.games[0].dailyActivity[0],{date:'2026-01-02',minutes:24});
});
test('unknown or ambiguous games and inconsistent daily totals cannot replace the checkpoint',()=>{
 const initial=mergeNintendoState(null,history(),{now});
 assert.throws(()=>importNintendoHistory(initial,{...source,days:[{...source.days[0],totalMinutes:24}]},{batchId,now}),/sum/);
 assert.throws(()=>importNintendoHistory(initial,{...source,days:[{...source.days[0],games:[{title:'Other',minutes:23}]}]},{batchId,now}),/missing or ambiguous/);
 assert.throws(()=>importNintendoHistory({...initial,games:[...initial.games,{...initial.games[0],gameId:'another'}]},source,{batchId,now}),/missing or ambiguous/);
 assert.equal(initial.dailyLedger.length,0);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendPlaytimeSamples,boundaryPlaytimeSweep,emptyPlaytimeLedger,recoverInitialPlaytime,dailyGameMinutes,firstRecordedPlayDate,shanghaiDate,PLAYTIME_SINCE} from '../src/playtime-ledger.ts';
import {compactPayload,expandPayload} from '../src/record-payload.ts';

const first='2026-11-01T11:03:00.000Z'; // 19:03 Beijing time
const next='2026-11-01T11:33:00.000Z';
test('Beijing calendar date starts on November 1 2026 and daylight UTC offsets do not shift it',()=>{
 assert.equal(PLAYTIME_SINCE,'2026-11-01');
 assert.equal(shanghaiDate('2026-10-31T16:00:00Z'),'2026-11-01');
 assert.equal(shanghaiDate('2026-11-01T15:59:59Z'),'2026-11-01');
 assert.equal(shanghaiDate('2026-11-01T16:00:00Z'),'2026-11-02');
 assert.equal(boundaryPlaytimeSweep('2026-11-01T15:42:00Z'),true);
 assert.equal(boundaryPlaytimeSweep('2026-11-01T16:02:00Z'),true);
 assert.equal(boundaryPlaytimeSweep('2026-11-01T16:17:00Z'),false);
 assert.equal(boundaryPlaytimeSweep('2026-11-01T15:17:00Z'),false);
});
test('one game can gain minutes on a day without losing per-game identity',()=>{
 const a=appendPlaytimeSamples(undefined,[{id:'10',minutes:123,at:first},{id:'11',minutes:500,at:first}]);
 assert.deepEqual(a.days['2026-11-01'],{});
 const b=appendPlaytimeSamples(a,[{id:'10',minutes:141,at:next},{id:'11',minutes:505,at:next}]);
 assert.equal(b.days['2026-11-01']['10'],18);
 assert.equal(b.days['2026-11-01']['11'],5);
 assert.equal(b.latest['10'].minutes,141);
 assert.equal(b.timeZone,'Asia/Shanghai');
});
test('cross-midnight gains are assigned to the PREVIOUS Beijing date',()=>{
 let a=appendPlaytimeSamples(undefined,[{id:'10',minutes:400,at:'2026-11-01T15:51:00Z'}]);
 a=appendPlaytimeSamples(a,[{id:'10',minutes:435,at:'2026-11-01T16:13:00Z'}]);
 assert.equal(a.days['2026-11-02']['10'],undefined);
 assert.equal(a.days['2026-11-01']['10'],35);
 assert.deepEqual(a.crossDay,{});
 assert.equal(dailyGameMinutes(a,'2026-11-01','10'),35);
 assert.equal(dailyGameMinutes(a,'2026-11-02','10'),null);
 a=appendPlaytimeSamples(a,[{id:'10',minutes:441,at:'2026-11-01T16:50:00Z'}]);
 assert.equal(a.days['2026-11-02']['10'],6);
});
test('duplicate replay, stale time, zero, corrections, unmeasured values do not fabricate playtime',()=>{
 const zero=appendPlaytimeSamples(undefined,[{id:'20',minutes:0,at:first}]);
 const a=appendPlaytimeSamples(zero,[
  {id:'20',minutes:0,at:next},
  {id:'20',minutes:-1,at:next},
  {id:'20',minutes:99,at:first}
 ]);
 assert.equal(a.latest['20'].minutes,0);
 assert.deepEqual(a.days['2026-11-01'],{});
 const b=appendPlaytimeSamples(a,[{id:'20',minutes:88,at:'2026-11-01T12:00:00Z'}]);
 const c=appendPlaytimeSamples(b,[{id:'20',minutes:1,at:'2026-11-01T12:30:00Z'}]);
 assert.equal(c.corrections['2026-11-01|20'],1);
 assert.equal(c.days['2026-11-01']['20'],88);
 assert.equal(emptyPlaytimeLedger().version,1);
});
test('old vault snapshots remain compatible, while entire daily ledger survives compaction',()=>{
 const value={records:[{id:'a',games:[{id:'10',minutes:200,achievements:[{id:'ach'}]}]}],
  playtimeLedger:appendPlaytimeSamples(undefined,[{id:'10',minutes:100,at:first},{id:'10',minutes:120,at:next}])};
 assert.deepEqual(expandPayload(compactPayload(value)),value);
 assert.throws(()=>appendPlaytimeSamples({version:8},[]),/账本格式无效/);
 assert.deepEqual(expandPayload(compactPayload({records:[]})),{records:[]});
});

test('legacy cross-day increments migrate once to earlier date, never double count',()=>{
 const base=appendPlaytimeSamples(undefined,[{id:'10',minutes:100,at:'2026-11-01T15:51:00Z'}]);
 base.crossDay['2026-11-01..2026-11-02']={'10':24};
 const updated=appendPlaytimeSamples(base,[{id:'10',minutes:140,at:'2026-11-01T16:13:00Z'}]);
 assert.equal(updated.days['2026-11-01']['10'],64);
 assert.deepEqual(updated.crossDay,{});
 assert.equal(appendPlaytimeSamples(updated,[]).days['2026-11-01']['10'],64);
});
test('multi-day unsampled differences are assigned to the earlier observed day',()=>{
 const base=appendPlaytimeSamples(undefined,[{id:'11',minutes:300,at:'2026-11-01T08:00:00Z'}]);
 const next=appendPlaytimeSamples(base,[{id:'11',minutes:345,at:'2026-11-03T08:00:00Z'}]);
 assert.equal(dailyGameMinutes(next,'2026-11-01','11'),45);
 assert.equal(dailyGameMinutes(next,'2026-11-03','11'),null);
});

test('first recorded play day is the earliest positive daily increase, including legacy cross-day data',()=>{
 const ledger=emptyPlaytimeLedger();
 ledger.days['2026-11-03']={'10':15};
 ledger.days['2026-11-01']={'10':8,'11':12};
 ledger.crossDay['2026-11-02..2026-11-03']={'10':7};
 assert.equal(firstRecordedPlayDate(ledger,'10'),'2026-11-01');
 assert.equal(firstRecordedPlayDate(ledger,'11'),'2026-11-01');
 assert.equal(firstRecordedPlayDate(ledger,'12'),null);
 assert.equal(firstRecordedPlayDate(ledger,'bad'),null);
});

test('a counter regression followed by recovery cannot count the same minutes twice',()=>{
 let ledger=appendPlaytimeSamples(undefined,[{id:'10',minutes:100,at:first}]);
 for(const [minutes,at] of [[110,next],[100,'2026-11-01T12:00:00Z'],[110,'2026-11-01T12:30:00Z'],[115,'2026-11-01T13:00:00Z']] as const)
  ledger=appendPlaytimeSamples(ledger,[{id:'10',minutes,at}]);
 assert.equal(dailyGameMinutes(ledger,'2026-11-01','10'),15);
 assert.equal(ledger.corrections['2026-11-01|10'],1);
});

import {compareRecords,type RecordData,type Game} from '../src/data.ts';
const newGame:Game={id:'123',name:'New fixture',image:'',devices:[],lastPlayed:'2026-12-26T15:40:00Z',minutes:null,earned:0,total:52,score:0,maxScore:1000,officialHidden:false};
const oldGame:Game={...newGame,id:'456',name:'Old fixture',lastPlayed:'2026-12-26T15:40:00Z',minutes:null};
const snap=(id:string,at:string,games:Game[]):RecordData=>({id,at,games,profile:{xuid:'123456',gamertag:'Fixture',avatar:''},source:'Xbox',warnings:[]});
const before=snap('before','2026-12-26T15:17:00Z',[oldGame]);
const seen=snap('seen','2026-12-26T15:42:00Z',[newGame,oldGame]);
const midnight=snap('midnight','2026-12-26T16:02:00Z',[newGame,oldGame]);
const measured=snap('measured','2026-12-26T16:36:00Z',[{...newGame,minutes:66},{...oldGame,minutes:6000}]);
test('new game initially null: recover first observed counter on earlier play date and sync row, exactly once',()=>{
 let ledger=appendPlaytimeSamples(undefined,[{id:'123',minutes:66,at:'2026-12-26T16:38:00Z'},{id:'456',minutes:6000,at:'2026-12-26T16:38:00Z'}]);
 const next=snap('next','2026-12-26T17:18:00Z',measured.games);
 ledger=appendPlaytimeSamples(ledger,[{id:'123',minutes:66,at:next.at}]);
 const snapshots=[next,measured,midnight,seen,before];
 assert.deepEqual(recoverInitialPlaytime(ledger,snapshots),{games:1,minutes:66});
 assert.equal(dailyGameMinutes(ledger,'2026-12-26','123'),66);
 assert.equal(dailyGameMinutes(ledger,'2026-12-27','123'),null);
 assert.equal(dailyGameMinutes(ledger,'2026-12-26','456'),null);
 assert.equal(compareRecords(measured,midnight,ledger).minutes,66);
 assert.equal(compareRecords(next,measured,ledger).minutes,0);
 assert.deepEqual(recoverInitialPlaytime(ledger,snapshots),{games:0,minutes:0});
 ledger=appendPlaytimeSamples(ledger,[{id:'123',minutes:75,at:'2026-12-26T17:48:00Z'}]);
 assert.equal(dailyGameMinutes(ledger,'2026-12-26','123'),66);
 assert.equal(dailyGameMinutes(ledger,'2026-12-27','123'),9);
 const payload={records:snapshots,playtimeLedger:ledger};
 assert.deepEqual(expandPayload(compactPayload(payload)),payload);
});
test('initial counter is a baseline when old history, duration or first-play evidence is ambiguous',()=>{
 for(const game of [{...newGame,minutes:5000},{...newGame,minutes:66,lastPlayed:'2026-11-01T12:00:00Z'},{...newGame,minutes:66,achievements:[{id:'a',name:'Old',image:'',unlocked:true,unlockedAt:'2026-11-01T12:00:00Z',rarity:null}]}]){
  const l=appendPlaytimeSamples(undefined,[{id:'123',minutes:game.minutes!,at:'2026-12-26T16:38:00Z'}]);
  const r=snap('observed',measured.at,[game]);
  assert.deepEqual(recoverInitialPlaytime(l,[r,before]),{games:0,minutes:0});
  assert.equal(compareRecords(r,before,l).minutes,0);
 }
});
test('direct first counter can be credited, but a real zero baseline and prior owner cannot be counted again',()=>{
 const latest=snap('new',measured.at,[{...newGame,minutes:66}]);
 let l=appendPlaytimeSamples(undefined,[{id:'123',minutes:66,at:'2026-12-26T16:38:00Z'}]);
 assert.deepEqual(recoverInitialPlaytime(l,[latest,before]),{games:1,minutes:66});
 l=appendPlaytimeSamples(undefined,[{id:'123',minutes:0,at:seen.at},{id:'123',minutes:66,at:'2026-12-26T16:38:00Z'}]);
 const zero=snap('zero',seen.at,[{...newGame,minutes:0}]);
 assert.deepEqual(recoverInitialPlaytime(l,[latest,zero,before]),{games:0,minutes:0});
 assert.equal(dailyGameMinutes(l,'2026-12-26','123'),66);
 const foreign={...before,profile:{...before.profile,xuid:'654321'}};
 assert.deepEqual(recoverInitialPlaytime(l,[latest,foreign]),{games:0,minutes:0});
});

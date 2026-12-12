import test from 'node:test';
import assert from 'node:assert/strict';
import {createLibraryMetrics,selectLibraryGames} from '../src/library-view.ts';
import {achievementTimeSpan,compareAchievementTimeSpans} from '../src/achievement-time-span.ts';
import {firstRecordedPlayDate,firstRecordedPlayDates,emptyPlaytimeLedger} from '../src/playtime-ledger.ts';
import {compareGameCompletionDates} from '../src/game-completion-date.ts';
import type {Game} from '../src/data.ts';
const game=(id:string,days:number,full=false):Game=>({id,name:'Game '+id,image:'',devices:[],lastPlayed:'2026-12-12T00:00:00Z',minutes:days,total:2,earned:full?2:1,score:0,maxScore:0,achievements:[{id:'1',name:'one',image:'',unlocked:true,unlockedAt:'2026-11-03T00:00:00Z',rarity:null},{id:'2',name:'two',image:'',unlocked:full,unlockedAt:new Date(Date.UTC(2026,10,3+days)).toISOString(),rarity:null}]});
test('indexed earliest play dates equal the existing single-game rule, including legacy cross-day and missing data',()=>{
 const ledger=emptyPlaytimeLedger();ledger.days={'2026-11-05':{'1':10,'2':0,'invalid':10},'2026-11-04':{'1':3,'3':-1},'2026-10-31':{'2':1},'invalid':{'2':1}};ledger.crossDay={'2026-11-02..2026-11-03':{'1':2,'2':3}};
 const index=firstRecordedPlayDates(ledger);
 for(const id of ['1','2','3','invalid','playstation:1'])assert.equal(index.get(id)??null,firstRecordedPlayDate(ledger,id));
 assert.deepEqual([...index.entries()],[['1','2026-11-02'],['2','2026-11-02']]);
});
test('card and sorting metrics share identical span objects; fresh snapshots recompute',()=>{
 const ledger=emptyPlaytimeLedger();ledger.days={'2026-11-01':{'1':1}};
 const g=game('1',3,true),m=createLibraryMetrics(ledger);
 assert.deepEqual(m.span(g),achievementTimeSpan(g,ledger));assert.equal(m.span(g),m.span(g));
 const fresh=game('1',6,true);assert.notEqual(m.span(fresh)?.days,m.span(g)?.days);
 const newer=emptyPlaytimeLedger();assert.notEqual(createLibraryMetrics(newer).span(g)?.basis,m.span(g)?.basis);
});
test('all sort directions preserve prior comparison, missing spans, tie and platform filter semantics',()=>{
 const ledger=emptyPlaytimeLedger(),m=createLibraryMetrics(ledger);
 const games=[game('1',3,true),game('2',5,true),game('3',1),{...game('nintendo:game:abc',10),achievements:[]},{...game('4',3,true),lastPlayed:'2026-12-11T00:00:00Z'}];
 const options={platform:'all',query:'',filter:'all'} as const;
 for(const sort of ['span-desc','span-asc','full-date-asc','full-date-desc','mythic-date-asc','mythic-date-desc'] as const){
  const prior=[...games].sort((a,b)=>{
   const diff=sort.startsWith('span-')?compareAchievementTimeSpans(achievementTimeSpan(a,ledger),achievementTimeSpan(b,ledger),sort==='span-desc'?'longest':'shortest'):compareGameCompletionDates(a,b,sort.startsWith('full')?'full':'mythic',sort.endsWith('-asc')?'asc':'desc');
   return diff||Date.parse(b.lastPlayed||'1970')-Date.parse(a.lastPlayed||'1970');
  });
  assert.deepEqual(selectLibraryGames(games,{...options,sort},m),prior);
 }
 assert.deepEqual(selectLibraryGames(games,{...options,platform:'nintendo',sort:'recent'},m).map(g=>g.id),['nintendo:game:abc']);
 assert.equal(selectLibraryGames(games,{...options,query:'Game 3',sort:'recent'},m).length,1);
 assert.equal(selectLibraryGames(games,{...options,filter:'mythic',sort:'recent'},m).length,3);
 assert.deepEqual(games.map(g=>g.id),['1','2','3','nintendo:game:abc','4']);
});

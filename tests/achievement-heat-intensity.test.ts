import test from 'node:test';
import assert from 'node:assert/strict';
import {buildActivity,heatLevel} from '../src/achievement-activity.ts';
import {buildHeatmapIntensities,heatmapDayIntensity,dailyTotalPlaytimeMinutes,COMBINED_HEATMAP_SINCE} from '../src/achievement-heat-intensity.ts';
import type {Game} from '../src/data.ts';
import type {DailyPlaytimeLedger} from '../src/playtime-ledger.ts';

function game(id:string,dates:(string|null)[]):Game{
 return {id,name:'Game '+id,image:'',devices:['Xbox'],lastPlayed:null,minutes:null,earned:dates.length,total:dates.length,score:0,maxScore:0,
  achievements:dates.map((unlockedAt,i)=>({id:String(i),name:'Achievement '+i,image:'',unlocked:true,unlockedAt,rarity:null}))};
}
function ledger(days:Record<string,Record<string,number>>):DailyPlaytimeLedger{
 return {version:1,timeZone:'Asia/Shanghai',since:'2026-11-01',latest:{},days,crossDay:{},corrections:{}};
}
const at=(day:string)=>day+'T12:00:00.000Z';

test('combined heatmap starts on November 7 and keeps earlier dates unchanged',()=>{
 assert.equal(COMBINED_HEATMAP_SINCE,'2026-11-07');
 const activity=buildActivity([game('a',['2026-11-06T12:00:00Z','2026-11-07T12:00:00Z','2026-11-08T12:00:00Z','2026-11-08T13:00:00Z','2026-11-10T12:00:00Z'])],new Date(at('2026-11-12')));
 const times=ledger({
  '2026-11-06':{a:240},
  '2026-11-07':{a:60},
  '2026-11-08':{a:90,b:90},
  '2026-11-09':{b:30}
 });
 const result=buildHeatmapIntensities(activity,times);
 assert.deepEqual(result.get('2026-11-06'),{level:1,score:null,minutes:null,source:'legacy'});
 assert.deepEqual(result.get('2026-11-07'),{level:2,score:0.3833333333333333,minutes:60,source:'combined'});
 assert.deepEqual(result.get('2026-11-08'),{level:4,score:1,minutes:180,source:'combined'});
 assert.deepEqual(result.get('2026-11-09'),{level:1,score:0.11666666666666665,minutes:30,source:'combined'});
 assert.equal(result.get('2026-11-10')?.source,'achievement-only');
 assert.equal(result.get('2026-11-10')?.level,1);
 assert.deepEqual(heatmapDayIntensity('2026-11-11',0,result),{level:0,score:null,minutes:null,source:'achievement-only'});
 assert.equal(heatLevel(1),1);
});

test('daily duration sums every game and ignores absent or zero-only measurements',()=>{
 const data=ledger({'2026-11-07':{a:45,b:75,c:0},'2026-11-08':{}});
 assert.equal(dailyTotalPlaytimeMinutes(data,'2026-11-07'),120);
 assert.equal(dailyTotalPlaytimeMinutes(data,'2026-11-08'),null);
 assert.equal(dailyTotalPlaytimeMinutes(data,'2026-11-09'),null);
});

test('missing duration is never treated as zero and retains achievement-only intensity',()=>{
 const activity=buildActivity([game('a',['2026-11-07T12:00:00Z','2026-11-07T13:00:00Z'])],new Date(at('2026-11-08')));
 const result=buildHeatmapIntensities(activity,null);
 assert.equal(result.get('2026-11-07')?.source,'achievement-only');
 assert.equal(result.get('2026-11-07')?.level,2);
});

test('playtime-only histories normalize the available time dimension to the full scale',()=>{
 const activity=buildActivity([],new Date(at('2026-11-09')));
 const result=buildHeatmapIntensities(activity,ledger({'2026-11-07':{a:30},'2026-11-08':{a:60}}));
 assert.deepEqual(result.get('2026-11-07'),{level:3,score:0.5,minutes:30,source:'playtime-only'});
 assert.deepEqual(result.get('2026-11-08'),{level:4,score:1,minutes:60,source:'playtime-only'});
});

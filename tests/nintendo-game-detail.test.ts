import test from 'node:test';
import assert from 'node:assert/strict';
import type {NintendoGame} from '../src/nintendo.ts';
import {
 formatNintendoPlaySpan,
 getNintendoDetailInitialMonth,
 getNintendoLatestActivityDate,
 getNintendoMilestoneTarget,
 getNintendoPlaytimeStats
} from '../src/nintendo-game-detail.ts';

function game(id:string,minutes:number,name=id):NintendoGame {
 return {id,name,platform:'nintendo',devices:['Nintendo Switch'],image:'',lastPlayed:'2026-11-14T00:00:00Z',
  firstPlayed:'2023-05-11T00:00:00Z',minutes,earned:0,total:0,score:0,maxScore:0,officialHidden:false,dailyActivity:[]};
}

test('the official last-played month anchors a tracked game calendar ahead of its latest daily record',()=>{
 const activity=[{date:'2026-11-30',minutes:60},{date:'2026-12-01',minutes:30}];
 assert.equal(getNintendoDetailInitialMonth('2026-12-03T00:00:00Z',activity,new Date('2027-01-02T00:00:00Z')),'2026-12');
 assert.equal(getNintendoDetailInitialMonth(null,activity,new Date('2027-01-02T00:00:00Z')),'2026-12');
 assert.equal(getNintendoLatestActivityDate(activity,'2026-12'),'2026-12-01');
 assert.equal(getNintendoLatestActivityDate(activity,'2026-11'),'2026-11-30');
 assert.equal(getNintendoLatestActivityDate([], '2026-12'),null);
});

test('milestone targets advance to the first strictly higher tier and scale above 1000 hours',()=>{
 assert.equal(getNintendoMilestoneTarget(0),10);
 assert.equal(getNintendoMilestoneTarget(24.6*60),50);
 assert.equal(getNintendoMilestoneTarget(50*60),100);
 assert.equal(getNintendoMilestoneTarget(100*60),200);
 assert.equal(getNintendoMilestoneTarget(1000*60),1000);
 assert.equal(getNintendoMilestoneTarget(1000.1*60),1500);
 assert.equal(getNintendoMilestoneTarget(1500*60),1500);
 assert.equal(getNintendoMilestoneTarget(1500.1*60),2000);
});

test('playtime rank and share are calculated from the complete Nintendo library',()=>{
 const first=game('first',12000,'First');
 const second=game('second',6000,'Second');
 const third=game('third',6000,'Third');
 assert.deepEqual(getNintendoPlaytimeStats(first,[first,second]),{rank:1,sharePercent:66.66666666666666,totalMinutes:18000});
 assert.deepEqual(getNintendoPlaytimeStats(second,[first,second]),{rank:2,sharePercent:33.33333333333333,totalMinutes:18000});
 assert.equal(getNintendoPlaytimeStats(third,[first,second]).rank,3,'A game missing from the supplied list is placed after listed titles');
 assert.deepEqual(getNintendoPlaytimeStats(first,[]),{rank:1,sharePercent:0,totalMinutes:0});
});

test('archive play span counts both endpoint calendar dates and formats long ranges',()=>{
 assert.equal(formatNintendoPlaySpan('2025-08-19T00:00:00Z','2025-09-04T00:00:00Z'),'跨越 17 天');
 assert.equal(formatNintendoPlaySpan('2023-05-11T00:00:00Z','2026-11-10T00:00:00Z'),'跨越 3 年 6 月');
 assert.equal(formatNintendoPlaySpan(null,'2026-11-10T00:00:00Z'),'跨度暂不可用');
});

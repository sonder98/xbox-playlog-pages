import test from 'node:test';
import assert from 'node:assert/strict';
import type {Game} from '../src/data.ts';
import {platformOverview} from '../src/platform-overview.ts';
const game=(id:string,minutes:number|null,earned=0,total=0):Game=>({id,name:id,minutes,earned,total,image:'',devices:[],lastPlayed:null,score:0,maxScore:0});
test('Overview aggregates all archive games, including hidden titles, without mixing platform honors',()=>{
 const ps={...game('playstation:concept:1',120,2,3),groupStatus:'verified' as const,groups:[{id:'default',name:'Base',kind:'base' as const,achievementIds:['1','2'],total:2,earned:2}]};
 const result=platformOverview([{...game('100',60,4,4),officialHidden:true},game('101',null,1,3),game('nintendo:title:1',180),ps,game('playstation:concept:2',0,2,2)]);
 assert.equal(result.games,5);assert.equal(result.minutes,360);assert.equal(result.known,4);
 assert.deepEqual(result.rows.map(r=>[r.platform,r.games,r.minutes,r.earned,r.honors]),[['xbox',2,60,5,1],['nintendo',1,180,0,0],['playstation',2,120,4,1]]);
});

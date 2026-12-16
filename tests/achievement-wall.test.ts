import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Achievement,Game} from '../src/data.ts';
import {achievementWallHonor,createAchievementWallLayout,rankWallAchievements,verifyAchievementWallLayout} from '../src/achievement-wall.ts';

const item=(id:string,rarity:number|null,unlocked=true,unlockedAt:string|null='2026-01-01T00:00:00Z'):Achievement=>({
 id,name:'Achievement '+id,image:'https://example.test/'+id+'.png',unlocked,unlockedAt,rarity,description:'Description '+id
});
const game=(overrides:Partial<Game>):Game=>({
 id:'123',name:'Wall fixture',image:'',devices:['Xbox'],lastPlayed:null,minutes:60,earned:2,total:3,score:20,maxScore:30,
 achievements:[item('1',2),item('2',6),item('3',40,false,null)],groups:[
  {id:'base',name:'Base',kind:'base',achievementIds:['1','2'],earned:2,total:2},
  {id:'dlc',name:'DLC',kind:'dlc',achievementIds:['3'],earned:0,total:1}
 ],groupStatus:'verified',...overrides
});

test('wall layout covers every achievement exactly once and is stable for square and widescreen art',()=>{
 for(const ratio of [1,16/9])for(const count of [1,2,3,5,10,17,36,55,137,200,300]){
  const awards=Array.from({length:count},(_,index)=>item(String(index),index%7===0?null:(index+1)*100/count,index%5!==0));
  const first=createAchievementWallLayout(awards,ratio,'fixture:'+ratio+':'+count);
  const second=createAchievementWallLayout(awards,ratio,'fixture:'+ratio+':'+count);
  assert.ok(verifyAchievementWallLayout(first,awards.map(a=>a.id)),ratio+' / '+count+' layout is valid');
  assert.deepEqual(first,second,'The same game and category produce the same layout');
  assert.ok(first.tiles.every(tile=>tile.size>=1&&tile.size<=5));
 }
});

test('rarity drives larger tiles and the original achievement image ratio remains platform-specific',()=>{
 const awards=Array.from({length:55},(_,index)=>item(String(index),index===0?0.1:index+1));
 const layout=createAchievementWallLayout(awards,16/9,'rarity');
 const large=layout.tiles.filter(tile=>tile.size>1).sort((a,b)=>b.size-a.size);
 assert.ok(large.length>0);
 const ranked=rankWallAchievements(awards);
 assert.deepEqual(large.map(tile=>tile.achievement.id),ranked.slice(0,large.length).map(a=>a.id));
 const square=createAchievementWallLayout(awards,1,'rarity');
 assert.notDeepEqual({cols:layout.cols,rows:layout.rows},{cols:square.cols,rows:square.rows});
});

test('layout handles missing rarity, empty groups and does not mutate source achievements',()=>{
 const awards=[item('a',null),item('b',null,false,null),item('c',null)];
 const before=awards.map(a=>a.id);
 const layout=createAchievementWallLayout(awards,16/9,'unknown');
 assert.ok(verifyAchievementWallLayout(layout,before));
 assert.deepEqual(awards.map(a=>a.id),before);
 assert.deepEqual(createAchievementWallLayout([],1,'empty'),{cols:1,rows:1,tiles:[]});
 assert.equal(verifyAchievementWallLayout(layout,['a','b','wrong']),false);
});

test('Xbox honor uses Mythic for base completion and the gold Apex badge for full DLC completion',()=>{
 const baseOnly=game({});
 assert.deepEqual(achievementWallHonor(baseOnly),{text:'2026/01/01 · Mythic',badge:'mythic'});
 const full=game({earned:3,achievements:[item('1',2),item('2',6),item('3',40)],groups:[
  {id:'base',name:'Base',kind:'base',achievementIds:['1','2'],earned:2,total:2},
  {id:'dlc',name:'DLC',kind:'dlc',achievementIds:['3'],earned:1,total:1}
 ]});
 assert.deepEqual(achievementWallHonor(full),{text:'2026/01/01 · 全成就',badge:'apex'});
});

test('PlayStation honor uses its earned platinum trophy, and incomplete games show their rarest unlocked award',()=>{
 const ps=game({id:'playstation:concept:123',earned:2,achievements:[
  {...item('1',12),trophyType:'bronze'},
  {...item('2',5),trophyType:'platinum'}
 ]});
 assert.deepEqual(achievementWallHonor(ps),{text:'2026/01/01 · 白金奖杯达成',badge:'platinum'});
 const unfinished=game({earned:1,groupStatus:'unavailable',groups:[],achievements:[
  item('1',6),item('2',30,false,null),item('3',null,false,null)
 ]});
 assert.deepEqual(achievementWallHonor(unfinished),{text:'已点亮仅 6% 玩家达成的「Achievement 1」',badge:null});
});

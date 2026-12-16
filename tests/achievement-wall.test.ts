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
const sizes=(layout:ReturnType<typeof createAchievementWallLayout>)=>Object.fromEntries(layout.tiles.map(tile=>[tile.achievement.id,tile.size]));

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

test('relative rarity produces the same tile sizes when a whole game rarity distribution is scaled',()=>{
 const niche=Array.from({length:55},(_,index)=>item(String(index),index===0 ? .62 : index===1 ? .69 : .8+index*.25,index%4!==0));
 const popular=niche.map(achievement=>({...achievement,rarity:achievement.rarity===null?null:achievement.rarity*10}));
 const nicheLayout=createAchievementWallLayout(niche,16/9,'relative-scale');
 const popularLayout=createAchievementWallLayout(popular,16/9,'relative-scale');
 assert.deepEqual(sizes(nicheLayout),sizes(popularLayout),'Absolute rarity percentages do not change relative game ranking');
 assert.equal(sizes(nicheLayout)['0'],sizes(nicheLayout)['1'],'Near-identical rarity values share the same size tier');
});

test('category layouts keep rarity percentiles anchored to the complete game',()=>{
 const full=Array.from({length:55},(_,index)=>item(String(index),.2+index*.3,false,null));
 const dlc=full.slice(25);
 const gameRelative=createAchievementWallLayout(dlc,16/9,'category-reference',full);
 const categoryOnly=createAchievementWallLayout(dlc,16/9,'category-reference',dlc);
 assert.ok(Math.max(...Object.values(sizes(gameRelative)))<Math.max(...Object.values(sizes(categoryOnly))),
  'A category subset does not make its own least-common awards look like the whole game’s rarest');
});

test('rarest unlocked award retains a large tile even when rarer locked awards precede it',()=>{
 const awards=Array.from({length:49},(_,index)=>item(String(index),.1+index*.1,index===12,index===12?'2026-01-13T00:00:00Z':null));
 const layout=createAchievementWallLayout(awards,16/9,'unlocked-highlight');
 assert.ok(layout.tiles.find(tile=>tile.achievement.id==='12')!.size>=2);
 assert.ok(verifyAchievementWallLayout(layout,awards.map(a=>a.id)));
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

test('Xbox honor uses Mythic for base completion and a distinct full-content label for DLC completion',()=>{
 const baseOnly=game({});
 assert.deepEqual(achievementWallHonor(baseOnly),{state:'complete',label:'Mythic · 全成就达成',date:'2026.01.01'});
 const full=game({earned:3,achievements:[item('1',2),item('2',6),item('3',40)],groups:[
  {id:'base',name:'Base',kind:'base',achievementIds:['1','2'],earned:2,total:2},
  {id:'dlc',name:'DLC',kind:'dlc',achievementIds:['3'],earned:1,total:1}
 ]});
 assert.deepEqual(achievementWallHonor(full),{state:'complete',label:'全成就 · 本体+DLC达成',date:'2026.01.01'});
});

test('PlayStation honor uses its earned platinum trophy, and incomplete games show their rarest unlocked award',()=>{
 const ps=game({id:'playstation:concept:123',earned:2,achievements:[
  {...item('1',12),trophyType:'bronze'},
  {...item('2',5),trophyType:'platinum'}
 ]});
 assert.deepEqual(achievementWallHonor(ps),{state:'complete',label:'白金奖杯达成',date:'2026.01.01'});
 const unfinished=game({earned:1,groupStatus:'unavailable',groups:[],achievements:[
  item('1',6),item('2',30,false,null),item('3',null,false,null)
 ]});
 assert.deepEqual(achievementWallHonor(unfinished),{state:'incomplete',achievement:unfinished.achievements[0]});
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Achievement,Game} from '../src/data.ts';
import {achievementWallHonor,achievementWallRarityScores,createAchievementWallLayout,verifyAchievementWallLayout} from '../src/achievement-wall.ts';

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

test('relative rarity scores stay invariant when a whole game rarity distribution is scaled',()=>{
 const niche=Array.from({length:55},(_,index)=>item(String(index),index===0 ? .62 : index===1 ? .69 : .8+index*.15,index%4!==0));
 const popular=niche.map(achievement=>({...achievement,rarity:achievement.rarity===null?null:achievement.rarity*10}));
 const nicheLayout=createAchievementWallLayout(niche,16/9,'relative-scale');
 const popularLayout=createAchievementWallLayout(popular,16/9,'relative-scale');
 assert.deepEqual([...achievementWallRarityScores(niche)], [...achievementWallRarityScores(popular)],'Absolute rarity percentages do not change relative game ranking');
 assert.equal(sizes(nicheLayout)['0'],sizes(nicheLayout)['1'],'Near-identical rarity values share the same size tier');
});

test('category layouts keep rarity percentiles anchored to the complete game',()=>{
 const full=Array.from({length:55},(_,index)=>item(String(index),.2+index*.3,false,null));
 const dlc=full.slice(25);
 const gameScores=achievementWallRarityScores(full),categoryScores=achievementWallRarityScores(dlc);
 assert.ok(gameScores.get('25')!<categoryScores.get('25')!,
  'A category subset does not make its own least-common awards look like the whole game’s rarest');
});


test('unlock state never changes tile sizes when rarity values differ',()=>{
 const awards=[
  item('rare',.69,false,null),
  item('mid',17,true),
  item('common',88,true)
 ];
 const reversed=awards.map(a=>({...a,unlocked:!a.unlocked}));
 const first=createAchievementWallLayout(awards,16/9,'unlock-independent');
 const second=createAchievementWallLayout(reversed,16/9,'unlock-independent');
 assert.deepEqual(sizes(first),sizes(second));
 assert.ok(sizes(first).rare>sizes(first).common);
});

test('category layouts retain full-game rarity size assignments',()=>{
 const full=[
  item('starfruit',.69,false,null),
  item('angler',21.13,true),
  ...Array.from({length:47},(_,index)=>item('other-'+index,25+index*1.55,index%3!==0))
 ];
 const subset=full.filter(a=>a.id==='starfruit'||a.id==='angler');
 const allLayout=createAchievementWallLayout(full,16/9,'full-game-rarity',full);
 const subsetLayout=createAchievementWallLayout(subset,16/9,'base-rarity',full);
 const allSizes=sizes(allLayout),subsetSizes=sizes(subsetLayout);
 assert.equal(subsetSizes.starfruit,allSizes.starfruit);
 assert.equal(subsetSizes.angler,allSizes.angler);
 assert.ok(subsetSizes.starfruit>subsetSizes.angler);
});
test('GTA VI example: the locked 17% achievement gets a larger tile than the unlocked 88% achievement',()=>{
 const awards=[
  item('rare-01',.1,false,null),
  item('rare-02',.2,false,null),
  item('rare-03',.3,false,null),
  item('rare-04',.4,false,null),
  item('rare-05',.5,false,null),
  {...item('family-17',17,false,null),name:'家事'},
  ...Array.from({length:42},(_,index)=>item('middle-'+index,20+index*1.5,index%2===0)),
  {...item('paradise-88',88,true,'2026-01-13T00:00:00Z'),name:'仿若天堂'}
 ];
 const layout=createAchievementWallLayout(awards,16/9,'rarity-priority');
 const tileSizes=sizes(layout);
 assert.ok(tileSizes['family-17']>=2,'The 17% achievement remains in the rarest promoted group');
 assert.equal(tileSizes['paradise-88'],1,'The 88% unlocked achievement does not receive an unlock-only size boost');
 assert.ok(tileSizes['family-17']>tileSizes['paradise-88']);
 assert.ok(verifyAchievementWallLayout(layout,awards.map(a=>a.id)));
});

test('sufficiently large achievement walls use the available size tiers',()=>{
 const cases=[
  {count:55,expected:[1,2,3]},
  {count:140,expected:[1,2,3,4]},
  {count:200,expected:[1,2,3,4,5]}
 ];
 for(const ratio of [1,16/9])for(const fixture of cases){
  const awards=Array.from({length:fixture.count},(_,index)=>
   item(String(index),(index+1)*100/fixture.count,index%5!==0));
  const layout=createAchievementWallLayout(awards,ratio,'tier-diversity:'+ratio+':'+fixture.count);
  const actual=new Set(layout.tiles.map(tile=>tile.size));
  for(const size of fixture.expected)
   assert.ok(actual.has(size),ratio+' / '+fixture.count+' wall includes '+size+'x'+size);
  assert.ok(verifyAchievementWallLayout(layout,awards.map(a=>a.id)));
 }
});

test('a 60% rarity achievement never receives a larger tile than a 10% rarity achievement',()=>{
 const awards=Array.from({length:100},(_,index)=>item(String(index+1),index+1,index%3!==0));
 const layout=createAchievementWallLayout(awards,16/9,'rarity-order');
 const tileSizes=sizes(layout);
 assert.ok(tileSizes['10']>=tileSizes['60']);
});

test('Stardew Valley rarity gap separates 0.69% Starfruit Mystery from 21.13% Angler',()=>{
 const awards=[
  {...item('starfruit-mystery',.69,false,null),name:'星之果实的神秘'},
  {...item('angler',21.13,true),name:'渔夫'},
  ...Array.from({length:47},(_,index)=>item('other-'+index,25+index*1.55,index%3!==0))
 ];
 const layout=createAchievementWallLayout(awards,16/9,'stardew-rarity-gap');
 const tileSizes=sizes(layout);
 assert.ok(tileSizes['starfruit-mystery']>tileSizes.angler,
  'A 20.44 percentage-point rarity gap must create a visible size step');
 assert.ok(verifyAchievementWallLayout(layout,awards.map(a=>a.id)));
});

test('Stardew Valley separates 0.69% and 21.13% even when intermediate rarities exist',()=>{
 const values=[.2,.4,.69,1.5,10,21.13,...Array.from({length:43},(_,index)=>25+index*1.55)];
 const awards=values.map((value,index)=>({
  ...item(index===2?'starfruit-mystery':index===5?'angler':'stardew-'+index,value,index%3!==0),
  name:index===2?'星之果实的神秘':index===5?'渔夫':'Stardew achievement '+index
 }));
 const layout=createAchievementWallLayout(awards,16/9,'stardew-rarity-gap-interleaved');
 const tileSizes=sizes(layout);
 assert.ok(tileSizes['starfruit-mystery']>tileSizes.angler,
  'The full 20.44-point gap must remain visible even when adjacent rarity gaps are smaller');
 assert.ok(verifyAchievementWallLayout(layout,awards.map(a=>a.id)));
});

test('layout handles missing rarity, empty groups and does not mutate source achievements',()=>{
 const awards=[item('a',null),item('b',null,false,null),item('c',null)];
 const before=awards.map(a=>a.id);
 const layout=createAchievementWallLayout(awards,16/9,'unknown');
 assert.ok(verifyAchievementWallLayout(layout,before));
 assert.deepEqual(awards.map(a=>a.id),before);
 assert.deepEqual(createAchievementWallLayout([],1,'empty'),{cols:1,rows:1,tiles:[]});
 const single=createAchievementWallLayout([item('only',12)],16/9,'single');
 assert.deepEqual([single.cols,single.rows,single.tiles[0].size],[1,1,1]);
 assert.equal(verifyAchievementWallLayout(layout,['a','b','wrong']),false);
});

test('Xbox honor uses concise completion labels and counts elapsed Shanghai calendar days',()=>{
 const baseOnly=game({achievements:[
  item('1',2,true,'2026-01-01T00:00:00Z'),
  item('2',6,true,'2026-01-04T00:00:00Z'),
  item('3',40,false,null)
 ]});
 assert.deepEqual(achievementWallHonor(baseOnly),{
  state:'complete',label:'Mythic已达成',date:'2026.01.04',spanDays:3
 });
 const full=game({earned:3,achievements:[
  item('1',2,true,'2026-01-01T00:00:00Z'),
  item('2',6,true,'2026-01-04T00:00:00Z'),
  item('3',40,true,'2026-01-09T00:00:00Z')
 ],groups:[
  {id:'base',name:'Base',kind:'base',achievementIds:['1','2'],earned:2,total:2},
  {id:'dlc',name:'DLC',kind:'dlc',achievementIds:['3'],earned:1,total:1}
 ]});
 assert.deepEqual(achievementWallHonor(full),{
  state:'complete',label:'全成就已达成',date:'2026.01.09',spanDays:8
 });
});

test('incomplete Xbox honor shows the rarest unlocked achievement date',()=>{
 const unfinished=game({earned:1,achievements:[
  item('1',2,true,'2026-02-03T00:00:00Z'),
  item('2',6,false,null),
  item('3',40,false,null)
 ],groups:[
  {id:'base',name:'Base',kind:'base',achievementIds:['1','2'],earned:1,total:2},
  {id:'dlc',name:'DLC',kind:'dlc',achievementIds:['3'],earned:0,total:1}
 ]});
 assert.deepEqual(achievementWallHonor(unfinished),{
  state:'incomplete',achievement:unfinished.achievements![0],date:'2026.02.03'
 });
});

test('PlayStation honor uses platinum, all-trophy completion and the same date/span presentation',()=>{
 const ps=game({id:'playstation:concept:123',earned:2,achievements:[
  {...item('1',12,true,'2026-01-01T00:00:00Z'),trophyType:'bronze'},
  {...item('2',5,true,'2026-01-04T00:00:00Z'),trophyType:'platinum'},
  item('3',40,false,null)
 ]});
 assert.deepEqual(achievementWallHonor(ps),{state:'platinum',date:'2026.01.04',spanDays:3});
 const missingHistory=game({id:'playstation:concept:124',earned:2,achievements:[
  {...item('1',12,true,null),trophyType:'bronze'},
  {...item('2',5,true,'2026-01-04T00:00:00Z'),trophyType:'platinum'},
  item('3',40,false,null)
 ]});
 assert.deepEqual(achievementWallHonor(missingHistory),{state:'platinum',date:'2026.01.04',spanDays:null});
 const unfinished=game({id:'playstation:concept:456',earned:1,groupStatus:'unavailable',groups:[],achievements:[
  {...item('1',6,true,'2026-02-03T00:00:00Z'),trophyType:'bronze'},
  {...item('2',30,false,null),trophyType:'silver'},
  {...item('3',null,false,null),trophyType:'gold'}
 ]});
 assert.deepEqual(achievementWallHonor(unfinished),{
  state:'incomplete',achievement:unfinished.achievements![0],date:'2026.02.03'
 });
 const full=game({id:'playstation:concept:789',earned:3,achievements:[
  {...item('1',12,true,'2026-01-01T00:00:00Z'),trophyType:'bronze'},
  {...item('2',5,true,'2026-01-04T00:00:00Z'),trophyType:'platinum'},
  {...item('3',40,true,'2026-01-08T00:00:00Z'),trophyType:'gold'}
 ],groups:[
  {id:'base',name:'Base',kind:'base',achievementIds:['1','2'],earned:2,total:2},
  {id:'dlc',name:'DLC',kind:'dlc',achievementIds:['3'],earned:1,total:1}
 ]});
 assert.deepEqual(achievementWallHonor(full),{
  state:'complete',label:'全奖杯已达成',date:'2026.01.08',spanDays:7
 });
});


test('Square production walls retain all achievements and identical rarity tiers',()=>{
 for(const count of [36,49,100,200]){
  const awards=Array.from({length:count},(_,index)=>item(String(index),(index+1)*100/count,index%3!==0));
  const xbox=createAchievementWallLayout(awards,1,'xbox:all',awards);
  const ps=createAchievementWallLayout(awards,1,'playstation:all',awards);
  // Game-specific seeds can choose different valid arrangements even with identical square packing rules.
  assert.deepEqual(sizes(xbox),sizes(ps));
  assert.ok(verifyAchievementWallLayout(xbox,awards.map(a=>a.id)));
  assert.ok(verifyAchievementWallLayout(ps,awards.map(a=>a.id)));
 }
});


test('dense Horizon-sized walls finish quickly without dropping achievements or changing rarity tiers',()=>{
 for(const [count,promoted] of [[178,80],[165,100],[178,120]]){
  const awards=Array.from({length:count},(_,index)=>item(String(index),
   index<promoted?1+(index%10)*.01:30+(index-promoted)*.4,index%3!==0));
  const started=performance.now();
  const layout=createAchievementWallLayout(awards,1,'horizon-fixture');
  const elapsed=performance.now()-started;
  assert.ok(elapsed<1500,'Dense '+count+'-achievement wall took '+elapsed.toFixed(1)+'ms');
  assert.ok(verifyAchievementWallLayout(layout,awards.map(a=>a.id)));
  assert.equal(layout.tiles.filter(tile=>tile.size===2).length,promoted);
  assert.equal(layout.tiles.filter(tile=>tile.size===1).length,count-promoted);
  const area=layout.tiles.reduce((sum,tile)=>sum+(tile.span??tile.size)**2,0);
  assert.ok(Math.abs(layout.cols*layout.rows-area)<1e-6,'Dense walls are fully filled');
  assert.deepEqual(layout,createAchievementWallLayout(awards,1,'horizon-fixture'));
 }
});


test('square walls fill their entire area at consistent density across different rarity distributions',()=>{
 for(const count of [13,31,49,55,63,101,165,178,200]){
  for(const kind of [0,1,2,3]){
   const awards=Array.from({length:count},(_,i)=>item(String(i),kind===0?null:kind===1?i*100/count:kind===2?i<count*.65?1+(i%10)*.01:35+i*50/count:5));
   const started=performance.now();
   const wall=createAchievementWallLayout(awards,1,'density:'+kind);
   assert.ok(performance.now()-started<1500,'Wall calculation exceeded budget');
   assert.ok(verifyAchievementWallLayout(wall,awards.map(a=>a.id)));
   const area=wall.tiles.reduce((sum,tile)=>sum+(tile.span??tile.size)**2,0);
   assert.ok(Math.abs(area-wall.cols*wall.rows)<1e-6,'No unfilled regions for '+count+'/'+kind);
   if(count>=31)assert.ok(Math.abs(wall.rows/wall.cols/(count/38)-1)<.15,'Comparable density for '+count+'/'+kind);
  }
 }
});


test('49-achievement mosaic distributes visibly different sizes across the wall rather than descending rows',()=>{
 const values=[...Array.from({length:8},(_,i)=>.2+i*.12),...Array.from({length:10},(_,i)=>8+i*.8),...Array.from({length:31},(_,i)=>40+i*1.7)];
 const awards=values.map((r,i)=>item(String(i),r));
 const wall=createAchievementWallLayout(awards,1,'resident-evil-mosaic');
 assert.ok(verifyAchievementWallLayout(wall,awards.map(a=>a.id)));
 const span=(t:typeof wall.tiles[number])=>t.span??t.size;
 const area=wall.tiles.reduce((sum,t)=>sum+span(t)**2,0);
 assert.ok(Math.abs(area-wall.cols*wall.rows)<1e-6);
 const min=Math.min(...wall.tiles.map(span));
 const large=wall.tiles.filter(t=>span(t)>min*1.4);
 assert.ok(large.length>=4);
 const centers=large.map(t=>(t.y+span(t)/2)/wall.rows);
 assert.ok(Math.max(...centers)-Math.min(...centers)>.35,'Larger images span multiple regions of the wall');
 const mixed=[.2,.4,.6,.8].filter(f=>new Set(wall.tiles.filter(t=>t.y<=wall.rows*f&&t.y+span(t)>wall.rows*f).map(t=>span(t).toFixed(4))).size>1);
 assert.ok(mixed.length>=2,'Multiple horizontal cuts intersect different square sizes');
 const rare=wall.tiles.find(t=>t.achievement.id==='0')!,common=wall.tiles.find(t=>t.achievement.id==='48')!;
 assert.ok(span(rare)>span(common));
});

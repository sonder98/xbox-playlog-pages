import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Achievement} from '../src/data.ts';
import {verifyAchievementWallLayout} from '../src/achievement-wall.ts';
import {constrainedWallLayout,wallReadability} from '../src/wall-size-lab.ts';

const items=(values:(number|null)[]):Achievement[]=>values.map((rarity,i)=>({id:String(i),name:'fixture '+i,image:'',rarity,unlocked:i%3!==0,unlockedAt:null}));
const check=(awards:Achievement[],seed:string)=>{
 const start=performance.now();
 const layout=constrainedWallLayout(awards,seed),elapsed=performance.now()-start;
 const m=wallReadability(layout);
 assert.ok(verifyAchievementWallLayout(layout,awards.map(a=>a.id)),seed);
 assert.ok(m.readable,seed+' readability');
 assert.ok(Math.abs(m.fill-1)<1e-6,seed+' exact fill');
 assert.equal(m.inverted,0,seed+' meaningful rarity order');
 assert.ok(elapsed<1500,seed+' bounded runtime');
 return {layout,m,elapsed};
};
test('22-title uniform and tightly clustered fixtures stay in normal multi-column layouts',()=>{
 for(const values of [Array(22).fill(4),Array.from({length:22},(_,i)=>.4+i*.03)]){
  const {m}=check(items(values),'richman-like');
  assert.ok(m.min>=1/6-1e-6&&m.max<=1/5+1e-6);
 }
});
test('35-title mixed rarity fixture has readable smallest artwork and dispersed sizes',()=>{
 const values=[...Array.from({length:10},(_,i)=>1+i*.6),...Array.from({length:25},(_,i)=>25+i*2.5)];
 const {m}=check(items(values),'pragmata-like');
 assert.ok(m.min>=.083&&m.max<=.4);
 assert.ok(m.tiers>=3&&m.mixed>=2);
});
test('49-title gap fixture protects the rare 0.69% achievement relative to 21.13%',()=>{
 const {layout,m}=check(items([.2,.4,.69,1.5,10,21.13,...Array.from({length:43},(_,i)=>25+i*1.55)]),'stardew-like');
 const rare=layout.tiles.find(t=>t.achievement.rarity===.69)!;
 const common=layout.tiles.find(t=>t.achievement.rarity===21.13)!;
 assert.ok((rare.span??rare.size)>(common.span??common.size));
 assert.ok(m.mixed>=2);
});
test('synthetic distributions at 8–300 awards: exact fill and actual rendered size limits',()=>{
 let max=0,total=0;
 for(const n of [8,13,22,35,49,55,63,100,165,178,200,300])for(let type=0;type<6;type++){
  const values=Array.from({length:n},(_,i)=>type===0?null:type===1?10:type===2?i*100/n:type===3?i<n*.65?1+(i%10)*.01:35+i*50/n:type===4?i%4===0?null:i*100/n:.1+i*.12);
  const {elapsed}=check(items(values),n+':'+type);max=Math.max(max,elapsed);total++;
 }
 console.log('WALL_SIZE_LAB_BENCH',JSON.stringify({total,maxMs:Math.round(max*100)/100}));
});


test('production layout reuses the approved D result and caches category layouts against the full game',()=>{
 const awards=Array.from({length:49},(_,i)=>({id:String(i),name:String(i),image:'',rarity:i*2,unlocked:i%2===0,unlockedAt:null}));
 const full=constrainedWallLayout(awards,'game:all',awards);
 assert.equal(constrainedWallLayout(awards,'game:all',awards),full);
 const base=awards.slice(0,35);
 const layout=constrainedWallLayout(base,'game:base',awards);
 assert.equal(constrainedWallLayout([...base],'game:base',awards),layout);
 assert.equal(layout.tiles.length,base.length);
 assert.ok(Math.abs(wallReadability(layout).fill-1)<1e-6);
});

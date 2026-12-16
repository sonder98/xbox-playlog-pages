import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Achievement} from '../src/data.ts';
import {stardewLabLayout,labMetrics} from '../src/stardew-wall-lab.ts';

test('lab preserves rarity order even when the very rare award is outside the original promotion quota',()=>{
 const values=[...Array.from({length:12},(_,i)=>(i+1)*.04),.69,1.5,3,7,10,21.13,...Array.from({length:31},(_,i)=>22+i*2)];
 const awards:Achievement[]=values.map((rarity,i)=>({id:String(i),name:String(i),image:'',rarity,unlocked:i%2===0,unlockedAt:null}));
 for(const mode of ['bands','adaptive'] as const){
  const layout=stardewLabLayout(awards,mode,'lab');
  const sizes=new Map(layout.tiles.map(t=>[t.achievement.rarity,t.size]));
  assert.ok(sizes.get(.69)!>sizes.get(21.13)!);
  assert.equal(labMetrics(layout).inversions,0);
  assert.equal(layout.tiles.length,49);
  assert.equal(new Set(layout.tiles.map(t=>t.achievement.id)).size,49);
  const cells=new Set<string>();
  for(const t of layout.tiles){
   assert.ok(t.x+t.size<=layout.cols&&t.y+t.size<=layout.rows);
   for(let y=t.y;y<t.y+t.size;y++)for(let x=t.x;x<t.x+t.size;x++){
    const key=x+':'+y;assert.ok(!cells.has(key));cells.add(key);
   }
  }
  assert.deepEqual(layout,stardewLabLayout(awards,mode,'lab'));
 }
});

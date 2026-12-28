import test from 'node:test';
import assert from 'node:assert/strict';
import {locate,W,H} from '../scripts/wall-locator.mjs';
function batch(x,y,size,ring=0){
 return Array.from({length:12},(_,n)=>{
  const p=new Uint8Array(W*H*3);
  for(let i=0;i<W*H;i++){
   const dx=i%W+.5-x,dy=Math.floor(i/W)+.5-y;
   const inside=Math.max(Math.abs(dx),Math.abs(dy))<size/2;
   const v=ring&&Math.abs(Math.hypot(dx,dy)-ring)<1?244:inside?20*n:(i%19)+15;
   p.fill(v,i*3,i*3+3);
  }
  return p;
 });
}
test('Locate center and lower corner from the entire frame',()=>{
 for(const [x,y,s] of [[84,47,38],[150,76,20],[36,47,43],[84,63,46]]){
  const box=locate(batch(x,y,s));
  assert.ok(box&&box.side>=s&&box.side<s*1.4);
  assert.ok(Math.abs(box.left+box.side/2-x)<2&&Math.abs(box.top+box.side/2-y)<2);
 }
});
test('Keep a fixed outer rim around an offset icon',()=>{
 for(const x of [113,114]){const b=locate(batch(x,47,40,37));
 assert.ok(b.ring>=36&&b.side>=76&&Math.abs(b.left+b.side/2-x)<2);}
});
test('Keep unrelated scenes and identical artwork unchanged',()=>{
 assert.equal(locate(batch(84,47,200)),null);
 assert.equal(locate(batch(84,47,0)),null);
});

test('Do not zoom a large centered illustration',()=>assert.equal(locate(batch(84,47,68)),null));
import test from 'node:test';
import assert from 'node:assert/strict';
import {dragScrollLeft,swipeDirection,snapIndex,shelfPose,shelfTransform} from '../src/cartridge/gesture.js';

const step=100,count=7;

test('swiping left advances to the next card, which enters from the right',()=>{
  const scroll=dragScrollLeft(3*step,200,120,(count-1)*step);
  assert.equal(scroll,380);
  assert.equal(snapIndex(scroll,0,step,count),4);
  assert.equal(swipeDirection(200,120),'next-from-right');
});

test('swiping right returns to the previous card, which enters from the left',()=>{
  const scroll=dragScrollLeft(4*step,120,200,(count-1)*step);
  assert.equal(scroll,320);
  assert.equal(snapIndex(scroll,0,step,count),3);
  assert.equal(swipeDirection(120,200),'previous-from-left');
});

test('flick velocity keeps the same directional mapping and clamps at both ends',()=>{
  assert.equal(snapIndex(390,0.5,step,count),5);
  assert.equal(snapIndex(20,-0.8,step,count),0);
  assert.equal(snapIndex(580,0.8,step,count),6);
});

test('reference gallery flank orientation, scale and height',()=>{
  const center=shelfPose(0,200),left=shelfPose(-1,200),right=shelfPose(1,200);
  assert.equal(center.yaw,0);assert.equal(center.scale,1);assert.equal(center.y,0);
  assert.ok(right.yaw>0 && left.yaw<0);
  assert.equal(left.yaw,-right.yaw);
  assert.equal(left.x,-right.x);
  assert.equal(left.y,right.y);
  assert.equal(right.scale,.74);
  assert.ok(right.y>0);
  assert.match(shelfTransform(1,200).edge,/translateX\(-/);
  assert.match(shelfTransform(-1,200).edge,/translateX\([0-9]/);
});

test('each card moves left without reversals as the gallery advances',()=>{
  for(let i=0;i<7;i++){
    let previous=shelfPose(i,200);
    for(let frame=1;frame<=600;frame++){
      const p=shelfPose(i-frame/100,200);
      assert.ok(p.x<=previous.x+1e-9);
      assert.ok(p.yaw<=previous.yaw+1e-9);
      assert.ok(Number.isFinite(p.y)&&Number.isFinite(p.scale));
      previous=p;
    }
  }
});
test('entry and exit use mirror-symmetric poses with no turn reset at center',()=>{
  for(let frame=0;frame<=100;frame++){
    const d=frame/100,r=shelfPose(d,180),l=shelfPose(-d,180);
    assert.ok(Math.abs(r.x+l.x)<1e-9);
    assert.ok(Math.abs(r.yaw+l.yaw)<1e-9);
    assert.equal(r.y,l.y);assert.equal(r.scale,l.scale);
  }
  const near=shelfPose(.001,180);
  assert.ok(near.yaw<.001);
  assert.ok(Math.abs(shelfPose(.999,180).x-shelfPose(1.001,180).x)<1);
});

test('optimized flank translation preserves corrected gallery geometry at every fractional position',()=>{
 for(let n=0;n<=600;n++){
  const position=n/100,anchor=Math.floor(position),offset=(position-anchor)*200*.34;
  for(let i=0;i<7;i++){
   const d=i-position,exact=shelfPose(d,200);
   const cached=Math.abs(d)<1?shelfPose(d,200):shelfPose(i-anchor,200);
   const x=cached.x+(Math.abs(d)<1?offset:0)-offset;
   assert.ok(Math.abs(x-exact.x)<1e-8);
   assert.equal(cached.yaw,exact.yaw);
   assert.equal(cached.scale,exact.scale);
   assert.equal(cached.y,exact.y);
  }
 }
 assert.match(shelfTransform(0,200,15).transform,/translate\(15px,0px\)/);
});

test('thin digital edge is symmetric and substantially narrower than cartridge backing',()=>{
 const edge=(d,thin)=>Number(shelfTransform(d,200,0,thin).edge.match(/translateX\(([-\d.e+]+)px\)/)[1]);
 assert.equal(edge(0,true),0);
 assert.ok(Math.abs(edge(1,true))<2.1);
 assert.ok(Math.abs(edge(1,true))<Math.abs(edge(1,false))*.1);
 assert.ok(Math.abs(edge(1,true)+edge(-1,true))<1e-9);
 for(let n=-200;n<=200;n++){const d=n/100;assert.equal(shelfTransform(d,200,0,true).transform,shelfTransform(d,200).transform);}
});

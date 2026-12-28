import test from 'node:test';
import assert from 'node:assert/strict';
import {measureArt,template,zoom} from '../src/crop-lab.ts';
test('Xbox wall lab detects padding and protects scenes',()=>{
 const pixels=new Uint8ClampedArray(96*96*4);
 const sample=pad=>{
  for(let i=0;i<96*96;i++){
   const x=i%96,y=Math.floor(i/96);
   pixels[4*i]=Math.min(x,y,95-x,95-y)>=pad?100+i%127:0;
   pixels[4*i+3]=255;
  }
  return measureArt(pixels);
 };
 const icon=sample(28),scene=sample(0);
 assert.equal(scene,1);
 assert.ok(Math.abs(icon-40/96)<1e-6);
 const group=template([icon,icon,icon,icon,scene]);
 assert.equal(group,icon);
 assert.ok(zoom(icon,group,.88)>2);
 assert.equal(zoom(scene,group,.88),1);
 assert.equal(template([icon,icon,scene,scene]),null);
 assert.equal(zoom(null,group,.88),1);
});

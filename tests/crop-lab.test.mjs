import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeGroup,measureArt,template,zoom} from '../src/crop-lab.ts';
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

test('V2 separates repeated textured backgrounds, duplicate icons and unrelated scenes',()=>{
 function art(color,offset=0){
  const p=new Uint8ClampedArray(96*96*4);
  for(let i=0;i<96*96;i++){
   const x=i%96-47.5,y=Math.floor(i/96)-47.5;
   const v=Math.hypot(x,y)<20?color:(i*17+offset)%170;
   p.set([v,v,v,255],4*i);
  }
  return p;
 }
 const result=analyzeGroup(new Map([['a',art(70)],['b',art(70)],['c',art(185)],['d',art(95,71)]]));
 assert.equal(result.get('a').unique,2);
 assert.ok(result.get('a').size>.4&&result.get('a').size<.55);
 assert.equal(result.get('d').size,1);
 assert.equal(result.get('a').heat[0],0);
});

test('Shared square trim stays outside the changing center even for a separate color variant',()=>{
 const images=new Map();
 for(let n=0;n<4;n++){
  const p=new Uint8ClampedArray(96*96*4);
  for(let i=0;i<96*96;i++){
   const r=Math.max(Math.abs(i%96-47.5),Math.abs(Math.floor(i/96)-47.5));
   const v=r<16?40+n*60:r<24?230:20+(i%13)+(n===3?40:0);
   p.set([v,v,v,255],4*i);
  }
  images.set(String(n),p);
 }
 for(const f of analyzeGroup(images).values())assert.ok(f.size>=.5&&f.size<.6);
});

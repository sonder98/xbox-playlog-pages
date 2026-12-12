import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {FADE_MS,newMotion,updateMotion} from '../src/cartridge/vendor/light-motion.js';
import {MOTION_STICKER_PROFILE,motionStickerMaterial} from '../src/cartridge/vendor/motion-sticker.js';

test('approved B motion envelope starts dark, rises on rotation, fades smoothly to zero at 320ms',()=>{
 const s=newMotion();
 assert.equal(FADE_MS,320);
 assert.equal(updateMotion(s,0,0,0),0);
 assert.equal(updateMotion(s,160,0,0),0);
 let last=0;
 for(let t=176;t<=320;t+=16){const value=updateMotion(s,t,(t-160)*.002,0);assert.ok(value>=last&&value<=1);last=value;}
 assert.ok(last>.99);
 assert.ok(Math.abs(updateMotion(s,400,.32,0)-last*.5625)<1e-8);
 assert.ok(Math.abs(updateMotion(s,480,.32,0)-last*.25)<1e-8);
 assert.equal(updateMotion(s,640,.32,0),0);
 assert.equal(updateMotion(s,800,.32,0),0);
});
test('small rotations, yaw wrapping, hold without movement and restart during fade',()=>{
 const s=newMotion(Math.PI-.002,0);
 assert.equal(updateMotion(s,0,Math.PI-.002,0),0);
 const moving=updateMotion(s,16,-Math.PI+.002,0);
 assert.ok(moving>.5&&moving<1);
 const fading=updateMotion(s,96,-Math.PI+.002,0);assert.ok(fading<moving);
 assert.ok(updateMotion(s,112,-Math.PI+.003,0)>fading);
 assert.equal(updateMotion(s,432,-Math.PI+.003,0),0);
 const next=newMotion(-Math.PI+.003,0);assert.equal(updateMotion(next,500,-Math.PI+.003,0),0);
});
test('approved B sticker shader retains profile, original ink and shared motion uniform',()=>{
 assert.deepEqual(MOTION_STICKER_PROFILE,{core:.24,halo:.075,width:.085,soft:.22});
 const base=new THREE.MeshPhysicalMaterial({color:0xffffff});
 const motion={value:0},m=motionStickerMaterial(base,motion);
 assert.ok(m.isMeshBasicMaterial);assert.equal(m.toneMapped,false);
 const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <map_fragment>'};
 m.onBeforeCompile(shader);
 assert.equal(shader.uniforms.labMotion,motion);
 assert.match(shader.vertexShader,/normalMatrix\*normal/);
 assert.match(shader.fragmentShader,/labAlpha\*labMotion/);
 assert.match(shader.fragmentShader,/diffuseColor\.rgb\*\.96/);
 assert.match(shader.fragmentShader,/0\.240\*labCore\+0\.075\*labHalo/);
 assert.match(shader.fragmentShader,/labDistance\/0\.085/);
 assert.match(shader.fragmentShader,/labDistance\/0\.220/);
 m.dispose();base.dispose();
});

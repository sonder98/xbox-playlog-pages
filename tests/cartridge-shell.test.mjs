import test from 'node:test';
import assert from 'node:assert/strict';
import {shellProfile,shelfSide} from '../src/cartridge/shelf-material.js';
import {referenceResin,RESIN_FREQUENCY,FRONT_MARKS,rgb,srgbToLinear,linearToSrgb} from '../src/cartridge/reference-resin.js';
import {configureCartridgeMaterial,configureCartridgeFrontMark,applyReferenceResin} from '../src/cartridge/vendor/materials.js';
import * as THREE from 'three';
test('approved V6.6 reference colors and grain shared by shelf and inspection in both themes',()=>{
 const m=new THREE.MeshStandardMaterial();m.name='material2';configureCartridgeMaterial(m);
 const model=new THREE.Group();model.add(new THREE.Mesh(new THREE.BoxGeometry(),m));
 for(const [gen,theme,base,side] of [[1,'light','#353535','#2b2b2b'],[1,'dark','#272727','#202020'],[2,'light','#f23033','#c32729'],[2,'dark','#ed3033','#bf2629']]){
  assert.equal(shellProfile(gen,theme).base,base);assert.equal(shelfSide(gen,theme),side);
  applyReferenceResin(model,gen,theme,true);const u=m.userData.referenceResin;
  assert.equal(u.resinEnabled.value,1);assert.equal(u.resinBase.value.getHexString(),base.slice(1));assert.equal(u.resinSide.value.getHexString(),side.slice(1));assert.equal(u.resinContrast.value,referenceResin(gen,theme).contrast);assert.equal(u.resinFrequency.value,RESIN_FREQUENCY);
  for(const x of rgb(base))assert.ok(Math.abs(linearToSrgb(srgbToLinear(x))-x)<1e-8);
 }
 assert.equal(RESIN_FREQUENCY,92);assert.equal(referenceResin(1).contrast,.24);assert.equal(referenceResin(2).contrast,.085);
 applyReferenceResin(model,1,'light',false);assert.equal(m.userData.referenceResin.resinEnabled.value,0);m.dispose();model.children[0].geometry.dispose();
});

test('front-only marks share shelf swatches without recoloring seam, back or contacts',()=>{
 const original=new THREE.MeshStandardMaterial({color:0x292929,roughness:.9989});original.name='material3';
 const model=new THREE.Group(),geometry=new THREE.BoxGeometry();
 const mesh=name=>{const m=new THREE.Mesh(geometry,original);m.name=name;model.add(m);return m;};
 const slot=mesh(FRONT_MARKS.slot.mesh),arrow=mesh(FRONT_MARKS.arrow.mesh),seam=mesh('node409'),rear=mesh('node416');
 model.traverse(configureCartridgeFrontMark);
 assert.notEqual(slot.material,original);assert.notEqual(arrow.material,original);
 assert.equal(seam.material,original);assert.equal(rear.material,original);
 assert.equal(slot.material.roughness,original.roughness);
 assert.equal(FRONT_MARKS.slot.y+FRONT_MARKS.slot.height,78);
 assert.ok(FRONT_MARKS.arrow.top>875);
 for(const [gen,color] of [[1,'151516'],[2,'50090e']])for(const theme of ['light','dark']){
  applyReferenceResin(model,gen,theme,true);
  for(const [node,kind] of [[slot,'slot'],[arrow,'arrow']]){
   const mark=node.material.userData.frontMark;
   assert.equal(mark.enabled.value,1);assert.equal(mark.kind,kind);
   assert.equal(mark.color.value.getHexString(),color);
   assert.equal('#'+color,shellProfile(gen,theme)[kind]);
   const shader={uniforms:{},fragmentShader:'#include <opaque_fragment>'};
   node.material.onBeforeCompile(shader);
   assert.equal(shader.uniforms.frontMarkColor,mark.color);
   assert.match(shader.fragmentShader,/mix\(outgoingLight,frontMarkColor,frontWeight\)/);
  }
 }
 applyReferenceResin(model,1,'light',false);
 assert.equal(slot.material.userData.frontMark.enabled.value,0);
 assert.equal(original.color.getHexString(),'292929');
 slot.material.dispose();arrow.material.dispose();original.dispose();geometry.dispose();
});

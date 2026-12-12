import test from 'node:test';
import assert from 'node:assert/strict';
import {shellProfile,shelfSide} from '../src/cartridge/shelf-material.js';
import {referenceResin,RESIN_FREQUENCY,rgb,srgbToLinear,linearToSrgb} from '../src/cartridge/reference-resin.js';
import {configureCartridgeMaterial,applyReferenceResin} from '../src/cartridge/vendor/materials.js';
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

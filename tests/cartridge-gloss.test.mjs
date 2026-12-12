import test from 'node:test';
import assert from 'node:assert/strict';
import {shelfGloss} from '../src/cartridge/gesture.js';
import {classifyCartridgeMaterial,stickerMaterial,configureCartridgeMaterial,STICKER_LIGHT_PANEL} from '../src/cartridge/vendor/materials.js';
import * as THREE from 'three';
test('shelf reflection vanishes at resting angles, moves continuously and reverses',()=>{
 for(const d of [-3,-1,0,1,3])assert.ok(shelfGloss(d,200).opacity<1e-8);
 let previous=-Infinity,peak=0;
 for(let i=-100;i<=100;i++){const g=shelfGloss(i/100,200);assert.ok(g.position>=previous-1e-9);assert.ok(g.opacity>=0&&g.opacity<=.48);assert.ok(Math.abs(g.opacity-shelfGloss(-i/100,200).opacity)<1e-9);peak=Math.max(peak,g.opacity);previous=g.position;}
 assert.ok(peak>.45);
});
test('material classification preserves PCB distinction and sticker has dielectric coat',()=>{
 assert.equal(classifyCartridgeMaterial({name:'material7',map:null}),'other');
 assert.equal(classifyCartridgeMaterial({name:'material7',map:{}}),'contact');
 assert.equal(classifyCartridgeMaterial({name:'material2'}),'shell');
 const sticker=stickerMaterial();assert.equal(sticker.isMeshPhysicalMaterial,true);assert.equal(sticker.metalness,0);
 assert.ok(sticker.clearcoat>=.8);assert.ok(sticker.clearcoatRoughness<=.06);
 assert.ok(sticker.roughness>=.75,'The printed image base must not create a broad glossy wash');
 assert.ok(STICKER_LIGHT_PANEL.width/STICKER_LIGHT_PANEL.height<.06,'Sticker environment source must be a narrow strip, not a broad panel');
 assert.ok(STICKER_LIGHT_PANEL.power>=4,'A narrow strip retains enough intensity to remain visible');
 const shaderInk={fragmentShader:'#include <opaque_fragment>'};
 sticker.onBeforeCompile(shaderInk);
 assert.match(shaderInk.fragmentShader,/outgoingLight = diffuseColor.rgb \* 0\.96/);
 assert.match(shaderInk.fragmentShader,/clearcoatSpecularIndirect \* material.clearcoat/);
 assert.doesNotMatch(shaderInk.fragmentShader,/clearcoatSpecularDirect|totalDiffuse/);
 sticker.dispose();
 const shell=new THREE.MeshStandardMaterial();shell.name='material2';configureCartridgeMaterial(shell);
 assert.equal(shell.metalness,0);assert.ok(shell.roughness>.65);
 const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <normal_fragment_maps>\n#include <opaque_fragment>'};shell.onBeforeCompile(shader);
 assert.match(shader.vertexShader,/vCartridgeGrain=position/);assert.match(shader.fragmentShader,/grainGradient/);assert.match(shader.vertexShader,/vCartridgeLocalNormal=normal/);assert.match(shader.fragmentShader,/vCartridgeGrain\*58\.0/);assert.match(shader.fragmentShader,/grainFade\*broadFace\*viewFade/);assert.match(shader.fragmentShader,/\.095\/max\(length\(grainSlope\)/);assert.match(shader.fragmentShader,/mix\(resinSide,resinBase,faceWeight\)/);assert.equal(shader.uniforms.resinFrequency.value,92);shell.dispose();
});

import * as THREE from 'three';
// Approved independent lab V6.1, B profile only.
export const MOTION_STICKER_PROFILE=Object.freeze({core:.24,halo:.075,width:.085,soft:.22});
export function motionStickerMaterial(baseline,motionUniform){
 const p=MOTION_STICKER_PROFILE;
 const material=new THREE.MeshBasicMaterial({map:baseline.map,color:baseline.color,toneMapped:false,side:baseline.side});
 material.onBeforeCompile=shader=>{
  shader.uniforms.labMotion=motionUniform;
  shader.vertexShader='varying vec2 vLabLocal; varying vec3 vLabNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   vLabLocal=vec2(position.x/1.80,position.y/2.5125);
   vLabNormal=normalize(normalMatrix*normal);
  `);
  shader.fragmentShader='uniform float labMotion; varying vec2 vLabLocal; varying vec3 vLabNormal;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   vec3 labN=normalize(vLabNormal);
   float labCenter=clamp(-.14+.61*labN.x-.36*labN.y,-.48,.48);
   float labDistance=abs(vLabLocal.x+.26*vLabLocal.y-labCenter);
   float labFace=smoothstep(.08,.35,abs(labN.z));
   float labStrength=.76+.24*(1.-abs(labN.z));
   float labCore=exp(-.5*pow(labDistance/${p.width.toFixed(3)},2.));
   float labHalo=exp(-.5*pow(labDistance/${p.soft.toFixed(3)},2.));
   float labAlpha=labFace*labStrength*(${p.core.toFixed(3)}*labCore+${p.halo.toFixed(3)}*labHalo);
   diffuseColor.rgb=mix(diffuseColor.rgb*.96,vec3(1.),labAlpha*labMotion);
  `);
 };
 material.customProgramCacheKey=()=> 'cartridge-motion-sticker-B-v6.1';
 return material;
}

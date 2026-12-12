import * as THREE from 'three';
import {Viewer} from './vendor/viewer.js';
import {paintFace} from './vendor/card-face.js';
import {LAB_PROFILES} from './light-lab-profile.js';

function experimentMaterial(baseline,variant){
 const p=LAB_PROFILES[variant];
 const material=new THREE.MeshBasicMaterial({map:baseline.map,color:baseline.color,toneMapped:false,side:baseline.side});
 material.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec2 vLabLocal; varying vec3 vLabNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   vLabLocal=vec2(position.x/1.80,position.y/2.5125);
   vLabNormal=normalize(normalMatrix*normal);
  `);
  shader.fragmentShader='varying vec2 vLabLocal; varying vec3 vLabNormal;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   vec3 labN=normalize(vLabNormal);
   float labCenter=clamp(-.14+.61*labN.x-.36*labN.y,-.48,.48);
   float labDistance=abs(vLabLocal.x+.26*vLabLocal.y-labCenter);
   float labFace=smoothstep(.08,.35,abs(labN.z));
   float labStrength=.76+.24*(1.-abs(labN.z));
   float labCore=exp(-.5*pow(labDistance/${p.width.toFixed(3)},2.));
   float labHalo=exp(-.5*pow(labDistance/${p.soft.toFixed(3)},2.));
   float labAlpha=labFace*labStrength*(${p.core.toFixed(3)}*labCore+${p.halo.toFixed(3)}*labHalo);
   diffuseColor.rgb=mix(diffuseColor.rgb*.96,vec3(1.),labAlpha);
  `);
 };
 material.customProgramCacheKey=()=> 'cartridge-light-lab-'+variant;
 return material;
}
const deg=180/Math.PI,rad=Math.PI/180;
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle))*deg;
export function mountLightLab(stage,onPose,base){
 const viewer=new Viewer(stage,{mouseDragOnly:true,enableWear:false,animateReset:false,modelURL:name=>base+name+'.glb'});
 let mesh=null,baseline=null,variants={},variant='B',version=0,disposed=false;
 function pose(){onPose({yaw:Math.round(wrap(viewer.yaw.rotation.y)),pitch:Math.round(viewer.pitch.rotation.x*deg)});}
 const rotate=viewer.rotate.bind(viewer),reset=viewer.reset.bind(viewer);
 viewer.rotate=(...args)=>{rotate(...args);pose();};
 viewer.reset=(...args)=>{reset(...args);pose();};
 function restore(){
  if(mesh&&baseline)mesh.material=baseline;
  for(const m of Object.values(variants))m.dispose();
  mesh=baseline=null;variants={};
 }
 function setVariant(next){
  variant=next;
  if(!mesh||!baseline)return;
  mesh.material=next==='A'?baseline:(variants[next]??=experimentMaterial(baseline,next));
  viewer.render();
 }
 function setPose(yaw,pitch){
  viewer.returnMotion=null;viewer.yaw.rotation.y=yaw*rad;
  viewer.pitch.rotation.x=Math.max(-1.32,Math.min(1.32,pitch*rad));viewer.render();pose();
 }
 return {
  async show(row){
   const token=++version;restore();
   const face=await paintFace({release:{id:row.id,gen:row.generation,name:row.name,english:row.name,regional:{},variants:{},original:row.artwork[0]||'',alternates:row.artwork.slice(1),whole:false},code:row.code||' ',region:row.region||'',fan:false,crop:false,language:'en',base:'',displayKind:'physical'+row.generation},false,672,true,false);
   if(disposed||version!==token)return false;
   await viewer.show({id:row.id,generation:row.generation,code:row.code||'',wear:0},face);
   if(disposed||version!==token)return false;
   mesh=viewer.yaw.getObjectByName('Sticker');baseline=mesh?.material;
   if(!baseline?.map)throw Error('卡带贴图未加载');
   setVariant(variant);pose();return !face.missingArtwork;
  },
  setVariant,setPose,
  destroy(){disposed=true;version++;restore();viewer.destroy();}
 };
}

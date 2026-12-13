import {referenceResin,RESIN_FREQUENCY,FRONT_MARKS} from '../reference-resin.js';
import * as THREE from 'three';

// Shared procedural studio, not an external HDR image. All coordinates stay
// fixed in scene space, so both the sticker and the contact reflections move
// relative to the rotating cartridge. PMREM is allocated once per viewer.
export function makeCartridgeEnvironment(renderer){
  const studio=new THREE.Scene();
  studio.background=new THREE.Color(.15,.16,.18);
  const panels=[];
  function panel(x,y,z,w,h,power,angle=0){
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(power,power,power),side:THREE.DoubleSide}));
    mesh.position.set(x,y,z);mesh.lookAt(0,0,0);mesh.rotateZ(angle);studio.add(mesh);panels.push(mesh);
  }
  panel(-3.4,2.0,5.2,2.1,5.0,2.8,-.25);
  panel(4.3,1.5,2.5,1.2,4.2,1.8,.18);
  panel(-2.7,3.4,-4.1,3.0,3.6,2.4,-.18);
  panel(0,-3.5,-2.0,3.8,1.2,.55);
  const pmrem=new THREE.PMREMGenerator(renderer);
  try{return pmrem.fromScene(studio,.035,.1,30);}
  finally{pmrem.dispose();for(const p of panels){p.geometry.dispose();p.material.dispose();}}
}

// A dedicated narrow source creates a readable specular band on the printed
// laminate. Keep the broad studio environment for the shell and contacts.
export const STICKER_LIGHT_PANEL=Object.freeze({
  width:.28,height:5.2,power:4.2,x:-3.4,y:2.0,z:5.2,angle:-.25
});
export function makeStickerEnvironment(renderer){
  const studio=new THREE.Scene();
  studio.background=new THREE.Color(.012,.014,.018);
  const {width,height,power,x,y,z,angle}=STICKER_LIGHT_PANEL;
  const panel=new THREE.Mesh(
    new THREE.PlaneGeometry(width,height),
    new THREE.MeshBasicMaterial({color:new THREE.Color(power,power,power),side:THREE.DoubleSide})
  );
  panel.position.set(x,y,z);panel.lookAt(0,0,0);panel.rotateZ(angle);studio.add(panel);
  const pmrem=new THREE.PMREMGenerator(renderer);
  try{return pmrem.fromScene(studio,.035,.1,30);}
  finally{pmrem.dispose();panel.geometry.dispose();panel.material.dispose();}
}

export function stickerMaterial(){
  const material=new THREE.MeshPhysicalMaterial({
    color:0xffffff,metalness:0,roughness:.76,clearcoat:.82,clearcoatRoughness:.055,
    envMapIntensity:.62,toneMapped:false
  });
  // Decouple the printed ink from the lighting of the transparent laminate.
  // A dark reflection environment must not dim the underlying artwork.
  // Only the indirect clearcoat lobe from the existing narrow strip is added.
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight = diffuseColor.rgb * 0.96;
      #ifdef USE_CLEARCOAT
        outgoingLight += min(clearcoatSpecularIndirect * material.clearcoat, vec3(0.45));
      #endif
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey=()=> 'cartridge-sticker-ink-and-strip-v1';
  return material;
}

const contacts=new Set(['material7','material8','material10','material11']);
export function classifyCartridgeMaterial(material){
  if(material.name==='material2')return 'shell';
  if(material.map&&contacts.has(material.name))return 'contact';
  return 'other';
}

// Three-dimensional deterministic value noise follows the actual plastic,
// including back, bevel and side wall. It needs no UVs, bitmap or wear marks.
// Filter the detail as its projected footprint shrinks to avoid shimmer.
const grainGLSL=`
varying vec3 vCartridgeGrain;
varying vec3 vCartridgeLocalNormal;
uniform float resinEnabled;
uniform vec3 resinBase;
uniform vec3 resinSide;
uniform float resinContrast;
uniform float resinFrequency;
float cartridgeHash(vec3 p){
  p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float cartridgeNoise(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(mix(cartridgeHash(i),cartridgeHash(i+vec3(1,0,0)),f.x),
                 mix(cartridgeHash(i+vec3(0,1,0)),cartridgeHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(cartridgeHash(i+vec3(0,0,1)),cartridgeHash(i+vec3(1,0,1)),f.x),
                 mix(cartridgeHash(i+vec3(0,1,1)),cartridgeHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
`;
const grainNormal=`
vec3 grainPoint=vCartridgeGrain*58.0;
float grainFootprint=max(length(dFdx(grainPoint)),length(dFdy(grainPoint)));
// Remove unresolved detail before it can shimmer. Keep the front/back resin
// texture, but strongly suppress the thin edge and grazing-angle normals.
float grainFade=1.0-smoothstep(.30,.85,grainFootprint);
float broadFace=smoothstep(.35,.85,abs(normalize(vCartridgeLocalNormal).z));
float viewFade=smoothstep(.15,.55,abs(normal.z));
float grainHeight=(cartridgeNoise(grainPoint)-.5)*.0012;
vec3 grainDX=dFdx(-vViewPosition),grainDY=dFdy(-vViewPosition);
vec3 grainR1=cross(grainDY,normal),grainR2=cross(normal,grainDX);
float grainDet=dot(grainDX,grainR1);
vec3 grainGradient=sign(grainDet)*(dFdx(grainHeight)*grainR1+dFdy(grainHeight)*grainR2);
// Normalize against the projected area with a bounded maximum slope.
vec3 grainSlope=grainGradient/max(abs(grainDet),1e-9);
grainSlope*=min(1.0,.095/max(length(grainSlope),1e-6));
normal=normalize(normal-grainSlope*grainFade*broadFace*viewFade);
`;
export function configureCartridgeMaterial(material){
  const kind=classifyCartridgeMaterial(material);
  if(kind==='shell'){
    material.roughness=.76;material.metalness=0;material.envMapIntensity=.75;
    const resin={resinEnabled:{value:0},resinBase:{value:new THREE.Color()},resinSide:{value:new THREE.Color()},resinContrast:{value:0},resinFrequency:{value:RESIN_FREQUENCY}};material.userData.referenceResin=resin;
    const previous=material.onBeforeCompile;
    material.onBeforeCompile=function(shader,renderer){
      previous?.call(this,shader,renderer);
      Object.assign(shader.uniforms,resin);
      shader.vertexShader='varying vec3 vCartridgeGrain; varying vec3 vCartridgeLocalNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvCartridgeGrain=position; vCartridgeLocalNormal=normal;');
      shader.fragmentShader=grainGLSL+shader.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+grainNormal).replace('#include <opaque_fragment>',`
      // Calibrated diffuse resin, with bounded object-space grain and stable
      // directional shading. Side/grazing detail fades before undersampling.
      if(resinEnabled>0.5){
        vec3 rp=vCartridgeGrain*resinFrequency;
        float fp=max(length(dFdx(rp)),length(dFdy(rp)));
        float grainMask=(1.0-smoothstep(.38,1.1,fp))*broadFace*viewFade;
        float grainValue=(cartridgeNoise(rp)-.5)*resinContrast*2.2*grainMask;
        float faceWeight=smoothstep(.18,.94,abs(normalize(vCartridgeLocalNormal).z));
        float shapeLight=0.92+0.08*abs(normal.z);
        float detailLight=clamp(dot(outgoingLight,vec3(.2126,.7152,.0722))/max(dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)),.001),.3,1.3);
        float relief=mix(1.0,detailLight,mix(.18,.035,faceWeight));
        outgoingLight=mix(resinSide,resinBase,faceWeight)*shapeLight*relief*(1.0+grainValue);
      }
      #include <opaque_fragment>
      `);
    };
    material.customProgramCacheKey=()=> 'cartridge-matte-grain-v4-icc-reference';
  }else if(kind==='contact'){
    material.roughness=.30;material.metalness=.87;material.envMapIntensity=1.1;
  }
  material.needsUpdate=true;
}

// These two front meshes share material3 with the seam and rear marks in the
// pinned GLBs. Clone only their material: never recolor the shared original.
export function configureCartridgeFrontMark(node){
  if(!node.isMesh||Array.isArray(node.material)||node.material.name!=='material3')return;
  const kind=Object.keys(FRONT_MARKS).find(key=>FRONT_MARKS[key].mesh===node.name);
  if(!kind)return;
  const m=node.material.clone();
  const mark={kind,enabled:{value:0},color:{value:new THREE.Color()}};
  m.userData.frontMark=mark;
  m.onBeforeCompile=shader=>{
    shader.uniforms.frontMarkEnabled=mark.enabled;
    shader.uniforms.frontMarkColor=mark.color;
    shader.fragmentShader='uniform float frontMarkEnabled; uniform vec3 frontMarkColor;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      // At rest the flat front matches the shelf swatch. As the model turns,
      // smoothly restore its original physical illumination and depth.
      if(frontMarkEnabled>0.5){
        float frontWeight=smoothstep(.78,.995,normal.z);
        outgoingLight=mix(outgoingLight,frontMarkColor,frontWeight);
      }
      #include <opaque_fragment>
    `);
  };
  m.customProgramCacheKey=()=> 'cartridge-front-mark-v1';
  node.material=m;
}
export function applyReferenceResin(model,gen,theme,enabled){const p=referenceResin(gen,theme);model.traverse(node=>{if(!node.isMesh)return;for(const m of [].concat(node.material)){
  const mark=m.userData?.frontMark;
  if(mark){mark.enabled.value=enabled?1:0;mark.color.value.set(p[mark.kind]);}
  const u=m.userData?.referenceResin;if(!u)continue;u.resinEnabled.value=enabled?1:0;u.resinBase.value.set(p.base);u.resinSide.value.set(p.side);u.resinContrast.value=p.contrast;
}});}

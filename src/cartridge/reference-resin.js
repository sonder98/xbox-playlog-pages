// V6.6: Display P3 reference JPEGs converted through their embedded ICC profiles to sRGB.
// Light values are reference-image medians; dark values preserve silhouette.
export const REFERENCE_RESIN=Object.freeze({
 1:Object.freeze({light:'#353535',dark:'#272727',sideLight:'#2b2b2b',sideDark:'#202020',seam:'#242424',slot:'#151516',arrow:'#151516',contrast:.24}),
 2:Object.freeze({light:'#f23033',dark:'#ed3033',sideLight:'#c32729',sideDark:'#bf2629',seam:'#b22427',slot:'#50090e',arrow:'#50090e',contrast:.085})
});
// Both pinned NSVault models share these front mark bounds, projected onto
// the 664 x 984 shelf silhouette. The label occludes the bottom of the slot.
export const FRONT_MARKS=Object.freeze({
 slot:Object.freeze({mesh:'node410',x:236,y:49,width:200,height:29,radius:7}),
 arrow:Object.freeze({mesh:'node411',left:277,right:395,top:901,tipX:336,tipY:949})
});
export const RESIN_FREQUENCY=92;
export function referenceResin(gen,theme='light'){
 const p=REFERENCE_RESIN[gen===2?2:1],dark=theme==='dark';
 return {...p,base:dark?p.dark:p.light,side:dark?p.sideDark:p.sideLight};
}
export function srgbToLinear(x){return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}
export function linearToSrgb(x){x=Math.max(0,Math.min(1,x));return x<=.0031308?x*12.92:1.055*x**(1/2.4)-.055;}
export function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);}

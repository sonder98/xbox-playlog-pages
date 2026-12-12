// V6.6: Display P3 reference JPEGs converted through their embedded ICC profiles to sRGB.
// Light values are reference-image medians; dark values preserve silhouette.
export const REFERENCE_RESIN=Object.freeze({
 1:Object.freeze({light:'#353535',dark:'#272727',sideLight:'#2b2b2b',sideDark:'#202020',seam:'#242424',slot:'#292929',arrow:'#252525',contrast:.24}),
 2:Object.freeze({light:'#f23033',dark:'#ed3033',sideLight:'#c32729',sideDark:'#bf2629',seam:'#b22427',slot:'#b8292b',arrow:'#a21c20',contrast:.085})
});
export const RESIN_FREQUENCY=92;
export function referenceResin(gen,theme='light'){
 const p=REFERENCE_RESIN[gen===2?2:1],dark=theme==='dark';
 return {...p,base:dark?p.dark:p.light,side:dark?p.sideDark:p.sideLight};
}
export function srgbToLinear(x){return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}
export function linearToSrgb(x){x=Math.max(0,Math.min(1,x));return x<=.0031308?x*12.92:1.055*x**(1/2.4)-.055;}
export function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);}

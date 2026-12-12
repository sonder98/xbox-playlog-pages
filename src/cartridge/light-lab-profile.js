// Experimental, intentionally art-directed laminate response. Only the lab
// imports this module. The base print is not a light receiver.
export const LAB_PROFILES=Object.freeze({
 B:Object.freeze({core:.24,halo:.075,width:.085,soft:.22}),
 C:Object.freeze({core:.37,halo:.105,width:.105,soft:.25})
});
export function bandPosition(nx,ny){return Math.max(-.48,Math.min(.48,-.14+.61*nx-.36*ny));}
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function bandAlpha(profile,x,y,nx,ny,nz){
 const p=LAB_PROFILES[profile],d=Math.abs(x+.26*y-bandPosition(nx,ny));
 const face=smooth(.08,.35,Math.abs(nz));
 const strength=.76+.24*(1-Math.abs(nz));
 return face*strength*(p.core*Math.exp(-.5*(d/p.width)**2)+p.halo*Math.exp(-.5*(d/p.soft)**2));
}

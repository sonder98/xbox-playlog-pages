/** Safari root rubber-banding can displace a fixed bar by the negative viewport offset. */
export function mobileNavBounceInset(scrollY:number,viewportTop:number){
 return Math.max(0,Number.isFinite(scrollY)?-scrollY:0,Number.isFinite(viewportTop)?-viewportTop:0);
}

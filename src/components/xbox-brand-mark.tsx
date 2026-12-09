import {XBOX_SPHERE_PATH} from '../xbox-brand-path';

/** Transparent Xbox symbol, inheriting the surrounding control's foreground. */
export function XboxLogoMark({className}:{className?:string}){
 return <svg className={className} xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 28 28"
  aria-hidden="true" focusable="false">
  <path d={XBOX_SPHERE_PATH} fill="currentColor"/>
 </svg>;
}

/** Mythic cards use the same transparent symbol, kept inline for instant rendering. */
export function XboxBrandMark(){
 return <XboxLogoMark className="mythic-xbox-mark"/>;
}

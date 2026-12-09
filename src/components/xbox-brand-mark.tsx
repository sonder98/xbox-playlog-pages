import {XBOX_SPHERE_PATH} from '../xbox-brand-path';

/** Shared monochrome Xbox logo: a black sphere mark on a white rounded tile. */
export function XboxLogoMark({className}:{className?:string}){
 return <svg className={className} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"
  aria-hidden="true" focusable="false">
  <rect width="512" height="512" rx="110" fill="#fff"/>
  <path d={XBOX_SPHERE_PATH} transform="translate(64 64) scale(16)" fill="#000"/>
 </svg>;
}

/** Mythic cards use the exact same mark, kept inline for instant rendering. */
export function XboxBrandMark(){
 return <XboxLogoMark className="mythic-xbox-mark"/>;
}

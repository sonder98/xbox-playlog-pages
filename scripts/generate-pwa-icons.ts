import fs from 'node:fs/promises';
import sharp from 'sharp';
import {XBOX_SPHERE_PATH} from '../src/xbox-brand-path.ts';

// Match the website's monochrome Xbox logo: black sphere on a white tile.
// Maskable icons use a slightly smaller symbol inside the OS-safe area.
function iconSvg(maskable=false){
 const logoSize=maskable?352:384;
 const offset=(512-logoSize)/2;
 const background=maskable
  ?'<rect width="512" height="512" fill="#fff"/>'
  :'<rect x="15" y="15" width="482" height="482" rx="110" fill="#fff"/>';
 return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  ${background}
  <path d="${XBOX_SPHERE_PATH}" transform="translate(${offset} ${offset}) scale(${logoSize/24})" fill="#000"/>
 </svg>`;
}

await fs.mkdir('public',{recursive:true});
const artwork=Buffer.from(iconSvg());
const maskedArtwork=Buffer.from(iconSvg(true));
// Preserve legacy URLs for installed shortcuts while publishing fresh v4 URLs
// so browsers and home-screen installations cannot keep the previous green icon.
const icons=[
 [192,'pwa-192.png',artwork],
 [512,'pwa-512.png',artwork],
 [180,'apple-touch-icon.png',artwork],
 [192,'pwa-192-v2.png',artwork],
 [512,'pwa-512-v2.png',artwork],
 [180,'apple-touch-icon-v2.png',artwork],
 [192,'pwa-192-v3.png',artwork],
 [512,'pwa-512-v3.png',artwork],
 [180,'apple-touch-icon-v3.png',artwork],
 [192,'pwa-maskable-192-v3.png',maskedArtwork],
 [512,'pwa-maskable-512-v3.png',maskedArtwork],
 [192,'pwa-192-v4.png',artwork],
 [512,'pwa-512-v4.png',artwork],
 [180,'apple-touch-icon-v4.png',artwork],
 [192,'pwa-maskable-192-v4.png',maskedArtwork],
 [512,'pwa-maskable-512-v4.png',maskedArtwork]
] as const;
await Promise.all(icons.map(async ([size,name,source])=>{
 await sharp(source).resize(size,size).png().toFile('public/'+name);
}));
console.log('Generated monochrome Xbox PWA (any + maskable) and iOS icons');

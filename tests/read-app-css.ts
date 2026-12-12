import {readFileSync} from 'node:fs';
/** Static style assertions read the same ordered sources as the bundler. */
export function readAppCss(){
 const root=new URL('../src/style.css',import.meta.url),manifest=readFileSync(root,'utf8');
 return manifest.replace(/^@import '(.\/styles\/[^']+\.css)';\n?/gm,(_match,relative)=>readFileSync(new URL(relative,root),'utf8'));
}

import {defineConfig} from 'vite';
import {readFileSync} from 'node:fs';
import react from '@vitejs/plugin-react';
import {execFileSync} from 'node:child_process';

// Build ID changes whenever new site code is deployed, while encrypted Xbox
// data continues to refresh independently without a full reload.
const version=process.env.GITHUB_SHA?.slice(0,12)||
 execFileSync('git',['rev-parse','--short=12','HEAD'],{encoding:'utf8'}).trim();
export default defineConfig({
 base:process.env.PLAYLOG_BASE||'/xbox-playlog-pages/',
 plugins:[
  react(),
  {name:'playlog-version-check',generateBundle(){
   const pkg=JSON.parse(readFileSync('package.json','utf8'));
   for(const name of Object.keys(pkg.dependencies).filter(n=>n.startsWith('@fontsource/'))){
    this.emitFile({type:'asset',fileName:'licenses/'+name.split('/')[1]+'.txt',source:readFileSync('node_modules/'+name+'/LICENSE')});
   }
   this.emitFile({type:'asset',fileName:'version.json',source:JSON.stringify({version})});
  }}
 ],
 define:{__PLAYLOG_BUILD_ID__:JSON.stringify(version),__MYTHIC_BADGE_DATA__:JSON.stringify('data:image/png;base64,'+readFileSync('public/mythic-unlocked.png').toString('base64'))},
 build:{assetsInlineLimit:file=>/\.woff2?$/.test(file)?false:undefined,rollupOptions:{input:{main:'index.html',nintendoPreview:'nintendo-preview.html'}}},
 server:{allowedHosts:['terminal.local']}
});

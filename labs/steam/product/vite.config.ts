import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
export default defineConfig({root:resolve('labs/steam/product'),base:'/',publicDir:false,plugins:[react()],define:{__PLAYLOG_BUILD_ID__:JSON.stringify(process.env.GITHUB_SHA?.slice(0,12)||'steam-lab')},build:{outDir:resolve(process.env.STEAM_LAB_BUILD_DIR||'dist-steam-lab'),emptyOutDir:true,assetsInlineLimit:file=>/\.woff2?$/.test(file)?false:undefined}});

import {readAppCss} from './read-app-css.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('PWA installs as a standalone app at both GitHub subpath and hosting root',()=>{
 const manifest=JSON.parse(readFileSync('public/manifest.webmanifest','utf8'));
 assert.equal(manifest.name,'GameTime');
 assert.equal(manifest.short_name,'GameTime');
 assert.deepEqual(manifest.icons.map((icon:any)=>icon.src),[
  'pwa-192-v4.png','pwa-512-v4.png','pwa-maskable-192-v4.png','pwa-maskable-512-v4.png'
 ]);
 assert.deepEqual(manifest.icons.map((icon:any)=>icon.purpose),['any','any','maskable','maskable']);
 assert.equal(manifest.display,'standalone');
 assert.equal(manifest.start_url,'./');
 assert.equal(manifest.scope,'./');
 assert.ok(manifest.icons.some((icon:any)=>icon.sizes==='192x192'));
 assert.ok(manifest.icons.some((icon:any)=>icon.sizes==='512x512'));
 const html=readFileSync('index.html','utf8');
 assert.ok(html.includes('%BASE_URL%manifest.webmanifest'));
 assert.ok(html.includes('%BASE_URL%apple-touch-icon-v4.png'));
 assert.ok(html.includes('apple-mobile-web-app-title" content="GameTime"'));
 assert.ok(html.includes('<title>GameTime</title>'));
 const vite=readFileSync('vite.config.ts','utf8');
 assert.ok(vite.includes("process.env.PLAYLOG_BASE||'/xbox-playlog-pages/'"));
});
test('PWA never caches encrypted private snapshots or authorization state',()=>{
 const worker=readFileSync('public/sw.js','utf8');
 assert.ok(worker.includes('isRecord(url)'));
 assert.ok(worker.includes("if (!withinApp(url) || isRecord(url)"));
 assert.ok(!worker.includes("cache.addAll(['vault.json'"));
 assert.ok(worker.includes('request.mode === \'navigate\''));
 assert.match(worker,/url\.pathname\.endsWith\('\/cartridge-catalog\.json'\)[\s\S]*?fetch\(new Request\(request,\{cache:'no-cache'\}\)\)/);
 assert.ok(worker.includes("store(SHELL, request, response, 48)"));
 assert.ok(worker.includes("const IMAGES = 'playlog-pwa-v1-art'"));
 const entry=readFileSync('src/main.tsx','utf8');
 assert.ok(entry.includes("navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js?v=13'"));
 assert.ok(entry.includes("updateViaCache:'none'"));
 assert.ok(entry.includes("void loadCartridgeCatalog(import.meta.env.BASE_URL)"));
 assert.ok(worker.includes('await cache.put(APP.href,response)'));
 assert.doesNotMatch(entry,/controllerchange/);
 assert.ok(worker.indexOf('const copy=response.clone();')<worker.indexOf('const cache = await caches.open(cacheName)'));
 assert.match(worker,/cached.then\(hit=>hit\|\|fetch/);
});
test('PWA icons are generated from local SVG via existing Sharp dependency',()=>{
 const build=JSON.parse(readFileSync('package.json','utf8')).scripts.build;
 assert.ok(build.startsWith('node --experimental-strip-types scripts/generate-pwa-icons.ts'));
 const generator=readFileSync('scripts/generate-pwa-icons.ts','utf8');
 for(const file of ['pwa-192-v4.png','pwa-512-v4.png','apple-touch-icon-v4.png',
  'pwa-maskable-192-v4.png','pwa-maskable-512-v4.png','pwa-192-v2.png','apple-touch-icon.png'])
  assert.ok(generator.includes(file),file);
 assert.ok(generator.includes("import {XBOX_SPHERE_PATH} from '../src/xbox-brand-path.ts'"));
 assert.ok(generator.includes('fill="#fff"'));
 assert.ok(generator.includes('fill="#000"'));
 assert.doesNotMatch(generator,/fill="#107c10"|fill="#0f1210"|XBOX PLAYLOG/);
 const brandMark=readFileSync('src/components/xbox-brand-mark.tsx','utf8');
 assert.ok(brandMark.includes('d={XBOX_SPHERE_PATH}'));
 assert.doesNotMatch(brandMark,/<rect\b/);
 assert.ok(brandMark.includes('viewBox="-2 -2 28 28"'));
 assert.ok(brandMark.includes('d={XBOX_SPHERE_PATH} fill="currentColor"'));
 const platformMark=readFileSync('src/components/platform-mark.tsx','utf8');
 assert.ok(platformMark.includes('return <XboxLogoMark className={className}/>'));
 const platformFilter=readFileSync('src/components/platform-filter.tsx','utf8');
 assert.ok(platformFilter.includes('<XboxLogoMark/>'));
 assert.doesNotMatch(platformFilter,/XBOX_SPHERE_PATH/);
 const dashboard=readFileSync('src/dashboard.tsx','utf8');
 assert.ok(dashboard.includes('<span className="brand-icon"><XboxLogoMark className="brand-xbox-mark"/></span>'));
 const worker=readFileSync('public/sw.js','utf8');
 assert.ok(worker.includes("const VERSION = 'playlog-pwa-v20'"));
 assert.ok(worker.includes("fetch(new Request(request,{cache:'no-store'}))"));
 assert.doesNotMatch(worker,/client\.navigate\(/);
 assert.doesNotMatch(readFileSync('src/main.tsx','utf8'),/location.reload/);
 const sphere=readFileSync('src/xbox-brand-path.ts','utf8');
 assert.ok(sphere.includes("export const XBOX_SPHERE_PATH="));
});

test('Pages deploy waits for artifact indexing with read permission',()=>{
 const workflow=readFileSync('.github/workflows/pages.yml','utf8');
 assert.match(workflow,/permissions:\s*\n\s*contents: write\s*\n\s*actions: read/);
 assert.match(workflow,/Wait for Pages artifact indexing/);
 assert.match(workflow,/actions\/runs\/\$\{GITHUB_RUN_ID\}\/artifacts/);
});

test('standalone iOS uses a non-layout, theme-matched top edge rather than translucent system chrome',()=>{
 const html=readFileSync('index.html','utf8');
 assert.match(html,/name="apple-mobile-web-app-status-bar-style" content="default"/);
 assert.doesNotMatch(html,/black-translucent/);
 assert.match(html,/<body><div class="pwa-top-edge" aria-hidden="true"><\/div><div id="root">/);
 const css=readAppCss();
 const edge=css.match(/\.pwa-top-edge\s*\{([^}]+)\}/)?.[1]||'';
 for(const rule of ['display:none','position:fixed','top:0','left:0','right:0','height:12px','pointer-events:none','background-color:var(--bg)','background-clip:text'])assert.ok(edge.includes(rule),rule);
 assert.match(css,/@media\s*\(display-mode:standalone\)\s*\{\s*\.pwa-top-edge\s*\{display:block;\}/);
});

test('auxiliary freshness markers bypass the public shell cache',()=>{const worker=readFileSync('public/sw.js','utf8');assert.match(worker,/nintendo-status\|playstation-status/);});

test('Steam private data bypasses service worker and immutable media uses its own artwork cache',()=>{const worker=readFileSync('public/sw.js','utf8');assert.match(worker,/steam-vault/);assert.match(worker,/steam-status/);assert.match(worker,/steam:768/);assert.match(worker,/return 'steam'/);});

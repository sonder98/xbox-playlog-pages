import {getPasswords,readVault} from './password.ts';
import {encryptVault} from '../src/crypto.ts';
import {validateRecord} from '../src/data.ts';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
let server,browser;
try{
 const {old,target}=getPasswords(process.env);
 const response=await fetch('https://sonder98.github.io/xbox-playlog-pages/vault.json',{cache:'no-store',signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error('Snapshot unavailable');
 const data=await readVault(await response.json(),old,target);
 const record=validateRecord([...data.records].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0]);
 const game=record.games.find(g=>/^(Stardew Valley|星露谷物语)$/i.test(g.name));
 if(game?.achievements?.length!==49)throw Error('Incomplete game');
 const pair=game.achievements.filter(a=>a.name==='星之果实的神秘'||a.name==='渔夫'||/^mystery of the stardrops$|^fisherman$/i.test(a.name)).sort((a,b)=>a.rarity-b.rarity);
 if(pair.length!==2)throw Error('Pair unavailable');
 const password='local-lab-fixture-only';
 const envelope=await encryptVault({records:[{id:'lab-audit',at:new Date().toISOString(),profile:{xuid:'123456',gamertag:'Lab',avatar:''},games:[game],source:'Xbox',warnings:[]}]},password,2);
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4173'],{stdio:'ignore'});
 const base='http://127.0.0.1:4173/xbox-playlog-pages/';
 let ready=false;
 for(let i=0;i<40;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}
 if(!ready)throw Error('Preview not ready');
 browser=await chromium.launch();
 for(const viewport of [{width:390,height:844},{width:1440,height:1000}]){
  const context=await browser.newContext({viewport,isMobile:viewport.width===390,hasTouch:viewport.width===390,serviceWorkers:'block'});
  const page=await context.newPage();
  await page.route('**/vault.json*',route=>route.fulfill({json:envelope}));
  await page.route('**/*',route=>route.request().url().startsWith(base)||route.request().url().includes('127.0.0.1:4173')?route.fallback():route.abort());
  await page.goto(base+'?stardew-wall-lab=1',{waitUntil:'domcontentloaded'});
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
  const lab=page.getByRole('dialog',{name:'星露谷成就墙实验室'});
  await lab.waitFor({timeout:30000});
  for(const mode of ['current','bands','adaptive']){
   await lab.getByRole('button',{name:new RegExp('^'+({current:'A',bands:'B',adaptive:'C'}[mode])+' ·')}).click();
   const wall=lab.locator('.stardew-lab-wall[data-mode="'+mode+'"]');
   await wall.waitFor();
   if(await wall.locator('button[data-size]').count()!==49)throw Error('Missing tiles');
   const geometry=[];
   for(const award of pair){
    const item=wall.locator('button[data-rarity="'+award.rarity+'"]');
    const boxes=await item.evaluateAll(els=>els.map(el=>({label:el.getAttribute('aria-label'),size:Number(el.dataset.size),width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})));
    const box=boxes.find(b=>b.label.startsWith(award.name+' '));
    if(!box)throw Error('Target tile unavailable');
    geometry.push(box);
   }
   if(mode!=='current'&&!(geometry[0].size>geometry[1].size&&geometry[0].width>geometry[1].width&&geometry[0].height>geometry[1].height))throw Error('Rendered separation failed');
   console.log('LAB_RENDER '+JSON.stringify({viewport:viewport.width,mode,rare:{size:geometry[0].size,width:Math.round(geometry[0].width),height:Math.round(geometry[0].height)},common:{size:geometry[1].size,width:Math.round(geometry[1].width),height:Math.round(geometry[1].height)}}));
  }
  await context.close();
 }
}catch{console.error('Real-catalog lab render check did not complete. No private snapshot or unlock data was written.');process.exitCode=1;}
finally{await browser?.close();server?.kill();}

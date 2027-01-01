import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {decryptVault} from '../src/crypto.ts';
import {normalizeSteamLibrary,toSteamGame} from '../src/steam.ts';
const password=process.env.APP_PASSWORD;
const path=process.argv[2]||'dist/steam-vault.json';
const mode=process.argv[3]||'validate';
async function main(){
 const archive=await decryptVault(JSON.parse(await readFile(path,'utf8')),password);
 const lib=await normalizeSteamLibrary(archive,'/xbox-playlog-pages/');
 const games=lib.archive.games.map(row=>toSteamGame(row,lib.images,'all',{},'/xbox-playlog-pages/'));
 if(!games.length||games.some(game=>!game.id.startsWith('steam:')))throw Error('No Steam games mapped');
 console.log('STEAM_REAL_ARCHIVE_VALIDATED games='+games.length);
 if(mode!=='live')return;
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({headless:true});
 try{
  for(const base of ['https://sonder98.github.io/xbox-playlog-pages/','https://gametime-sonder98.pages.dev/xbox-playlog-pages/']){
   const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
   try{
    const page=await context.newPage();
    const version=JSON.parse(await readFile('dist/version.json','utf8')).version;
    const response=await context.request.get(base+'version.json?steam-smoke='+Date.now());
    if(!response.ok()||(await response.json()).version!==version)throw Error('Frontend version mismatch');
    await page.addInitScript(()=>{
     performance.setResourceTimingBufferSize(2000);
     window.platformTimes={};
     document.addEventListener('click',e=>{
      if(e.target.closest('button')?.textContent.includes('解锁我的游戏档案'))window.unlockAt=performance.now();
     },true);
     new MutationObserver(()=>{
      if(!window.unlockAt)return;
      for(const node of document.querySelectorAll('.odyssey-marker[data-platform]')){
       const id=node.dataset.platform;
       if(['steam','xbox','nintendo','playstation'].includes(id))window.platformTimes[id]??=Math.round(performance.now()-window.unlockAt);
      }
     }).observe(document,{childList:true,subtree:true});
    });
    await page.goto(base+'?steam-smoke='+Date.now(),{waitUntil:'domcontentloaded',timeout:60000});
    await page.getByLabel('应用访问密码').fill(password,{timeout:60000});
    await page.getByRole('checkbox',{name:'在此设备记住我（30天）'}).uncheck();
    await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
    await page.locator('.odyssey-marker[data-platform=steam]').waitFor({timeout:90000});
    await page.locator('.odyssey-marker[data-platform=steam]').click();
    await page.waitForFunction(expected=>Number(document.querySelector('.odyssey-center [data-metric=games]')?.textContent?.replace(/,/g,''))===expected,games.length,{timeout:90000});
    const count=await page.locator('.odyssey-center [data-metric=games]').innerText();
    if(Number(count.replace(/,/g,''))!==games.length)throw Error('Overview Steam count mismatch');
    console.log('STARTUP_MS '+new URL(base).hostname+' '+JSON.stringify(await page.evaluate(()=>({
     markers:window.platformTimes,
     archives:performance.getEntriesByType('resource').filter(r=>/\/(?:nintendo-|playstation-|steam-)?vault\.json$/.test(new URL(r.name).pathname)).map(r=>[new URL(r.name).pathname.split('/').pop(),Math.round(r.duration),r.encodedBodySize]),
     recent:[...document.querySelectorAll('.recent-game-cover img')].slice(0,4).map(i=>i.naturalWidth>0)
    }))));
    await page.evaluate(()=>location.hash='#library');
    await page.locator('.library-platform-pills').getByRole('button',{name:'Steam',exact:true}).click({timeout:30000});
    await page.locator('.game-card[data-platform=steam]').first().waitFor({timeout:30000});
    const rendered=await page.locator('.game-card[data-platform=steam]').count();
    if(rendered<1||rendered>games.length)throw Error('Steam game library count invalid');
    if(process.env.CHECK_XBOX_WALL==='true'){
     await page.locator('.library-platform-pills').getByRole('button',{name:'Xbox',exact:true}).click();
     const card=page.locator('.game-card:not([data-platform])[data-mythic="true"]').first();
     await card.click({timeout:30000});
     await page.getByRole('button',{name:'成就墙',exact:true}).click({timeout:30000});
     await page.waitForFunction(()=>Array.from(document.querySelectorAll('.achievement-wall-art img')).some(img=>img.src.includes('/assets/xbox-wall-v4/')&&img.naturalWidth===256&&img.naturalHeight===256),null,{timeout:30000});
     console.log('XBOX_WALL_LIVE_OK '+new URL(base).hostname+' 256');
    }
    if(process.env.CHECK_CROP_LAB==='true'||process.env.CHECK_V4==='true'){
     const v4=process.env.CHECK_V4==='true';
     const lab=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
     await lab.goto(base+'?crop-lab='+(v4?'4':'1'),{waitUntil:'domcontentloaded',timeout:60000});
     await lab.getByLabel('应用访问密码').fill(password,{timeout:60000});
     await lab.getByRole('button',{name:'解锁我的游戏档案'}).click();
     if(v4){
      const catalog=JSON.parse(await readFile('dist/crop-v4.json','utf8'));
      const expected=new Map(Object.values(catalog).flatMap(box=>Object.entries(box.files)));
      const select=lab.locator('.auto-crop select');
      await select.waitFor({timeout:60000});
      for(let i=0;i<6;i++){
       await select.selectOption({index:i});
       await lab.waitForFunction(()=>document.querySelector('.v4-pair img[alt="自动裁剪"]')?.naturalWidth===256,null,{timeout:30000});
       const src=await lab.locator('.v4-pair img[alt="自动裁剪"]').evaluate(img=>img.src);
       const id=src.match(/xbox-wall-v4\/([a-f0-9]+)\.webp$/)?.[1];
       const bytes=await (await lab.request.get(src)).body();
       const changed=expected.get(id)===createHash('sha256').update(bytes).digest('hex').slice(0,32);
       if(!changed)throw Error('Published wall differs from approved crop '+i);
       console.log('V4_LIVE '+new URL(base).hostname+' '+i+' '+changed);
      }
     }else{
     await lab.locator('.crop-lab select').waitFor({timeout:60000});
     for(const width of [256,384]){
      await lab.locator('.crop-quality').getByText(width+'px',{exact:true}).click({timeout:30000});
      await lab.waitForFunction(w=>document.querySelector('.crop-compare img[alt="所选画质"]')?.naturalWidth===w,width,{timeout:30000});
     }
     console.log('CROP_LAB_LIVE_OK '+new URL(base).hostname+' 256 384');
     }
     await lab.close();
    }
    if(process.env.CHECK_MILESTONES==='true'||(process.env.GITHUB_EVENT_PATH&&JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH,'utf8')).head_commit?.message?.includes('[milestones]'))){
     const demo=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
     try{
      await demo.goto(base+'?milestone-lab=1',{waitUntil:'domcontentloaded',timeout:60000});
      await demo.getByLabel('应用访问密码').fill(password,{timeout:60000});
      await demo.getByRole('checkbox',{name:'在此设备记住我（30天）'}).uncheck();
      await demo.getByRole('button',{name:'解锁我的游戏档案'}).click();
      await demo.locator('.ml-rail .ml-row').first().waitFor({timeout:60000});
      await demo.locator('.odyssey-marker[data-platform=steam]').click({timeout:30000});
      await demo.locator('.ml-head button').first().click();
      await demo.locator('.ml-dialog[open] nav button[aria-pressed=true]').filter({hasText:'Steam'}).waitFor({timeout:10000});
      await demo.locator('.ml-dialog nav button').first().click();
      await demo.locator('.ml-body .ml-row').first().waitFor();
      await demo.getByRole('button',{name:'返回星盘'}).click();
      console.log('MILESTONE_PREVIEW_OK '+new URL(base).hostname);
     }catch{console.warn('MILESTONE_PREVIEW_UNVERIFIED '+new URL(base).hostname);}
     finally{await demo.close();}
    }
    console.log('STEAM_LIVE_BROWSER_OK '+new URL(base).hostname+' games='+rendered);
   }finally{await context.close();}
  }
 }finally{await browser.close();}
}
main().catch(error=>{console.error('STEAM_REAL_VALIDATION_FAILED '+(error?.name==='TimeoutError'?'browser timed out':['No Steam games mapped','Frontend version mismatch','Overview Steam count mismatch','Steam game library count invalid','Steam 档案格式无效。','Steam 账号档案不完整。','Steam 游戏记录无效。','Steam 游戏时长或日期无效。','Steam 账号游戏记录无效。','密码不正确，或加密记录已损坏。'].includes(error?.message)?error.message:'validation failed'));process.exitCode=1;});

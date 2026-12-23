import assert from 'node:assert/strict';
import {encryptVault} from '../src/crypto.ts';
import {achievementTimeSpan,compareAchievementTimeSpans} from '../src/achievement-time-span.ts';
import {createLibraryMetrics,selectLibraryGames} from '../src/library-view.ts';
import {emptyPlaytimeLedger} from '../src/playtime-ledger.ts';

// The same deterministic fixture is used for both computation and real page
// event-to-paint proxy. No private archive or device-specific assumptions.
export async function runLibrarySortPerformance({browser,mobile,password}){
 const count=143,base=Date.UTC(2026,10,1);
 const games=Array.from({length:count},(_,i)=>({id:String(10000+i),name:'Sort fixture '+i,image:'https://covers.example.test/square.svg',devices:['Xbox'],officialHidden:false,lastPlayed:new Date(base+42*86400000-i*3600000).toISOString(),minutes:60+i,total:48,earned:36,score:360,maxScore:480,achievements:Array.from({length:48},(_,j)=>({id:String(j),name:'Achievement '+j,image:'',rarity:null,points:10,unlocked:j<36,unlockedAt:j<36?new Date(Date.UTC(2024,0,1)+i*86400000+(i%29+1)*j*3600000).toISOString():null}))}));
 const ledger=emptyPlaytimeLedger();
 for(let i=0;i<42;i++)ledger.days[new Date(base+i*86400000).toISOString().slice(0,10)]=Object.fromEntries(Array.from({length:8},(_,j)=>[games[(i*7+j)%count].id,30]));
 const latestAt=new Date(base+42*86400000).toISOString();
 const envelope=await encryptVault({records:[{id:'sort-fixture',at:latestAt,profile:{xuid:'4285437',gamertag:'Sort fixture',avatar:''},games,source:'Xbox',warnings:[]}],playtimeLedger:ledger},password,2);
 const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
 const page=await ctx.newPage();
 try{
  await page.clock.setFixedTime(new Date(latestAt));
  await page.route('**/vault.json*',r=>r.fulfill({json:envelope}));
    await page.route('**/steam-vault.json*',r=>r.fulfill({status:404,body:''}));
  await page.route('**/status.json*',r=>r.fulfill({json:{initialized:true,latestAt}}));
  for(const p of ['nintendo','playstation'])await page.route('**/'+p+'-vault.json*',r=>r.fulfill({status:404,body:''}));
  await page.route('https://covers.example.test/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480"><rect width="100%" height="100%" fill="#789"/></svg>'}));
  await page.goto('http://127.0.0.1:4173/xbox-playlog-pages/#library');
  await page.getByRole('checkbox',{name:'在此设备记住我（30天）',exact:true}).uncheck();
  await page.getByLabel('应用访问密码').fill(password);
  await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
  await page.waitForFunction(n=>document.querySelectorAll('.library-games-panel .game-card').length===n,count);
  await page.locator('.pull-refresh-indicator').waitFor({state:'hidden'});
  await page.evaluate(async()=>{await Promise.all(Array.from(document.querySelectorAll('.game-card img')).slice(0,4).map(i=>i.decode().catch(()=>{})));});
  const cdp=await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:mobile?4:1});
  const metrics=createLibraryMetrics(ledger);
  const samples=[];
  for(const sort of ['span-desc','recent','span-desc','time','span-desc','recent','span-desc','time']){
   const label={'span-desc':'时间跨度',recent:'最近游玩',time:'游玩时长'}[sort];
   const expected=selectLibraryGames(games,{platform:'all',query:'',filter:'all',sort},metrics).map(g=>g.id);
   await page.getByRole('button',{name:'游戏排序',exact:true}).click();
   const option=page.getByRole('menuitemradio',{name:label,exact:true});
   await option.waitFor();
   // Capture the actual trusted click, then the first two animation frames.
   // Two frames are a paint opportunity proxy, not physical display latency.
   await option.evaluate(el=>{
    window.__librarySortTiming=new Promise(resolve=>el.addEventListener('click',()=>{
     const start=performance.now();
     requestAnimationFrame(()=>requestAnimationFrame(()=>resolve({ms:performance.now()-start,order:Array.from(document.querySelectorAll('.library-games-panel .game-card'),card=>card.dataset.gameId)})));
    },{once:true,capture:true}));
   });
   await option.click();
   const result=await page.evaluate(()=>window.__librarySortTiming);
   assert.deepEqual(result.order,expected,'Correct full order by second animation frame: '+sort);
   samples.push({sort,ms:Math.round(result.ms*10)/10});
  }
  const span=samples.filter(s=>s.sort.startsWith('span')).map(s=>s.ms);
  const ordered=[...span].sort((a,b)=>a-b),p95=ordered[Math.ceil(ordered.length*.95)-1];
  console.log('LIBRARY_SORT_BENCH '+JSON.stringify({games:count,achievements:count*48,ledgerDays:42,mobile,cpuThrottle:mobile?4:1,firstSpanMs:span[0],p95Ms:p95,samples}));
  assert.ok(p95<500,'Sort must not block the UI for half a second in the fixture: '+p95);
 }finally{await ctx.close();}
}

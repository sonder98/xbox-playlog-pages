import assert from 'node:assert/strict';
import sharp from 'sharp';
import {decryptVault,encryptVault} from '../src/crypto.ts';
import {deriveNintendoOwnerProof,nintendoOwnerProofDigest} from '../src/nintendo-auth-session.ts';
import cartridgeWorker from '../cloudflare-sync/cartridge-preferences.mjs';
export async function runNintendoProductionChecks({browser,envelope,password}){
 const xboxPayload=await decryptVault(envelope,password);
 xboxPayload.records[0].games[0].lastPlayed='2026-12-04T12:00:00Z';
 const xboxEnvelope=await encryptVault(xboxPayload,password,2);
 const game={gameId:'nintendo:title:fixture',titleName:'Nintendo Fixture',sourceSystemCodes:['HAC'],totalPlayedMinutes:12000,firstPlayedAt:'2023-05-11T00:00:00Z',lastPlayedAt:'2026-11-14T00:00:00Z',imageUrl:'https://covers.example.test/square.svg',dailyActivity:[{date:'2026-11-13',minutes:90},{date:'2026-11-14',minutes:60},{date:'2026-12-03',minutes:60}]};
 const regionFile=(c)=>'nintendo-media/'+c.repeat(32)+'.webp';
 game.artwork={regional:{JPN:{square:regionFile('a'),large:regionFile('b')},USA:{square:regionFile('c'),large:regionFile('d')}}};
 const second={...game,artwork:{},gameId:'nintendo:title:empty',titleName:'Nintendo Empty',sourceSystemCodes:['BEE'],totalPlayedMinutes:6000,lastPlayedAt:'2026-11-10T00:00:00Z',dailyActivity:[]};
 const nintendo=await encryptVault({schemaVersion:1,platform:'Nintendo Switch',fetchedAt:'2026-11-14T12:00:00Z',games:[game,second],dailyCoverageDates:['2026-11-12','2026-11-13','2026-11-14','2026-12-03'],syncHistory:[{at:'2026-11-14T12:00:00Z',games:2,minutes:18000,mechanism:'schedule'}],dailyLedger:[]},password,2);
 for(const width of [1280,390]){
 const context=await browser.newContext({colorScheme:'dark',viewport:{width,height:844},hasTouch:width===390,serviceWorkers:'block'});
 const page=await context.newPage();
 // Observe only this shader's actual WebGL uniform uploads, no production debug UI.
 await page.addInitScript(()=>{
  const locations=new WeakSet(),markLocations=new WeakSet();window.__motionGlossSamples=[];window.__frontMarkSamples=[];
  for(const Type of [window.WebGLRenderingContext,window.WebGL2RenderingContext]){
   if(!Type)continue;const proto=Type.prototype,get=proto.getUniformLocation,set=proto.uniform1f,setMark=proto.uniform3f,setMarkArray=proto.uniform3fv;
   proto.getUniformLocation=function(program,name){const location=get.call(this,program,name);if(location&&name==='labMotion')locations.add(location);if(location&&name==='frontMarkColor')markLocations.add(location);return location;};
   proto.uniform1f=function(location,value){if(location&&locations.has(location))window.__motionGlossSamples.push(value);return set.call(this,location,value);};
   proto.uniform3f=function(location,x,y,z){if(location&&markLocations.has(location))window.__frontMarkSamples.push([x,y,z]);return setMark.call(this,location,x,y,z);};
   proto.uniform3fv=function(location,...args){if(location&&markLocations.has(location))window.__frontMarkSamples.push(Array.from(args[0]).slice(0,3));return setMarkArray.call(this,location,...args);};
  }
 });
 const switchArtwork=async locator=>locator.evaluate(svg=>({viewBox:svg.getAttribute('viewBox'),fill:svg.getAttribute('fill'),stroke:svg.getAttribute('stroke'),shapes:Array.from(svg.children).map(node=>[node.tagName,...Array.from(node.attributes).map(a=>[a.name,a.value])])}));
 const expectedSwitch=await (async()=>({viewBox:'0 0 24 24',fill:'currentColor',stroke:null,shapes:[['path',['d','M10.7 2H8.2A6.2 6.2 0 0 0 2 8.2v7.6A6.2 6.2 0 0 0 8.2 22h2.5V2ZM8.7 4v16h-.5A4.2 4.2 0 0 1 4 15.8V8.2A4.2 4.2 0 0 1 8.2 4h.5Z']],['circle',['cx','6.4'],['cy','9.1'],['r','1.7']],['path',['fill-rule','evenodd'],['d','M13.3 2h2.5A6.2 6.2 0 0 1 22 8.2v7.6a6.2 6.2 0 0 1-6.2 6.2h-2.5V2Zm4.2 12.1a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8Z']]]}))();
 const errors=[],shaderErrors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/WebGLProgram|VALIDATE_STATUS|Shader Error|GL_INVALID_OPERATION/i.test(m.text()))shaderErrors.push(m.text());});
 async function checkPhysicalModel(gallery,generation=1){
  // A settled card should prepare its actual material, not merely fetch a GLB.
  await page.waitForFunction(()=>document.querySelector('.cartridge-gallery')?.dataset.inspectionWarm==='ready',null,{timeout:20000});
  const modelStarted=performance.now();
  await gallery.locator('.cs-rail').evaluate(el=>el.addEventListener('keydown',()=>{window.__inspectionClickAt=performance.now();},{once:true,capture:true}));
  await gallery.locator('.cs-rail').press('Enter');
  const model=gallery.locator('.cs-model'),canvas=model.locator('canvas');
  await canvas.waitFor({state:'visible',timeout:20000});
  await gallery.locator('.cs-status').waitFor({state:'hidden',timeout:30000});
  await page.waitForFunction(()=>!!document.querySelector('.cs-model')?.dataset.renderedAt);
  const timing=await gallery.evaluate(el=>({handoffMs:Number(el.dataset.inspectionMs),firstRenderMs:Math.round(Number(el.querySelector('.cs-model').dataset.renderedAt)-window.__inspectionClickAt)}));
  assert.ok(timing.firstRenderMs>=0&&Number.isFinite(timing.handoffMs));
  console.log('CARTRIDGE_MODEL_READY '+JSON.stringify({width,ms:Math.round(performance.now()-modelStarted),...timing,path:await gallery.getAttribute('data-inspection-path')}));
  assert.equal(await gallery.getAttribute('data-inspection-path'),'prepared');
  const snapshot=async()=>{await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));return canvas.screenshot({animations:'disabled'});};
  const front=await snapshot();
  const markSamples=await page.evaluate(()=>window.__frontMarkSamples.slice());
  const srgb=v=>Math.round(255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055));
  assert.ok(markSamples.some(sample=>sample.map(srgb).join(',')===(generation===2?'80,9,14':'21,21,22')),'Real inspection shader receives the calibrated front mark color');
  // The known red console wordmark strip is a useful color reference: its
  // printed red is #e60012 and must not be dimmed by the reflection-only studio.
  const {data,info}=await sharp(front).removeAlpha().raw().toBuffer({resolveWithObject:true});
  let brightRed=0,red=0;
  for(let y=Math.floor(info.height*.18);y<info.height*.42;y++){
   for(let x=Math.floor(info.width*.35);x<info.width*.65;x++){
    const i=(y*info.width+x)*info.channels,r=data[i],g=data[i+1],b=data[i+2];
    if(r>g*1.7&&r>b*1.7&&r>100){red++;if(r>=210&&g<70&&b<80)brightRed++;}
   }
  }
  assert.ok(brightRed>50&&brightRed/red>.12,'Sticker ink must retain bright saturated red; found '+brightRed+'/'+red);
  assert.equal(await page.evaluate(()=>window.__motionGlossSamples.at(-1)),0,'Initial resting sticker has no gloss');
  await page.evaluate(()=>{window.__motionGlossSamples.length=0;});
  await model.press('ArrowRight');await model.press('ArrowUp');const tilted=await snapshot();
  await page.clock.runFor(400);
  const glossSamples=await page.evaluate(()=>window.__motionGlossSamples.slice());
  assert.ok(glossSamples.some(v=>v>.15),'Real shader receives a visible highlight during rotation');
  assert.equal(glossSamples.at(-1),0,'Real shader fades to zero after rotation stops');
  for(let i=0;i<7;i++)await model.press('ArrowRight');const back=await snapshot();
  assert.ok(!front.equals(tilted)&&!front.equals(back),'The physical card must render different angles, not an empty/static canvas');
  assert.deepEqual(shaderErrors,[],'PBR and micrograin shaders must compile');
  await gallery.getByRole('button',{name:'退出360度检视'}).click();
  assert.equal(await gallery.locator('.cs-rail').isVisible(),true);
 }
 const cloudStore=new Map(),ownerDigest=await nintendoOwnerProofDigest(await deriveNintendoOwnerProof(password));
 const workerEnv={OWNER_VERIFIER:{get:async k=>k==='nintendo:owner-proof-digest'?ownerDigest:null},CARTRIDGE_PREFS:{get:async k=>cloudStore.get(k)||null,put:async(k,v)=>{cloudStore.set(k,v);}}};
 try{
  await page.clock.install({time:new Date('2026-12-08T12:00:00Z')});
  await page.route('**/status.json*',r=>r.fulfill({json:{initialized:true,latestAt:'2026-10-30T00:00:00Z'}}));
  await page.route('**/vault.json*',r=>r.fulfill({json:xboxEnvelope}));
    await page.route('**/steam-vault.json*',r=>r.fulfill({status:404,body:''}));
  await page.route('**/actions/runs?branch=main&per_page=50',r=>r.fulfill({json:{workflow_runs:[]}}));
  await page.route('https://playlog-worker.example.test/**',r=>r.fulfill({json:{connected:true},headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.route('https://playlog-cartridges.example.test/**',async route=>{const req=route.request();const response=await cartridgeWorker.fetch(new Request(req.url(),{method:req.method(),headers:{Origin:'http://127.0.0.1:4173'},...(req.method()==='POST'?{body:req.postData()}:{} )}),workerEnv);await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});});
  await page.route('**/nintendo-vault.json*',r=>r.fulfill({json:nintendo}));
  const scoreFixture=await encryptVault({scores:[[game.gameId,87]]},password);
  await page.route(/\/score-preview-data[^/]*\.js/,r=>r.fulfill({contentType:'text/javascript',body:'export default '+JSON.stringify(scoreFixture)}));
  await page.route('**/cartridge-catalog.json*',r=>r.fulfill({json:{version:1,games:[{id:'fixture-ns2',names:['nintendo fixture'],editions:{'2':{regions:{JPN:['LN-AB123-JPN-0'],USA:['LN-AB123-USA-0'],AUS:['LN-AB123-EUR-0']}}}}],ids:{}}}));
  await page.route('https://covers.example.test/**',r=>r.fulfill({contentType:'image/svg+xml',headers:{'Access-Control-Allow-Origin':'*'},body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#222"/></svg>'}));
  await page.route('**/nintendo-media/*.webp',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="'+(r.request().url().includes('cccc')||r.request().url().includes('dddd')?'#556677':'#223344')+'"/></svg>'}));
  await page.goto('http://127.0.0.1:4173/xbox-playlog-pages/#library');
  await page.getByLabel('应用访问密码').fill(password);
  await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
  const row=page.locator('.library-filter-row');
  await row.waitFor();
  assert.deepEqual(await switchArtwork(row.getByRole('button',{name:'Nintendo Switch',exact:true}).locator('svg')),expectedSwitch,'Library filter uses solid Joy-Con artwork');
  const entry=page.locator('.library-page-heading .library-mythic-wall-entry');
  assert.equal(await entry.count(),1);
  assert.equal(await entry.innerText(),'纪念卡');
  assert.equal(await entry.locator('svg[data-collection-mark]').count(),3);
  const xboxPill=row.locator('button[data-platform="xbox"]');
  assert.equal(await xboxPill.locator('svg rect').count(),0);
  await page.locator('.theme-toggle').click();
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='light'&&getComputedStyle(document.querySelector('.library-platform-pills button[data-platform=xbox] svg path')).fill==='rgb(16, 124, 16)');
  assert.equal(await xboxPill.locator('svg path').evaluate(el=>getComputedStyle(el).fill),'rgb(16, 124, 16)');
  await xboxPill.click();
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.library-platform-pills button[data-platform=xbox] svg path')).fill==='rgb(255, 255, 255)');
  assert.equal(await xboxPill.locator('svg path').evaluate(el=>getComputedStyle(el).fill),'rgb(255, 255, 255)');
  await xboxPill.click();
  await page.locator('.theme-toggle').click();
  assert.equal(await page.locator('.toolbar .library-mythic-wall-entry').count(),0);
  await page.locator('.game-card[data-platform="nintendo"]').first().waitFor();
  assert.equal(await page.locator('.game-card[data-platform="nintendo"]').count(),2);
  const xboxCard=page.locator('.game-card[data-game-id="100"]');
  const switchCard=page.locator('.game-card[data-game-id="nintendo:title:fixture"]');
  const geometry=el=>{const box=selector=>{const n=el.querySelector(selector);if(!n)return null;const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom,right:r.right};};return {track:box('.game-progress .progress'),fill:box('.game-progress .progress>span'),metrics:box('.game-achievement'),metric:box('.achievement-metric'),title:box('.game-title'),last:box('.nintendo-game-last-played'),time:box('[data-testid="nintendo-card-playtime"]'),cover:box('.game-cover'),color:getComputedStyle(el.querySelector('.progress>span')).backgroundColor};};
  for(const theme of ['dark','light']){
   if(theme==='light')await page.locator('.theme-toggle').click();
   const x=await xboxCard.evaluate(geometry),n=await switchCard.evaluate(geometry);
   assert.ok(n.track.w>50&&n.track.h===x.track.h&&n.track.h>0,'Switch track is visible and uses Xbox dimensions');
   assert.ok(Math.abs(n.track.x-x.track.x)<1&&Math.abs(n.track.w-x.track.w)<1,'Progress track start/end align across platforms');
   assert.ok(Math.abs(n.last.x-n.track.x)<1&&Math.abs(n.time.right-n.track.right)<1,'Original Switch left date and right hours align with progress edges');
   assert.ok(Math.abs(n.last.y+n.last.h/2-(n.time.y+n.time.h/2))<1&&n.last.right<=n.time.x,'Original Switch metrics share a row without overlap: '+JSON.stringify(n));
   assert.ok(Math.abs(n.track.y-n.metrics.bottom-(x.track.y-x.metrics.bottom))<1,'Same metric-to-progress spacing');
   assert.ok(n.fill.w>50&&n.fill.h===n.track.h&&n.color==='rgb(230, 0, 18)','Red fill is visible in '+theme);
   assert.ok(n.last.bottom<=n.track.y&&n.time.bottom<=n.track.y,'Both metrics sit above the bar');
  }
  await page.locator('.theme-toggle').click();
  await xboxCard.click();
  const xboxDialog=page.locator('.dialog.game-detail');
  await xboxDialog.waitFor();
  const xboxTitle=xboxDialog.locator('.detail-heading h2');
  const xboxTitleTypography=await xboxTitle.evaluate(el=>{const s=getComputedStyle(el);return {fontFamily:s.fontFamily,fontSize:s.fontSize,fontWeight:s.fontWeight,fontStyle:s.fontStyle,lineHeight:s.lineHeight};});
  const xboxTitleMark=xboxDialog.locator('.detail-platform-mark[data-platform="xbox"]');
  assert.equal(await xboxTitleMark.count(),1);
  assert.equal(await xboxTitleMark.evaluate(el=>getComputedStyle(el).color),'rgb(16, 124, 16)');
  assert.equal(await xboxTitleMark.evaluate(el=>getComputedStyle(el).display),'inline-flex');
  assert.equal(await xboxTitleMark.evaluate(el=>el.parentElement.tagName),'H2','Xbox mark is an inline child of the game title');
  const xboxDialogGeometry=await xboxDialog.evaluate(el=>{
   const r=el.getBoundingClientRect(),body=el.querySelector('.dialog-body'),cover=el.querySelector('.detail-cover');
   const b=body.getBoundingClientRect(),c=cover.getBoundingClientRect();
   return {width:r.width,bodyWidth:b.width,bodyPaddingLeft:getComputedStyle(body).paddingLeft,coverWidth:c.width};
  });
  await page.keyboard.press('Escape');
  await row.getByRole('button',{name:'Nintendo Switch',exact:true}).click();
  assert.equal(await page.locator('.game-card').count(),2);
  assert.equal(await page.locator('.library-progress-trigger').count(),0);
  await page.waitForFunction(()=>{
   const button=document.querySelector('.library-platform-pills button[data-platform="xbox"]');
   return button?.getAttribute('aria-pressed')==='false'&&getComputedStyle(button.querySelector('path')).fill===getComputedStyle(button).color;
  });
  assert.equal(await xboxPill.locator('svg rect').count(),0,'Unselected Xbox filter also remains transparent');
  assert.equal(await page.locator('.game-card[data-game-id="nintendo:title:fixture"] .progress').getAttribute('aria-valuenow'),'100');
  assert.equal(await page.locator('.game-card[data-game-id="nintendo:title:empty"] .progress').getAttribute('aria-valuenow'),'50');
  const fixtureCard=page.locator('.game-card[data-game-id="nintendo:title:fixture"]');
  const exactThreshold=page.locator('.game-card[data-game-id="nintendo:title:empty"]');
  const fillPercent=card=>card.locator('.progress>span').evaluate(el=>parseFloat(el.style.width));
  assert.equal(await fillPercent(fixtureCard),100);
  assert.ok(Math.abs(await fillPercent(exactThreshold)-65.9754)<0.01,'Half the maximum playtime uses the 0.6 power curve');
  assert.equal(await fixtureCard.getAttribute('data-playtime-flow'),'true');
  assert.equal(await exactThreshold.getAttribute('data-playtime-flow'),null,'Exactly 100 hours remains static');
  await fixtureCard.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.querySelector('.nintendo-game-card[data-playtime-flow="true"]')?.getAttribute('data-progress-visible')==='true');
  const fill=fixtureCard.locator('.nintendo-progress>span');
  const flow=()=>fill.evaluate(el=>{const s=getComputedStyle(el,'::after');return {name:s.animationName,duration:s.animationDuration,timing:s.animationTimingFunction,background:s.backgroundImage};});
  const animated=await flow();
  assert.equal(animated.name,'mythic-progress-green-flow');
  assert.equal(animated.duration,'4s');
  assert.equal(animated.timing,'linear');
  assert.match(animated.background,/rgb\(230, 0, 18\)/,'Nintendo keeps its red palette');
  assert.equal(await exactThreshold.locator('.nintendo-progress>span').evaluate(el=>getComputedStyle(el,'::after').animationName),'none');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal((await flow()).name,'none','Respect reduced motion');
  await page.emulateMedia({reducedMotion:'no-preference'});
  const nintendoMetrics=fixtureCard.locator('.game-progress .game-achievement');
  assert.equal(await nintendoMetrics.count(),1);
  assert.match(await nintendoMetrics.locator('.nintendo-game-last-played').getAttribute('aria-label'),/最近游玩/);
  assert.match(await nintendoMetrics.innerText(),/200 小时/);
  assert.equal(await fixtureCard.locator('.game-copy .game-last').count(),0,'Restore original title-only game-copy');
  assert.equal(await fixtureCard.locator('.game-progress .progress').evaluate(el=>el.previousElementSibling?.classList.contains('game-achievement')),true,'Nintendo metadata sits directly above its progress bar');
  await fixtureCard.click();
  const dialog=page.getByRole('dialog',{name:'Nintendo Fixture · 游戏详情'});
  await dialog.waitFor();
  const detail=dialog.locator('.game-detail-content');
  assert.equal(await detail.getAttribute('data-detail-state'),'tracked','A game with dailyActivity uses the daily-tracking state');
  const gallery=detail.getByTestId('nintendo-cartridge-gallery');await gallery.locator('.cs-rail').waitFor();
  assert.equal(await gallery.locator('.cs-exit').isVisible(),false,'No visible inspection control in gallery mode');
  assert.equal(await gallery.locator('select').count(),0,'No edition editing in game detail');
  assert.equal(await gallery.locator('[data-cartridge-kind="physical1"]').count(),1,'HAC default renders black shell');
  assert.equal(await gallery.locator('[data-cartridge-kind="physical2"]').count(),1,'BEE default renders red shell');
  assert.equal(await gallery.locator('.cs-face.cs-flat-card').count(),0,'Unconfirmed cards use visual-only physical shells');
  assert.deepEqual(await gallery.locator('.cs-tile').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label'))),['检视 Nintendo Fixture','检视 Nintendo Empty'],'Shelf follows descending playtime');
  assert.ok(await gallery.locator('vault-face').evaluateAll(nodes=>nodes.every(n=>!!n.firstElementChild)),'Each mounted face has immediate visible cover or raster');
  // Compare the actual baked shell pixels, not just CSS. The front center
  // top edge is away from the molded notch and the printed label.
  const originalTheme=await page.locator('html').getAttribute('data-theme');
  const assertShelfRim=async(theme)=>{
   await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);
   await page.waitForFunction(theme=>['physical1','physical2'].every(kind=>{
    const canvas=document.querySelector('.cs-face[data-cartridge-kind="'+kind+'"] vault-face canvas');
    if(!canvas||!canvas.width)return false;
    const x=Math.floor(canvas.width/2),scale=canvas.width/672;
    const ctx=canvas.getContext('2d'),body=ctx.getImageData(x,Math.round(24*scale),1,1).data;
    let contrast=0,opaque=0;
    for(let y=Math.floor(6*scale);y<=Math.ceil(11*scale);y++){
     const rim=ctx.getImageData(x,y,1,1).data;if(rim[3]<250)continue;opaque++;
     contrast=Math.max(contrast,...[0,1,2].map(i=>Math.abs(rim[i]-body[i])));
    }
    // Both themes use the same approved outline-free calibrated resin pass.
    // The approved C resin has subtle grain; allow its small variation, not a
    // bright artificial outline. Check actual baked colors and molded recesses.
    const mean=(cx,cy,w,h)=>{
     const bytes=ctx.getImageData(Math.round(cx*scale),Math.round(cy*scale),Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))).data;
     const rgb=[0,0,0];for(let i=0;i<bytes.length;i+=4)for(let c=0;c<3;c++)rgb[c]+=bytes[i+c];
     return rgb.map(v=>v/(bytes.length/4));
    };
    const top=mean(285,20,100,10),bottom=mean(170,920,70,20),slot=mean(305,54,60,8),arrow=mean(326,909,20,8);
    const expected=kind==='physical2'?(theme==='light'?[242,48,51]:[237,48,51]):(theme==='light'?[53,53,53]:[39,39,39]);
    const close=top.every((v,i)=>Math.abs(v-expected[i])<10);
    const mark=kind==='physical2'?[80,9,14]:[21,21,22];
    const recessed=[slot,arrow].every(sample=>sample.every((v,i)=>Math.abs(v-mark[i])<5))&&slot[0]<top[0]-10&&arrow[0]<bottom[0]-10;
    const side=getComputedStyle(canvas.closest('.cs-face')).getPropertyValue('--cs-shell-'+theme).trim();
    return opaque>0&&body[3]>240&&contrast<=18&&close&&recessed&&side===(kind==='physical2'?(theme==='light'?'#c32729':'#bf2629'):(theme==='light'?'#2b2b2b':'#202020'));
   }),theme,{timeout:20000});
  };
  await assertShelfRim('light');
  await assertShelfRim('dark');
  if(originalTheme==='light')await assertShelfRim('light');
  await checkPhysicalModel(gallery);
  const detailProgress=detail.locator('.nintendo-detail-progress');
  assert.equal(await detailProgress.getAttribute('aria-valuenow'),'100','The highest-playtime Nintendo game fills the shared library scale');
  assert.equal(await detail.locator('.nintendo-milestone').count(),0,'The milestone heading and tier are removed');
  assert.equal(await detail.locator('.nintendo-platform-pill').count(),0,'The separate Switch text pill is removed');
  assert.equal(await detail.locator('[data-testid="nintendo-detail-playtime"]').innerText(),'200 小时');
  assert.equal(await detail.locator('[data-testid="nintendo-detail-played-range"]').innerText(),'2023/05/11 – 2026/11/14');
  const meta=detail.locator('.nintendo-detail-meta');
  await meta.locator('.lab-score').waitFor();
  assert.equal(await meta.locator('.lab-score strong').innerText(),'87');
  const metaGeometry=await meta.evaluate(el=>{
   const r=el.getBoundingClientRect(),date=el.querySelector('.nintendo-detail-played-range').getBoundingClientRect(),time=el.querySelector('.nintendo-detail-playtime').getBoundingClientRect(),score=el.querySelector('.lab-score').getBoundingClientRect();
   const center=b=>b.top+b.height/2;
   return {left:r.left,right:r.right,dateLeft:date.left,dateCenter:center(date),dateRight:date.right,timeLeft:time.left,timeCenter:center(time),timeRight:time.right,scoreLeft:score.left,scoreCenter:center(score),scoreRight:score.right};
  });
  assert.ok(Math.abs(metaGeometry.dateLeft-metaGeometry.left)<1,'The play-date row starts at the content edge');
  assert.ok(Math.abs(metaGeometry.timeCenter-metaGeometry.dateCenter)<1&&Math.abs(metaGeometry.scoreCenter-metaGeometry.timeCenter)<1,'Date, hours and Metacritic badge share a vertical center: '+JSON.stringify(metaGeometry));
  assert.ok(metaGeometry.dateRight<=metaGeometry.timeLeft&&metaGeometry.timeRight<=metaGeometry.scoreLeft,'All three metrics keep a clear gap without overlap');
  assert.ok(Math.abs(metaGeometry.scoreRight-metaGeometry.right)<1,'Metacritic score aligns to the far right');
  const title=detail.locator('.detail-heading h2');
  const titleTypography=await title.evaluate(el=>{const s=getComputedStyle(el);return {fontFamily:s.fontFamily,fontSize:s.fontSize,fontWeight:s.fontWeight,fontStyle:s.fontStyle,lineHeight:s.lineHeight};});
  assert.deepEqual(titleTypography,xboxTitleTypography,'Nintendo title typography exactly matches Xbox');
  const nintendoMark=title.locator('.detail-platform-mark[data-platform="nintendo"]');
  assert.deepEqual(await switchArtwork(nintendoMark.locator('svg')),expectedSwitch,'Detail uses the same solid Joy-Con artwork');
  assert.equal(await nintendoMark.count(),1);
  assert.equal(await nintendoMark.evaluate(el=>getComputedStyle(el).color),'rgb(230, 0, 18)');
  assert.equal(await nintendoMark.evaluate(el=>getComputedStyle(el).display),'inline-flex');
  assert.equal(await nintendoMark.evaluate(el=>el.parentElement.tagName),'H2','Nintendo mark is inline with the title, not in a separate column');
  if(width===390)await title.evaluate(el=>{el.firstChild.textContent='Nintendo Fixture: A Very Long Subtitle Edition\u00a0';});
  const titleFlow=await title.evaluate(el=>{
   const textNode=el.firstChild,range=document.createRange();range.selectNodeContents(textNode);
   const rects=Array.from(range.getClientRects()),last=rects[rects.length-1],mark=el.querySelector('.detail-platform-mark').getBoundingClientRect();
   return {lineCount:rects.length,sameLine:!!last&&mark.top>=last.top-1&&mark.bottom<=last.bottom+2,markWidth:mark.width,fontSize:parseFloat(getComputedStyle(el).fontSize)};
  });
  if(width===390)assert.ok(titleFlow.lineCount>1,'Long Nintendo titles wrap naturally on mobile');
  assert.ok(titleFlow.sameLine,'The platform icon stays attached to the final title line');
  assert.ok(titleFlow.markWidth/titleFlow.fontSize>=.65&&titleFlow.markWidth/titleFlow.fontSize<=.95,'The Nintendo mark scales with title typography');
  const nintendoDialogGeometry=await dialog.evaluate(el=>{
   const r=el.getBoundingClientRect(),body=el.querySelector('.dialog-body'),cover=el.querySelector('.detail-cover');
   const b=body.getBoundingClientRect(),c=cover.getBoundingClientRect();
   return {width:r.width,bodyWidth:b.width,bodyPaddingLeft:getComputedStyle(body).paddingLeft,coverWidth:c.width};
  });
  assert.deepEqual(nintendoDialogGeometry,xboxDialogGeometry,'Nintendo and Xbox share the same modal dimensions, body padding and cover width');
  assert.equal(await detail.locator('.nintendo-monthly-heatmap').count(),1);
  assert.equal(await detail.locator('.nintendo-archive-layout').count(),0);
  const progressGeometry=await detailProgress.evaluate(el=>{const r=el.getBoundingClientRect(),fill=el.firstElementChild.getBoundingClientRect(),meta=el.previousElementSibling.getBoundingClientRect(),calendar=el.nextElementSibling.getBoundingClientRect();return {w:r.width,h:r.height,fill:fill.width,fillHeight:fill.height,color:getComputedStyle(el.firstElementChild).backgroundColor,ordered:r.top>=meta.bottom&&calendar.top>=r.bottom,aligned:Math.abs(r.left-meta.left)<1&&Math.abs(r.right-meta.right)<1};});
  assert.ok(progressGeometry.w>100&&progressGeometry.h===5&&progressGeometry.fillHeight===5&&progressGeometry.ordered&&progressGeometry.aligned,JSON.stringify(progressGeometry));
  assert.ok(Math.abs(progressGeometry.fill/progressGeometry.w-1)<.01,'The longest-played title fills the shared relative-hours scale');
  assert.equal(progressGeometry.color,'rgb(230, 0, 18)');
  assert.equal(await dialog.locator('.dialog-toolbar,button.close').count(),0,'Nintendo uses the same toolbar-free full-page shell');
  assert.ok(await dialog.evaluate(el=>{const r=el.getBoundingClientRect();return r.x===0&&r.y===0&&Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2;}));
  const calendar=detail.locator('.nintendo-monthly-heatmap');
  assert.equal(await calendar.getAttribute('data-month'),'2026-11','The calendar opens on the last-played month, not the current month');
  assert.equal(await calendar.locator('.nintendo-calendar-day').count(),30);
  assert.equal(await calendar.locator('[aria-pressed="true"]').getAttribute('data-date'),'2026-11-14','The latest played date in the anchored month is selected by default');
  assert.equal(await calendar.locator('[data-testid="month-recorded-hours"]').innerText(),'2.5 h');
  assert.equal(await calendar.locator('[data-testid="month-active-days"]').innerText(),'2 天');
  assert.match(await calendar.locator('[data-testid="selected-day-detail"]').innerText(),/2026\/11\/14/);
  assert.match(await calendar.locator('[data-testid="selected-day-detail"]').innerText(),/游玩 1 小时/);
  assert.equal(await calendar.locator('.nintendo-calendar-day-detail').count(),0,'The old floating tooltip is replaced by the persistent bottom detail bar');
  assert.equal(await calendar.locator('.nintendo-calendar-blank').count()+await calendar.locator('.nintendo-calendar-cell').count(),42,
   'Every month reserves six complete calendar rows');
  const noPlay=calendar.locator('[data-date="2026-11-12"]');
  const unknown=calendar.locator('[data-date="2026-11-15"]');
  assert.equal(await noPlay.getAttribute('data-state'),'no-play');
  assert.equal(await unknown.getAttribute('data-state'),'unknown');
  for(const day of [noPlay,unknown]){
   const style=await day.evaluate(el=>{const s=getComputedStyle(el);return {background:s.backgroundColor,borderWidth:s.borderTopWidth};});
   assert.notEqual(style.background,'rgba(0, 0, 0, 0)','Dates without play use neutral circular fill');
   assert.equal(style.borderWidth,'0px','Dates without play have no circle border');
  }
  const calendarLayout=await calendar.evaluate(el=>{const rect=s=>el.querySelector(s).getBoundingClientRect();const head=rect('.nintendo-monthly-head'),title=rect('h3'),summary=rect('.nintendo-month-summary'),nav=rect('.nintendo-month-navigation'),month=rect('.nintendo-month-label'),prev=rect('[data-testid="month-prev"]'),next=rect('[data-testid="month-next"]');return {centered:Math.abs((month.left+month.right-nav.left-nav.right)/2)<1,summaryRight:summary.left>=title.right&&summary.right<=head.right+1,separate:nav.top>=head.bottom,arrows:prev.right<=month.left&&next.left>=month.right,overflow:el.scrollWidth>el.clientWidth+1};});
  assert.deepEqual(calendarLayout,{centered:true,summaryRight:true,separate:true,arrows:true,overflow:false},'Centered month navigation and right-aligned summary fit the calendar');
  const selectedRing=await calendar.locator('[data-date="2026-11-14"]').evaluate(el=>{const s=getComputedStyle(el);return {outline:s.outlineStyle,offset:s.outlineOffset};});
  assert.equal(selectedRing.outline,'solid');
  assert.equal(selectedRing.offset,'2px');
  await calendar.locator('[data-date="2026-11-13"]').click();
  assert.match(await calendar.locator('[data-testid="selected-day-detail"]').innerText(),/2026\/11\/13/);
  assert.match(await calendar.locator('[data-testid="selected-day-detail"]').innerText(),/1 小时 30 分钟/);
  assert.equal(await calendar.locator('.nintendo-selected-date-peak').innerText(),'单日最高');
  const gridBox=await calendar.locator('.nintendo-calendar-grid').boundingBox();
  await dialog.getByRole('button',{name:'上个月'}).click();
  assert.equal(await calendar.getAttribute('data-month'),'2026-10');
  assert.equal(await calendar.locator('.nintendo-calendar-day').count(),31);
  assert.equal(await calendar.locator('[data-testid="selected-day-detail"]').innerText(),'本月暂无每日游玩记录');
  await dialog.getByRole('button',{name:'下个月'}).click();
  assert.equal(await calendar.getAttribute('data-month'),'2026-11');
  assert.equal(await calendar.locator('[aria-pressed="true"]').getAttribute('data-date'),'2026-11-14');
  const trackedContentHeight=await dialog.locator('.game-detail-content').evaluate(el=>el.scrollHeight);
  const topGeometry=locator=>locator.evaluate(el=>({top:el.getBoundingClientRect().top,gallery:el.querySelector('.cartridge-gallery').getBoundingClientRect().top,body:el.querySelector('.dialog-body').getBoundingClientRect().top}));
  await dialog.locator('.dialog-body').evaluate(el=>{el.scrollTop=0;});
  const trackedTop=await topGeometry(dialog);
  await page.keyboard.press('Escape');
  const archiveCard=page.locator('.game-card[data-game-id="nintendo:title:empty"]');
  await archiveCard.click();
  const archiveDialog=page.getByRole('dialog',{name:'Nintendo Empty · 游戏详情'});
  await archiveDialog.waitFor();
  const archive=archiveDialog.locator('.game-detail-content');
  assert.equal(await archive.getAttribute('data-detail-state'),'archive','A game without dailyActivity uses the historical archive state');
  assert.equal(await archive.locator('.nintendo-monthly-heatmap').count(),0,'Historical archive games do not render an empty calendar');
  assert.equal(await archive.locator('.nintendo-detail-meta .lab-score').count(),0,'Unscored games retain their original statistics');
  assert.ok(await archive.locator('.nintendo-detail-meta').evaluate(el=>Math.abs(el.getBoundingClientRect().right-el.querySelector('.nintendo-detail-playtime').getBoundingClientRect().right)<1),'Unscored game hours still align at the far right');
  assert.equal(await archive.locator('[data-testid="nintendo-archive-layout"]').count(),1);
  assert.equal(await archive.locator('[data-testid="nintendo-playtime-rank"]').innerText(),'时长排名\n#2\nSwitch 游戏榜');
  assert.equal(await archive.locator('[data-testid="nintendo-playtime-share"]').innerText(),'时长占比\n33.3%\n占 Switch 总时长');
  assert.match(await archive.locator('[data-testid="nintendo-first-played"]').innerText(),/2023\/05\/11/);
  assert.match(await archive.locator('[data-testid="nintendo-last-played"]').innerText(),/2026\/11\/10/);
  assert.equal(await archive.locator('[data-testid="nintendo-play-span"]').innerText(),'跨越 3 年 6 月');
  assert.equal(await archive.locator('.nintendo-archive-footnote').count(),0,'Archive state omits redundant explanatory text');
  assert.ok(Math.abs(await archive.locator('.nintendo-detail-progress>span').evaluate(el=>parseFloat(el.style.width))-65.9754)<0.01,'Switch detail and library use identical relative widths');
  assert.equal(await archive.locator('.nintendo-detail-progress').getAttribute('aria-valuenow'),'50');
  const archiveGallery=archive.getByTestId('nintendo-cartridge-gallery');await archiveGallery.locator('.cs-rail').waitFor();
  const archiveTop=await topGeometry(archiveDialog);
  for(const key of ['top','gallery','body'])assert.ok(Math.abs(archiveTop[key]-trackedTop[key])<1,'Nintendo dialog '+key+' stays anchored across shorter archive and tracked content');
  await archiveGallery.locator('.cs-rail').press('Enter');await archiveGallery.locator('.cs-exit').waitFor();
  await archiveGallery.locator('.cs-model').waitFor();await archiveGallery.getByRole('button',{name:'退出360度检视'}).click();
  assert.equal(await archiveGallery.locator('.cs-exit').isVisible(),false);
  await archiveGallery.locator('.cs-rail').press('ArrowLeft');await page.waitForURL('**/game/nintendo:title:fixture');
  await page.getByRole('dialog',{name:'Nintendo Fixture · 游戏详情'}).waitFor();
  assert.equal(await page.locator('.game-detail-content').getAttribute('data-detail-state'),'tracked');
  const switchedTop=await topGeometry(page.getByRole('dialog',{name:'Nintendo Fixture · 游戏详情'}));
  for(const key of ['top','gallery','body'])assert.ok(Math.abs(switchedTop[key]-archiveTop[key])<1,'Shelf navigation does not jump: '+key);
  await page.locator('.cs-rail').press('ArrowRight');await page.waitForURL('**/game/nintendo:title:empty');
  await archiveDialog.waitFor();
  const archiveContentHeight=await archiveDialog.locator('.game-detail-content').evaluate(el=>el.scrollHeight);
  assert.ok(archiveContentHeight<trackedContentHeight,'Archive content is shorter because it omits the daily calendar');
  await page.keyboard.press('Escape');
  await row.getByRole('button',{name:'Nintendo Switch',exact:true}).click();
  await page.getByRole('button',{name:'筛选游戏',exact:true}).click();
  await page.getByRole('menuitemradio',{name:'本体达成',exact:true}).click();
  assert.equal(await page.locator('.game-card[data-platform="nintendo"]').count(),0);
  await page.getByRole('button',{name:'筛选游戏',exact:true}).click();
  await page.getByRole('menuitemradio',{name:'全部',exact:true}).click();
  assert.equal(await page.locator('.game-card[data-platform="nintendo"]').count(),2);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),false);

  await page.locator(width===390?'.mobile-nav':'.sidebar').getByRole('button',{name:'概览',exact:true}).evaluate(el=>el.click());
  await page.locator('.ah-month-played').waitFor();
  const playedRows=page.locator('.ah-month-played-game');
  assert.equal(await playedRows.count(),2,'The current month lists both the Xbox and Nintendo games with confirmed play dates');
  assert.deepEqual(await playedRows.locator('.platform-badge').allTextContents(),['','']);
  assert.deepEqual(await playedRows.locator('.platform-badge').evaluateAll(marks=>marks.map(mark=>mark.dataset.platform)),['xbox','nintendo']);
  assert.ok(await playedRows.locator('.ah-month-played-copy').evaluateAll(rows=>rows.every(row=>{const name=row.querySelector('.ah-month-played-name').getBoundingClientRect(),mark=row.querySelector('.platform-badge').getBoundingClientRect();return mark.left-name.right<=7&&mark.left>=name.right-1;})),'Platform icon immediately follows the name');
  assert.equal(await playedRows.locator('.platform-badge svg').count(),2,
    'Both platform badges render their platform-specific marks');
  const switchMark=playedRows.locator('.platform-badge[data-platform="nintendo"] svg');
  assert.deepEqual(await switchArtwork(switchMark),expectedSwitch,'Overview preserves its exact Joy-Con artwork');
  assert.equal(await switchMark.getAttribute('fill'),'currentColor',
    'Overview monthly-played list uses the solid monochrome Joy-Con mark');
  assert.equal(await switchMark.getAttribute('stroke'),null,
    'Overview monthly-played Joy-Con has no outline stroke');
  const xboxMark=playedRows.locator('.platform-badge[data-platform="xbox"] svg');
  assert.equal(await xboxMark.locator('rect').count(),0,'Xbox symbol has no background tile');
  assert.equal(await xboxMark.locator('path').count(),1,'Xbox mark uses the sphere silhouette');
  assert.equal(await xboxMark.locator('path').getAttribute('fill'),'currentColor');
  assert.equal(await xboxMark.getAttribute('viewBox'),'-2 -2 28 28');
  assert.equal(await xboxMark.locator('path').evaluate(el=>getComputedStyle(el).fill),'rgb(255, 255, 255)','Dark theme Xbox badge is white');

  await page.locator(width===390?'.mobile-nav':'.sidebar').getByRole('button',{name:'管理',exact:true}).evaluate(el=>el.click());
  await page.locator('.xbox-sync-card').waitFor();
  assert.equal(await page.locator('.manage-page .platform-sync-card').count(),4);
  assert.equal(await page.locator('[data-platform="playstation"]').count(),1,'PlayStation validation card is available from Management');
  if(width===390){
   await page.locator('.nintendo-sync-card .platform-card-more-trigger').click();
   const reconnect=page.getByRole('menuitem',{name:'重新连接账号'});
   assert.equal(await reconnect.count(),1,'Nintendo account reauthorization is available from the mobile more menu');
   assert.equal(await reconnect.isDisabled(),!process.env.VITE_NINTENDO_AUTH_WORKER_URL,'Worker configuration controls the mobile reconnect action');
   await page.keyboard.press('Escape');
  }else{
   const reauthorize=page.getByRole('button',{name:'重新连接账号'});
   assert.equal(await reauthorize.count(),1,'Nintendo account reauthorization is available from Management');
   if(process.env.VITE_NINTENDO_AUTH_WORKER_URL){
    assert.equal(await reauthorize.isEnabled(),true,'Fixture Worker enables the reconnect action');
    assert.equal(await page.locator('.nintendo-auth-message').count(),0);
   }else{
    assert.equal(await reauthorize.isDisabled(),true,'Unconfigured Worker disables reconnect');
    assert.match(await page.locator('.nintendo-auth-message').innerText(),/尚未配置/);
   }
  }
  assert.deepEqual(await switchArtwork(page.locator('.nintendo-sync-card .platform-card-desktop .platform-sync-mark svg:visible, .nintendo-sync-card .platform-card-mobile .platform-sync-mark svg:visible')),expectedSwitch,'Management uses solid Joy-Con artwork');
  const checkSyncMarks=async(expected)=>{
   const marks=await page.locator('.platform-sync-mark:visible').evaluateAll(els=>els.map(el=>{
    const svg=el.querySelector('svg'),path=svg.querySelector('path'),style=getComputedStyle(path);
    return {color:getComputedStyle(el).color,ink:svg.getAttribute('stroke')==='currentColor'?style.stroke:style.fill,tiles:svg.querySelectorAll('rect').length};
   }));
   assert.deepEqual(marks,Array.from({length:4},()=>({color:expected,ink:expected,tiles:0})),
    'All management platform marks share theme foreground without nested tiles');
  };
  await checkSyncMarks('rgb(255, 255, 255)');
  await page.locator('.theme-toggle').click();
  await checkSyncMarks('rgb(25, 39, 29)');
  await page.locator('.theme-toggle').click();
  await checkSyncMarks('rgb(255, 255, 255)');
  if(width===390){
   for(const card of await page.locator('.xbox-sync-card,.nintendo-sync-card').all()){
    const layout=await card.locator('.platform-card-mobile').evaluate(el=>{
     const sync=el.querySelector('.platform-card-sync').getBoundingClientRect(),action=el.querySelector('.platform-card-action').getBoundingClientRect();
     return {syncHeight:sync.height,syncMinHeight:parseFloat(getComputedStyle(el.querySelector('.platform-card-sync')).minHeight),actionHeight:action.height,more:!!el.querySelector('.platform-card-more-trigger'),platform:el.closest('.platform-sync-card').dataset.platform,footerTop:el.querySelector('.platform-card-footer').getBoundingClientRect().top};
    });
    assert.ok(layout.syncHeight>=44&&layout.syncMinHeight>=44&&layout.actionHeight>=30,'Mobile sync and footer actions retain comfortable tap targets');
    assert.equal(layout.more,layout.platform==='nintendo','Only Switch groups low-frequency actions in a more menu');
   }
  }
  assert.equal(await page.locator('.sync-history-row[data-platform="xbox"]').count(),1);
  assert.equal(await page.locator('.sync-history-row[data-platform="nintendo"]').count(),1);
  const historyNintendo=page.locator('.sync-history-row[data-platform="nintendo"]');
  assert.deepEqual(await switchArtwork(historyNintendo.locator('.sync-history-icon svg')),expectedSwitch,'Sync history uses solid Joy-Con artwork');
  assert.equal(await historyNintendo.locator('.history-delta').innerText(),'2 款');
  assert.doesNotMatch(await historyNintendo.innerText(),/Nintendo Switch|已保存游玩记录|游戏数据/);
  assert.equal(await historyNintendo.locator('.history-sync-mechanism').innerText(),width===390?'Switch · 自动同步':'自动同步');
  assert.equal(await historyNintendo.locator('.sync-history-icon').getAttribute('aria-label'),'Nintendo Switch');
  const historyGeometry=await historyNintendo.evaluate(el=>{const c=el.querySelector('.sync-history-copy').getBoundingClientRect(),d=el.querySelector('.history-delta').getBoundingClientRect();return {overlap:c.right>d.left+1,overflow:el.scrollWidth>el.clientWidth+1};});
  assert.deepEqual(historyGeometry,{overlap:false,overflow:false});
  assert.deepEqual(await page.locator('.sync-history-row').evaluateAll(rows=>rows.map(row=>row.dataset.platform)),['nintendo','xbox'],
    'Xbox and Nintendo sync events share one reverse-chronological history');
  assert.equal(await page.locator('.xbox-sync-card').getByRole('button',{name:'立即同步'}).count(),1);
  assert.equal(await page.locator('.nintendo-sync-card').getByRole('button',{name:'立即同步'}).count(),1);
  assert.equal(await page.locator('.sync-history-panel .text-button').count(),1,'The cloud refresh action remains available in the unified history header');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),false);
  const switchTab=async(name)=>page.locator(width===390?'.mobile-nav':'.sidebar').getByRole('button',{name,exact:true}).evaluate(el=>el.click());
  assert.equal(await page.getByRole('button',{name:'锁定档案',exact:true}).count(),0);
  assert.equal(await page.locator('.platform-sync-card').getByRole('button',{name:'管理展示',exact:true}).count(),0);
  const openCartridgeManager=async()=>{await switchTab('管理');await page.getByRole('button',{name:width===390?'卡带管理':'卡带版本管理',exact:true}).click();const manager=page.getByRole('dialog',{name:'卡带版本管理'});await manager.waitFor();return manager;};
  let editionManager=await openCartridgeManager();
  const fixtureEdition=editionManager.getByRole('combobox',{name:'Nintendo Fixture 版本'});
  const emptyEdition=editionManager.getByRole('combobox',{name:'Nintendo Empty 版本'});
  await fixtureEdition.waitFor();await page.waitForFunction(()=>!document.querySelector('[aria-label="Nintendo Fixture 版本"]').disabled);
  if(width===390){
   const sheet=await editionManager.evaluate(el=>{const r=el.getBoundingClientRect(),title=el.querySelector('.dialog-toolbar-title').getBoundingClientRect(),close=el.querySelector('.dialog-toolbar .close').getBoundingClientRect();return {left:r.left,width:r.width,bottom:r.bottom,titleTop:title.top,closeTop:close.top};});
   assert.ok(sheet.left===0&&sheet.width===page.viewportSize().width&&Math.abs(sheet.bottom-page.viewportSize().height)<1&&Math.abs(sheet.titleTop-sheet.closeTop)<10,'Cartridge manager opens as a full-width bottom sheet');

  }
  assert.equal(await fixtureEdition.getAttribute('data-value'),'unknown');
   assert.equal(await editionManager.locator('select').count(),0,'Cartridge manager uses themed controls, not native selects');
   const openOptions=async control=>{if(width===390)await control.tap();else await control.click();};
   await openOptions(fixtureEdition);
   assert.equal(await editionManager.getByRole('option',{name:'NS1 实体卡',exact:true}).count(),0,'An NS1 physical option is hidden when this game only has NS2 catalogue codes');
   assert.equal(await editionManager.getByRole('option',{name:'NS2 实体卡',exact:true}).count(),1,'The NS2 physical option is available when a verified NS2 cartridge code exists');
   await fixtureEdition.press('Escape');
   await openOptions(emptyEdition);
   assert.equal(await editionManager.getByRole('option',{name:'NS1 实体卡',exact:true}).count(),0,'Unmatched games cannot select an unverified NS1 physical edition');
   assert.equal(await editionManager.getByRole('option',{name:'NS2 实体卡',exact:true}).count(),0,'Unmatched games cannot select an unverified NS2 physical edition');
   await emptyEdition.press('Escape');
   const chooseEdition=async(control,label)=>{if(width===390)await control.tap();else await control.click();const option=editionManager.getByRole('option',{name:label,exact:true});
    // iOS/WebKit can dispatch focusout with no next target before tap click.
    // The old component unmounted the menu here, losing the selection.
    if(width===390){await control.evaluate(el=>el.dispatchEvent(new FocusEvent('focusout',{bubbles:true,relatedTarget:null})));await option.waitFor();await option.tap();}else await option.click();
   };
  await chooseEdition(fixtureEdition,'NS2 实体卡');await page.waitForFunction(()=>{const e=document.querySelector('[aria-label="Nintendo Fixture 版本"]');return e.dataset.value==='physical2'&&!e.disabled;});
  await chooseEdition(emptyEdition,'NS1 数字版');await page.waitForFunction(()=>{const e=document.querySelector('[aria-label="Nintendo Empty 版本"]');return e.dataset.value==='digital1'&&!e.disabled;});
  assert.match(await editionManager.locator('.cartridge-manager-summary').innerText(),/2 \/ 2 已确认/);
  const region=editionManager.getByRole('combobox',{name:'Nintendo Fixture 发行地区'});await chooseEdition(region,'日版');await page.waitForFunction(()=>{const e=document.querySelector('[aria-label="Nintendo Fixture 发行地区"]');return e?.dataset.value==='JPN'&&!e.disabled;});
  if(width===390){
   const layouts=await editionManager.locator('.cartridge-manager-row').evaluateAll(rows=>rows.map(row=>{
    const name=row.querySelector('.cartridge-manager-name'),choices=row.querySelector('.cartridge-manager-choices');
    if(!name||!choices)return null;
    const n=name.getBoundingClientRect(),c=choices.getBoundingClientRect(),items=[...choices.querySelectorAll('.cartridge-choice')].map(el=>el.getBoundingClientRect());
    return {name:name.innerText,nameBottom:n.bottom,choicesTop:c.top,items};
   }).filter(Boolean));
   const layout=layouts.find(row=>row.name.includes('Nintendo Fixture')&&row.items.length>=2);
   assert.ok(layout&&layout.choicesTop>=layout.nameBottom-1&&Math.abs(layout.items[0].top-layout.items[1].top)<1&&layout.items[0].right<=layout.items[1].left,'Cartridge version controls sit side-by-side below the game title: '+JSON.stringify(layouts.map(row=>({name:row.name,choices:row.items.length}))));

  }
   await page.waitForFunction(()=>document.querySelector('.cartridge-manager-row:has([aria-label="Nintendo Fixture 版本"]) .cover-artwork')?.getAttribute('src')?.endsWith('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp'));
    await chooseEdition(region,'美版');await page.waitForFunction(()=>{const e=document.querySelector('[aria-label="Nintendo Fixture 发行地区"]');return e?.dataset.value==='USA'&&!e.disabled;});
    await page.waitForFunction(()=>document.querySelector('.cartridge-manager-row:has([aria-label="Nintendo Fixture 版本"]) .cover-artwork')?.getAttribute('src')?.endsWith('cccccccccccccccccccccccccccccccc.webp'));
   await chooseEdition(region,'日版');await page.waitForFunction(()=>{const e=document.querySelector('[aria-label="Nintendo Fixture 发行地区"]');return e?.dataset.value==='JPN'&&!e.disabled;});
   await openOptions(region);assert.equal(await editionManager.getByRole('option',{name:'澳版',exact:true}).count(),1,'A verified cartridge code remains selectable even without regional artwork');await region.press('Escape');
    await chooseEdition(region,'澳版');await page.waitForFunction(()=>{const e=document.querySelector('[aria-label="Nintendo Fixture 发行地区"]');return e?.dataset.value==='AUS'&&!e.disabled;});
    await chooseEdition(region,'日版');await page.waitForFunction(()=>{const e=document.querySelector('[aria-label="Nintendo Fixture 发行地区"]');return e?.dataset.value==='JPN'&&!e.disabled;});
   await region.focus();await region.press('ArrowDown');await region.press('Escape');assert.equal(await region.getAttribute('aria-expanded'),'false');
   await region.press('ArrowDown');await region.press('End');await region.press('Enter');await page.waitForFunction(()=>{const e=document.querySelector('[aria-label="Nintendo Fixture 发行地区"]');return e?.dataset.value==='AUS'&&!e.disabled;});
   await chooseEdition(region,'日版');await page.waitForFunction(()=>{const e=document.querySelector('[aria-label="Nintendo Fixture 发行地区"]');return e?.dataset.value==='JPN'&&!e.disabled;});
   await chooseEdition(editionManager.getByRole('combobox',{name:'版本确认状态'}),'待确认');assert.equal(await editionManager.locator('.cartridge-manager-row').count(),0);
  await editionManager.getByRole('button',{name:'关闭详情'}).click();
  await switchTab('游戏库');await page.waitForFunction(()=>document.querySelector('.game-card[data-game-id="nintendo:title:fixture"] .cover-artwork')?.getAttribute('src')?.endsWith('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.webp'));await page.locator('.game-card[data-game-id="nintendo:title:fixture"]').click();
  const realGallery=page.getByTestId('nintendo-cartridge-gallery');await realGallery.locator('[data-cartridge-kind="physical2"]').waitFor();
  assert.equal(await realGallery.locator('[data-cartridge-kind="digital1"]').count(),1);
  assert.equal(await realGallery.locator('select').count(),0);
  await checkPhysicalModel(realGallery,2);
  await realGallery.locator('.cs-rail').press('ArrowRight');await page.waitForURL('**/game/nintendo:title:empty');
  await page.locator('.cs-rail').press('Enter');await realGallery.locator('.cs-flat-model-card').waitFor();await realGallery.getByRole('button',{name:'退出360度检视'}).click();
  await page.locator('.cs-rail').press('ArrowLeft');await page.waitForURL('**/game/nintendo:title:fixture');
  await page.keyboard.press('Escape');
  if(process.env.VITE_CARTRIDGE_PREFS_URL)assert.equal(cloudStore.size,2,'Edition selections are sent to the isolated cloud preference service');
  const openDisplay=async()=>{
   await switchTab('管理');
   await page.getByRole('button',{name:'管理展示',exact:true}).click();
   await page.locator('.display-platform-group[data-platform="nintendo"]').waitFor();
  };
  // Restore a short-lived mock session to exercise the actual authorization UI without a live Worker.
  await page.evaluate(()=>{
   localStorage.setItem('playlog-nintendo-auth-session-v2',JSON.stringify({sessionId:'fixture',authorizationUrl:'https://accounts.nintendo.com/connect/1.0.0/authorize?state=fixture',expiresAt:Date.now()+900000}));
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__nintendoCopied=value;}}});
  });
  await switchTab('概览');await switchTab('管理');
  if(width===390){
   await page.locator('.nintendo-sync-card .platform-card-more-trigger').click();
   await page.getByRole('menuitem',{name:'重新连接账号'}).click();
  }
  const authPanel=page.locator('.nintendo-auth-panel:visible');
  await authPanel.waitFor();
  assert.deepEqual((await authPanel.locator('button').allTextContents()).map(value=>value.trim()).filter(Boolean),['复制链接，在 Edge 打开','手动粘贴']);
  assert.equal(await authPanel.locator('a,p,strong').count(),0,'No alternate links or explanatory copy in the authorization panel');
  await authPanel.getByRole('button',{name:'复制链接，在 Edge 打开'}).click();
  assert.equal(await page.evaluate(()=>window.__nintendoCopied),'https://accounts.nintendo.com/connect/1.0.0/authorize?state=fixture');
  await authPanel.getByRole('button',{name:'手动粘贴',exact:true}).click();
  const paste=authPanel.getByRole('textbox',{name:'Nintendo 授权链接'}).or(authPanel.locator('input[aria-label="Nintendo 授权链接"]'));
  await paste.waitFor();
  assert.equal(await paste.getAttribute('type'),'password');
  assert.equal(await authPanel.getByRole('button',{name:'确认授权'}).isDisabled(),true);
  await paste.fill('npf5c38e31cd085304b://auth#session_token_code=fixture');
  assert.equal(await authPanel.getByRole('button',{name:'确认授权'}).isEnabled(),true);
  assert.equal(await authPanel.evaluate(el=>el.scrollWidth>el.clientWidth+1),false,'Authorization panel fits the viewport');
  await authPanel.getByRole('button',{name:'取消授权'}).click();
  await authPanel.waitFor({state:'hidden'});
  const reauthorize=width===390?page.getByRole('menuitem',{name:'重新连接账号'}):page.getByRole('button',{name:'重新连接账号'});
  if(width===390)await page.locator('.nintendo-sync-card .platform-card-more-trigger').click();
  assert.equal(await reauthorize.count(),1,'Cancellation restores the reconnect action');
  if(width===390)await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>localStorage.getItem('playlog-nintendo-auth-session-v2')),null);
  await switchTab('概览');
  const originalStats=await page.locator('.stats').innerText();
  await openDisplay();
  assert.deepEqual(await page.locator('.display-platform-group').evaluateAll(groups=>groups.map(g=>g.dataset.platform)),['xbox','nintendo']);
  assert.equal(await page.locator('.display-platform-group[data-platform="nintendo"] .display-game-choice').count(),2);
  const filter=page.getByRole('group',{name:'展示管理平台筛选'});
  assert.deepEqual(await switchArtwork(filter.getByRole('button',{name:'Switch',exact:true}).locator('svg')),expectedSwitch,'Display filter uses solid Joy-Con artwork');
  assert.deepEqual(await switchArtwork(page.locator('.display-platform-group[data-platform="nintendo"] .display-platform-heading svg')),expectedSwitch,'Display group uses solid Joy-Con artwork');
  await filter.getByRole('button',{name:'Switch',exact:true}).click();
  assert.equal(await page.locator('.display-platform-group[data-platform="xbox"]').count(),0);
  assert.equal(await page.locator('.display-game-choice').count(),2);
  await page.getByRole('checkbox',{name:'显示 Nintendo Fixture',exact:true}).uncheck();
  await filter.getByRole('button',{name:'Xbox',exact:true}).click();
  assert.equal(await page.locator('.display-platform-group[data-platform="nintendo"]').count(),0);
  await filter.getByRole('button',{name:'Switch',exact:true}).click();
  assert.equal(await page.getByRole('checkbox',{name:'显示 Nintendo Fixture',exact:true}).isChecked(),false,'Switching filters preserves unsaved selections');
  await page.getByRole('textbox',{name:'搜索展示管理中的游戏'}).fill('Empty');
  assert.equal(await page.locator('.display-game-choice').count(),1);
  await page.getByRole('textbox',{name:'搜索展示管理中的游戏'}).fill('');
  assert.equal(await page.locator('.display-game-choice').count(),2);
  await page.getByRole('button',{name:'保存展示设置',exact:true}).click();
  await page.getByRole('dialog',{name:'管理展示'}).waitFor({state:'hidden'});
  await switchTab('游戏库');
  assert.equal(await page.locator('.game-card[data-game-id="nintendo:title:fixture"]').count(),0);
  assert.equal(await page.locator('.game-card[data-game-id="nintendo:title:empty"]').count(),1);
  await switchTab('概览');
  assert.equal(await page.locator('.recent-game-card[data-game-id="nintendo:title:fixture"]').count(),0);
  assert.equal(await page.locator('.stats').innerText(),originalStats);
  assert.equal(await page.locator('.ah-month-played-game[data-game-id="nintendo:title:fixture"]').count(),1,'Historical monthly activity remains included, just as for Xbox');
  await page.reload();
  const passwordField=page.getByLabel('应用访问密码');
  await page.locator('.app-page-heading,.entry-screen input[type="password"]').first().waitFor();
  if(await passwordField.isVisible()){
   await passwordField.fill(password);
   await page.getByRole('button',{name:'解锁我的游戏档案'}).click();
  }
  await page.locator('.app-page-heading').waitFor();
  editionManager=await openCartridgeManager();await page.waitForFunction(()=>!document.querySelector('[aria-label="Nintendo Fixture 版本"]').disabled);
  assert.equal(await editionManager.getByRole('combobox',{name:'Nintendo Fixture 版本'}).getAttribute('data-value'),'physical2','Manual cartridge choice survives a reload');
  assert.equal(await editionManager.getByRole('combobox',{name:'Nintendo Empty 版本'}).getAttribute('data-value'),'digital1');
  assert.equal(await editionManager.locator('[data-visibility="hidden"]').getByRole('combobox',{name:'Nintendo Fixture 版本'}).count(),1,'Hidden game appears in its own cartridge group');
  assert.equal(await editionManager.locator('[data-visibility="hidden"] .managed-game-hidden').innerText(),'已隐藏');
  assert.equal(await editionManager.locator('[data-visibility="visible"] .managed-game-hidden').count(),0);
  assert.equal(await editionManager.locator('[data-visibility="visible"]').getByRole('combobox',{name:'Nintendo Empty 版本'}).count(),1,'Visible game appears in the visible cartridge group');
   assert.equal(await editionManager.getByRole('combobox',{name:'Nintendo Fixture 发行地区'}).getAttribute('data-value'),'JPN');
  await editionManager.getByRole('button',{name:'关闭详情'}).click();
  await openDisplay();
  assert.equal(await page.getByRole('checkbox',{name:'显示 Nintendo Fixture',exact:true}).isChecked(),false,'Nintendo hidden selection persists after reload');
  await page.getByRole('checkbox',{name:'仅看已隐藏',exact:true}).check();
  assert.equal(await page.locator('.display-game-choice').count(),1);
  await page.getByRole('checkbox',{name:'显示 Nintendo Fixture',exact:true}).click();
  await page.locator('.display-game-choice').waitFor({state:'hidden'});
  await page.getByRole('button',{name:'保存展示设置',exact:true}).click();
  await page.getByRole('dialog',{name:'管理展示'}).waitFor({state:'hidden'});
  await switchTab('游戏库');
  await page.locator('.game-card[data-game-id="nintendo:title:fixture"]').waitFor();
  // Compare cold rendering and cross-reload reuse with the same fixture, edition and theme.
  async function clearRasters(){await page.evaluate(()=>new Promise((resolve,reject)=>{const req=indexedDB.deleteDatabase('playlog-cartridge-raster-v1');req.onsuccess=resolve;req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('cache blocked'));}));}
  async function reloadLibrary(){await page.reload();await page.locator('.app-page-heading,.entry-screen input[type="password"]').first().waitFor();if(await passwordField.isVisible()){await passwordField.fill(password);await page.getByRole('button',{name:'解锁我的游戏档案'}).click();}await page.locator('.game-card[data-game-id="nintendo:title:fixture"]').waitFor();}
  async function closeDetailIfOpen(){
   const detail=page.locator('.detail-page-backdrop');
   if(await detail.count()){
    const close=page.getByRole('button',{name:'关闭详情'});
    if(await close.count())await close.click();
    else await page.keyboard.press('Escape');
    await detail.waitFor({state:'hidden'});
   }
  }
  async function measureFace(expected){
   await closeDetailIfOpen();
   const start=performance.now();await page.locator('.game-card[data-game-id="nintendo:title:fixture"]').click();
   await page.waitForFunction(({expected})=>{const c=document.querySelector('.cs-face[data-index="0"] vault-face canvas');return c?.faceSpec?.code==='LN-AB123-JPN-0'&&c.dataset.rasterSource===expected;},{expected},{timeout:20000});
   const ms=Math.round(performance.now()-start);
   const face=page.locator('.cs-face[data-index="0"] vault-face canvas');
   if(expected==='render')await page.waitForFunction(()=>document.querySelector('.cs-face[data-index="0"] vault-face canvas')?.dataset.rasterPersisted==='true');
   const raster=await face.evaluate(c=>c.toDataURL('image/png'));
   await closeDetailIfOpen();return {ms,raster};
  }
  await reloadLibrary();await clearRasters();const cold=await measureFace('render');
  await reloadLibrary();const disk=await measureFace('disk');
  assert.equal(disk.raster,cold.raster,'Persistent cache retains exact PNG pixels, not a lower-quality substitute');
  const memory=await measureFace('memory');assert.equal(memory.raster,disk.raster);
  console.log('CARTRIDGE_RASTER_BENCH '+JSON.stringify({width,coldMs:cold.ms,diskMs:disk.ms,memoryMs:memory.ms}));
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
 }
}

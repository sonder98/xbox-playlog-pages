import {chromium} from 'playwright';
const url='https://playlog-achievement-wall-lab.sonder98-playlog-3d9eb5.workers.dev/';
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2});
let stage='init';
try{
 const passwords=[...new Set([process.env.NEW_APP_PASSWORD,process.env.APP_PASSWORD].filter(Boolean))];
 let unlocked=false;
 for(const pass of passwords){
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.locator('#password').fill(pass);
  await page.locator('#unlock-btn').click();
  try{await page.waitForFunction(()=>!document.getElementById('lab').hidden,{},{timeout:75000});unlocked=true;break;}catch{}
 }
 if(!unlocked){console.log('Unlock check: '+await page.locator('#auth-status').textContent());throw Error('Unable to unlock current archives');}
 const report=[];
 for(const platform of ['xbox','ps']){stage=platform;
  await page.locator('[data-platform="'+platform+'"]').click();
  const options=await page.locator('#game option').count();if(!options)throw Error('No complete '+platform+' catalogues');
  for(const sample of platform==='xbox'?['small','middle','large']:['middle']){
   stage=platform+' '+sample;await page.locator('[data-sample="'+sample+'"]').click();
   const result=await page.evaluate(()=>{const wall=document.getElementById('wall'),tiles=[...wall.children],art=wall.querySelector('.art');return {count:tiles.length,expected:Number(wall.dataset.count),valid:wall.dataset.valid==='true',sizes:[...new Set(tiles.map(t=>Number(t.dataset.size)))].sort((a,b)=>a-b),gapPx:parseFloat(getComputedStyle(art).getPropertyValue('--g')),overflow:document.documentElement.scrollWidth>innerWidth};});
   console.log('GEOMETRY '+JSON.stringify({stage,...result}));if(result.count!==result.expected||!result.valid||result.gapPx>2||result.overflow)throw Error('Invalid mobile layout');
   await page.waitForFunction(()=>[...document.querySelectorAll('#wall img')].every(i=>!i.hasAttribute('src')||i.complete),{},{timeout:75000}).catch(()=>{});
   const images=await page.evaluate(()=>{const tiles=[...document.querySelectorAll('#wall .tile')];let loaded=0,maxRatioError=0;const ratios={};for(const t of tiles){const i=t.querySelector('img');if(!i.naturalWidth||!i.naturalHeight)continue;loaded++;const a=i.naturalWidth/i.naturalHeight,b=i.getBoundingClientRect(),error=Math.abs(b.width/b.height-a)/a;maxRatioError=Math.max(maxRatioError,error);const r=Math.abs(a-1)<.02?'square':Math.abs(a-16/9)<.04?'wide':a.toFixed(2);ratios[r]=(ratios[r]||0)+1;}return {loaded,ratios,maxRatioError:Number(maxRatioError.toFixed(4)),fit:[...new Set(tiles.map(t=>getComputedStyle(t.querySelector('img')).objectFit))]};});
   console.log('IMAGES '+JSON.stringify({stage,...images}));if(!images.loaded||images.maxRatioError>.03||images.fit.some(f=>f!=='contain'))throw Error('Image geometry mismatch');
   report.push({platform,sample,options,...result,...images});
  }
 }
 stage='honor and details';
 const validation=await page.evaluate(()=>{
  const date='2026-12-01T00:00:00Z',awards=[{id:'a',name:'A',unlocked:true,unlockedAt:date,rarity:2},{id:'b',name:'B',unlocked:false,rarity:1}],base={id:'base',kind:'base',achievementIds:['a'],earned:1,total:1},dlc={id:'dlc',kind:'dlc',achievementIds:['b'],earned:0,total:1};
  const g={platform:'xbox',earned:1,total:2,groupStatus:'verified',groups:[base,dlc],achievements:awards};
  const m=window.labTest.honor(g),full=window.labTest.honor({...g,earned:2,achievements:awards.map(a=>({...a,unlocked:true,unlockedAt:date}))}),noDlc=window.labTest.honor({...g,total:1,groups:[base],achievements:awards.slice(0,1)}),ps=window.labTest.honor({platform:'ps',earned:1,total:1,achievements:[{...awards[0],trophyType:'platinum'}]});
  return {mythic:m.badge,apex:full.badge,noDlc:noDlc.badge,ps:ps.badge,mythicText:m.text,apexText:full.text,noDlcText:noDlc.text,psText:ps.text};
 });
 if(validation.mythic!=='mythic'||validation.apex!=='apex'||validation.noDlc!=='mythic'||validation.ps!=='platinum'||!validation.mythicText.endsWith('Mythic')||!validation.noDlcText.endsWith('Mythic')||!validation.apexText.endsWith('全成就')||validation.apexText.includes('Mythic')||!validation.psText.endsWith('白金奖杯达成'))throw Error('Honor rule mismatch');
 console.log('HONOR_RULES '+JSON.stringify(validation));
 for(const p of ['xbox','ps']){
  await page.locator('[data-platform="'+p+'"]').click();
  await page.locator('[data-sample="middle"]').click();
  await page.locator('#wall .tile').first().click();
  const details=await page.evaluate(()=>{const copy=document.querySelector('.inspect-copy'),rows=[...copy.children],description=document.querySelector('#inspect-description'),original=description.textContent,mark=document.querySelector('#platform-mark'),title=document.querySelector('#title'),points=document.querySelector('#inspect-points');description.textContent='这是一个完整的长成就描述，用于验证文本可以自动换行并完整显示。'.repeat(8);const range=document.createRange();range.selectNodeContents(description);const lineCount=range.getClientRects().length,descriptionWhiteSpace=getComputedStyle(description).whiteSpace,descriptionOverflow=getComputedStyle(description).overflow,descriptionExpanded=description.scrollHeight<=description.clientHeight+1;description.textContent=original;const pointsSvg=points.querySelector('svg'),gPath=pointsSvg?.querySelector('path')?.getAttribute('d')||'';return {name:!!document.querySelector('#inspect-title').textContent,description:!!original,rarity:!!document.querySelector('#inspect-rarity').textContent,hasGrid:/\\d+\\s*×\\s*\\d+/.test(document.querySelector('#inspect-meta').textContent),rowCount:rows.length,rarityAndDescriptionTogether:rows[1]?.contains(document.querySelector('#inspect-rarity'))&&rows[1]?.contains(description),unlockOnThirdRow:rows[2]?.contains(document.querySelector('#inspect-meta')),titleWhiteSpace:getComputedStyle(document.querySelector('#inspect-title')).whiteSpace,descriptionWhiteSpace,descriptionOverflow,lineCount,descriptionExpanded,statusWhiteSpace:getComputedStyle(document.querySelector('#inspect-meta')).whiteSpace,secondaryAlignment:getComputedStyle(document.querySelector('.inspect-secondary')).alignItems,rarityAlignment:getComputedStyle(document.querySelector('#inspect-rarity')).alignItems,platformLabelGone:!document.getElementById('platform'),platformMarkAfterTitle:!!mark&&!!title&&mark.previousElementSibling===title,platformMarkSvg:!!mark?.querySelector('svg'),pointsSvg:!!pointsSvg,uppercaseGPath:gPath.includes('12.5'),pointsHidden:points.hidden,overflow:document.documentElement.scrollWidth>innerWidth};});
  console.log('DETAIL_CHECK '+JSON.stringify({platform:p,...details}));if(!details.name||!details.description||!details.rarity||details.hasGrid||details.rowCount!==3||!details.rarityAndDescriptionTogether||!details.unlockOnThirdRow||details.titleWhiteSpace!=='nowrap'||details.descriptionWhiteSpace!=='normal'||details.descriptionOverflow!=='visible'||details.lineCount<2||!details.descriptionExpanded||details.secondaryAlignment!=='baseline'||details.rarityAlignment!=='baseline'||!details.platformLabelGone||!details.platformMarkAfterTitle||!details.platformMarkSvg||details.statusWhiteSpace!=='nowrap'||(p==='xbox'&&(!details.pointsSvg||!details.uppercaseGPath||details.pointsHidden))||(p==='ps'&&!details.pointsHidden)||details.overflow)throw Error('Achievement detail mismatch');
  await page.locator('#close').click();
 }
 await page.locator('#wall .tile').first().click();
 if(!(await page.locator('#inspect').isVisible()))throw Error('Tile inspection failed');
 await page.locator('#close').click();
 await page.locator('#shuffle').click();
 if(await page.locator('#wall').getAttribute('data-valid')!=='true')throw Error('Shuffle layout invalid');
 await page.setViewportSize({width:1280,height:900});
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Desktop overflow');
 console.log('ACHIEVEMENT_WALL_LAB '+JSON.stringify(report));
}catch(e){console.error('Actual-archive lab validation failed at '+stage+': '+(['Unable to unlock current archives','No complete xbox catalogues','No complete ps catalogues','Invalid mobile layout','Image geometry mismatch','Tile inspection failed','Shuffle layout invalid','Desktop overflow','Honor rule mismatch','Achievement detail mismatch'].includes(e.message)?e.message:'browser operation failed'));process.exitCode=1;}finally{await browser.close();}

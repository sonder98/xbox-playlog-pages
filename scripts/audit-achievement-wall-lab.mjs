import {chromium} from 'playwright';
const url='https://playlog-achievement-wall-lab.sonder98-playlog-3d9eb5.workers.dev/';
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2});
try{
 const passwords=[...new Set([process.env.NEW_APP_PASSWORD,process.env.APP_PASSWORD].filter(Boolean))];
 let unlocked=false;
 for(const pass of passwords){
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.locator('#password').fill(pass);
  await page.locator('#unlock-btn').click();
  try{await page.waitForFunction(()=>!document.getElementById('lab').hidden,{},{timeout:75000});unlocked=true;break;}catch{}
 }
 if(!unlocked)throw Error('Unable to unlock current archives');
 const report=[];
 for(const platform of ['xbox','ps']){
  await page.locator('[data-platform="'+platform+'"]').click();
  const options=await page.locator('#game option').count();if(!options)throw Error('No complete '+platform+' catalogues');
  for(const sample of platform==='xbox'?['small','middle','large']:['middle']){
   await page.locator('[data-sample="'+sample+'"]').click();
   const result=await page.evaluate(()=>{const wall=document.getElementById('wall'),tiles=[...wall.children];return {count:tiles.length,expected:Number(wall.dataset.count),valid:wall.dataset.valid==='true',sizes:[...new Set(tiles.map(t=>Number(t.dataset.size)))].sort((a,b)=>a-b),overflow:document.documentElement.scrollWidth>innerWidth};});
   if(result.count!==result.expected||!result.valid||result.overflow)throw Error('Invalid mobile layout');
   await page.waitForFunction(()=>[...document.querySelectorAll('#wall img')].every(i=>!i.hasAttribute('src')||i.complete),{},{timeout:75000}).catch(()=>{});
   const images=await page.evaluate(()=>{const tiles=[...document.querySelectorAll('#wall .tile')];let loaded=0,maxRatioError=0;const ratios={};for(const t of tiles){const i=t.querySelector('img');if(!i.naturalWidth||!i.naturalHeight)continue;loaded++;const a=i.naturalWidth/i.naturalHeight,b=i.getBoundingClientRect(),error=Math.abs(b.width/b.height-a)/a;maxRatioError=Math.max(maxRatioError,error);const r=Math.abs(a-1)<.02?'square':Math.abs(a-16/9)<.04?'wide':a.toFixed(2);ratios[r]=(ratios[r]||0)+1;}return {loaded,ratios,maxRatioError:Number(maxRatioError.toFixed(4)),fit:[...new Set(tiles.map(t=>getComputedStyle(t.querySelector('img')).objectFit))]};});
   if(!images.loaded||images.maxRatioError>.03||images.fit.some(f=>f!=='contain'))throw Error('Image geometry mismatch');
   report.push({platform,sample,options,...result,...images});
  }
 }
 await page.locator('#wall .tile').first().click();
 if(!(await page.locator('#inspect').isVisible()))throw Error('Tile inspection failed');
 await page.locator('#close').click();
 await page.locator('#shuffle').click();
 if(await page.locator('#wall').getAttribute('data-valid')!=='true')throw Error('Shuffle layout invalid');
 await page.setViewportSize({width:1280,height:900});
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Desktop overflow');
 console.log('ACHIEVEMENT_WALL_LAB '+JSON.stringify(report));
}catch{console.error('Actual-archive lab validation did not pass; no private records were printed.');process.exitCode=1;}finally{await browser.close();}

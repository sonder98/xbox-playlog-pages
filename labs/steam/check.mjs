import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {encryptVault} from '../../src/crypto.ts';
const password='fixture-only-password';
const item={id:'A',name:'测试成就',unlocked:true,rarity:2,unlockedAt:'2026-12-21T00:00:00Z'};
const achievements={total:1,unlocked:1,items:[item],groups:[{id:'0',kind:'base',name:'本体',total:1,earned:1,achievementIds:['A']}]};
const record={account:1,minutes:120,achievements};
const fixture={platform:'Steam',schemaVersion:1,complete:true,checkedAt:'2026-12-22T00:00:00Z',accounts:[{account:1,status:'ok'}],games:[{appid:1,name:'Encrypted Fixture',minutes:120,score:90,accounts:[1],achievements,accountRecords:[record]}]};
const envelope=await encryptVault(fixture,password,2);
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:844}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(pathToFileURL(resolve('labs/steam/index.html')).href);
  await page.locator('.game').first().waitFor();
  assert.equal(await page.locator('.game').count(),3);
  await page.locator('#sort').selectOption('score');
  assert.equal(await page.locator('.game .score').count(),3);
  await page.locator('.game').first().click();
  await page.getByRole('button',{name:'扩展内容',exact:true}).click();
  assert.equal(await page.locator('.ach').count(),4);
  await page.locator('#close').click();
  await page.locator('#search').fill('游戏 B');
  assert.equal(await page.locator('.game').count(),1);
  await page.locator('#search').fill('');
  await page.locator('#theme').click();assert.equal(await page.locator('body.light').count(),1);
  await page.locator('#file').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(envelope))});
  await page.locator('#password').fill(password);
  await page.locator('#unlock').click();
  await page.getByText('Encrypted Fixture',{exact:true}).waitFor();
  assert.equal(await page.locator('.game').count(),1);
  assert.equal(await page.locator('#password').inputValue(),'');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.locator('.game').click();await page.getByText('本体 · 本体',{exact:true}).waitFor();
  assert.equal(await page.locator('.ach').count(),1);
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('STEAM_LAB_UI_OK desktop/mobile, group filters, local v2 decryption, no network');
}finally{await browser.close();}

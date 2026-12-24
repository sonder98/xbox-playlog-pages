import test from 'node:test';
import assert from 'node:assert/strict';
import mirror from '../cloudflare-sync/pages-mirror.mjs';
import worker from '../cloudflare-sync/cartridge-preferences.mjs';

test('mirror and original share authenticated cartridge choices in both directions',async t=>{
 const origin='https://gametime-sonder98.pages.dev',base='https://playlog-cartridge-preferences.sonder98-playlog-3d9eb5.workers.dev';
 const ownerProof='a'.repeat(64),id='nintendo:title:fixture';
 const digest=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ownerProof))).toString('hex');
 const kv=new Map(),env={OWNER_VERIFIER:{get:async()=>digest},CARTRIDGE_PREFS:{get:async k=>kv.get(k),put:async(k,v)=>kv.set(k,v)}};
 const req=(path,body,site=origin)=>new Request(origin+'/api/cartridges/'+path,{method:'POST',headers:{Origin:site},body:JSON.stringify({ownerProof,...body})});
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  assert.ok(url.startsWith(base+'/api/cartridges/'));
  return worker.fetch(new Request(url,{...init,duplex:'half'}),env);
 });
 const original=(path,body)=>worker.fetch(req(path,body,'https://sonder98.github.io'),env);
 const physical={id,kind:'physical1',region:'CHT',code:'LA-H-ABCDE-CHT'};
 const saved=await (await original('write',physical)).json();
 assert.equal(saved.choice.code,physical.code);
 const read=await (await mirror.fetch(req('read',{ids:[id]}))).json();
 assert.deepEqual(read.preferences[id],saved.choice);
 assert.equal((await mirror.fetch(req('write',{id,kind:'digital2'}))).status,200);
 const updated=(await (await original('read',{ids:[id]})).json()).preferences[id];
 assert.equal(updated.kind,'digital2');
 assert.equal(updated.code,undefined);
 assert.equal((await mirror.fetch(req('display',{scope:'123'}))).status,200);
 const coverSave=await (await mirror.fetch(req('steam-covers/write',{appid:413150,gridId:777,updatedAt:Date.now()}))).json();
 assert.equal(coverSave.preference.gridId,777);
 const coverRead=await (await mirror.fetch(req('steam-covers/read',{appids:[413150]}))).json();
 assert.equal(coverRead.preferences['413150'].gridId,777);
 const coverReset=await (await mirror.fetch(req('steam-covers/write',{appid:413150,gridId:null,updatedAt:Date.now()}))).json();
 assert.equal(coverReset.preference.gridId,null);
 assert.equal((await mirror.fetch(req('read',{ids:[id]},'https://other.example'))).status,403);
 assert.equal((await mirror.fetch(req('other',{}))).status,404);
});

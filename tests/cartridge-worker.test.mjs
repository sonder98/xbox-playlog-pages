import test from 'node:test';import assert from 'node:assert/strict';import worker from '../cloudflare-sync/cartridge-preferences.mjs';
const proof='a'.repeat(64),id='nintendo:title:fixture',second='nintendo:title:other';
const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof))),x=>x.toString(16).padStart(2,'0')).join('');
const memory=new Map(),env={OWNER_VERIFIER:{get:async k=>k==='nintendo:owner-proof-digest'?digest:null},CARTRIDGE_PREFS:{get:async k=>memory.get(k)||null,put:async(k,v)=>{memory.set(k,v);}}};
const request=(path,body,origin='https://sonder98.github.io')=>worker.fetch(new Request('https://worker.test/api/cartridges/'+path,{method:'POST',headers:{Origin:origin},body:JSON.stringify(body)}),env);
test('owner checks, isolated encrypted per-game persistence and explicit unknown',async()=>{
 assert.equal((await request('read',{ids:[id]})).status,401);
 assert.equal((await request('write',{id,kind:'digital1',ownerProof:'b'.repeat(64)})).status,403);
 assert.equal((await request('read',{ids:[id],ownerProof:proof},'https://evil.test')).status,403);
 assert.equal((await request('write',{id:'100',kind:'digital1',ownerProof:proof})).status,400);
 const saved=await (await request('write',{id,kind:'digital1',ownerProof:proof})).json();
 assert.equal(saved.choice.kind,'digital1');assert.ok([...memory].every(([k,v])=>!k.includes(id)&&!v.includes('digital1')));
 await request('write',{id:second,kind:'physical2',ownerProof:proof});await request('write',{id,kind:'unknown',ownerProof:proof});
 const read=await (await request('read',{ids:[id,second],ownerProof:proof})).json();
 assert.equal(read.preferences[id].kind,'unknown');assert.equal(read.preferences[second].kind,'physical2');
});

test('Steam cover choices are encrypted, validated, resettable and isolated by owner',async()=>{
 const appid=413150,gridId=987654,updatedAt=Date.now();
 assert.equal((await request('steam-covers/read',{appids:[appid]})).status,401);
 assert.equal((await request('steam-covers/write',{appid,gridId,updatedAt,ownerProof:'b'.repeat(64)})).status,403);
 assert.equal((await request('steam-covers/write',{appid:0,gridId,updatedAt,ownerProof:proof})).status,400);
 assert.equal((await request('steam-covers/write',{appid,gridId:0,updatedAt,ownerProof:proof})).status,400);
 assert.equal((await request('steam-covers/write',{appid,gridId,updatedAt:Date.now()+600000,ownerProof:proof})).status,400);
 const saved=await (await request('steam-covers/write',{appid,gridId,updatedAt,ownerProof:proof})).json();
 assert.equal(saved.preference.gridId,gridId);
 assert.ok([...memory].every(([key,value])=>!key.includes(String(appid))&&!value.includes(String(appid))&&!value.includes(String(gridId))));
 const read=await (await request('steam-covers/read',{appids:[appid,appid,570],ownerProof:proof})).json();
 assert.deepEqual(read.preferences[String(appid)],saved.preference);
 assert.equal(read.preferences['570'],undefined);
 const batch=await (await request('steam-covers/write',{preferences:[{appid:570,gridId:77,updatedAt:Date.now()},{appid:730,gridId:null,updatedAt:Date.now()}],ownerProof:proof})).json();
 assert.equal(batch.preferences['570'].gridId,77);assert.equal(batch.preferences['730'].gridId,null);
 assert.equal((await request('steam-covers/write',{preferences:[{appid:570,gridId:1,updatedAt:Date.now()},{appid:570,gridId:2,updatedAt:Date.now()}],ownerProof:proof})).status,400);
 const reset=await (await request('steam-covers/write',{appid,gridId:null,updatedAt:Date.now(),ownerProof:proof})).json();
 assert.equal(reset.preference.gridId,null);
 const after=await (await request('steam-covers/read',{appids:[appid],ownerProof:proof})).json();
 assert.equal(after.preferences[String(appid)].gridId,null);
 const otherProof='c'.repeat(64),otherDigest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(otherProof))),x=>x.toString(16).padStart(2,'0')).join('');
 const otherEnv={...env,OWNER_VERIFIER:{get:async()=>otherDigest}};
 const isolated=await worker.fetch(new Request('https://worker.test/api/cartridges/steam-covers/read',{method:'POST',headers:{Origin:'https://gametime-sonder98.pages.dev'},body:JSON.stringify({appids:[appid],ownerProof:otherProof})}),otherEnv);
 assert.deepEqual((await isolated.json()).preferences,{});
 assert.equal((await request('steam-covers/read',{appids:Array.from({length:36},(_,i)=>i+1),ownerProof:proof})).status,400);
});
test('health check exposes no archive data',async()=>{const r=await worker.fetch(new Request('https://worker.test/health'),env);assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,schema:1,service:'cartridge-preferences'});});

test('region and variant round-trip without resetting legacy choices',async()=>{
 const first=await (await request('write',{id,kind:'physical2',region:'JPN',code:'LN-AXN7B-JPN-0',ownerProof:proof})).json();assert.equal(first.choice.region,'JPN');assert.equal(first.choice.code,'LN-AXN7B-JPN-0');
 const old=await (await request('write',{id,kind:'physical2',ownerProof:proof})).json();assert.deepEqual(old.choice,first.choice);
 assert.equal((await request('write',{id,kind:'physical2',region:'invalid',ownerProof:proof})).status,400);
 const cleared=await (await request('write',{id,kind:'digital2',ownerProof:proof})).json();assert.equal(cleared.choice.region,undefined);assert.equal(cleared.choice.code,undefined);
});

test('verified numeric suffix codes persist with the selected market independently',async()=>{
 for(const [kind,region,code] of [['physical2','ASI','LP-AAMJA-JN1-0'],['physical1','USA','LA-H-A7RAA-USA1']]){
  const res=await request('write',{id,kind,region,code,ownerProof:proof});assert.equal(res.status,200);assert.equal((await res.json()).choice.code,code);
 }
 const res=await request('read',{ids:[id],ownerProof:proof});assert.equal((await res.json()).preferences[id].code,'LA-H-A7RAA-USA1');
});
test('empty mirror, legacy migration, unhide and account isolation',async()=>{
 const call=async (opts={},origin='https://gametime-sonder98.pages.dev')=>(await request('display',{ownerProof:proof,scope:'123',...opts},origin)).json();
 assert.deepEqual((await call()).hiddenGameIds,[]);
 const first=await call({legacy:['99',id]},'https://sonder98.github.io');
 assert.deepEqual((await call()).hiddenGameIds,['99',id]);
 assert.deepEqual((await call({legacy:['playstation:title:abc']})).hiddenGameIds,['99',id,'playstation:title:abc']);
 await call({show:['99',id,'playstation:title:abc']});
 assert.deepEqual((await call({legacy:['99',id]})).hiddenGameIds,[]);
 assert.deepEqual((await call({hide:[id]})).hiddenGameIds,[id]);
 assert.deepEqual((await call({scope:'456'})).hiddenGameIds,[]);
 assert.ok(first.revision>0);
 assert.ok([...memory.values()].every(v=>!v.includes(id)));
 assert.equal((await request('display',{scope:'123'})).status,401);
});

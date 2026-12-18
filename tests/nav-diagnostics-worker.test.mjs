import test from 'node:test';import assert from 'node:assert/strict';import worker from '../cloudflare-sync/nav-diagnostics.mjs';
const proof='a'.repeat(64),digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof))),x=>x.toString(16).padStart(2,'0')).join('');
const writes=[],env={OWNER_VERIFIER:{get:async()=>digest},NAV_LOGS:{put:async(...args)=>writes.push(args)}};
const body={ownerProof:proof,session:'12345678-1234-1234-1234-123456789012',version:'test-build',events:[[Date.now(),'show',2,1],[Date.now(),'render',1,0,1,1,800,850]]};
const send=(b,origin='https://sonder98.github.io')=>worker.fetch(new Request('https://worker.test/api/nav-diagnostics',{method:'POST',headers:{Origin:origin},body:JSON.stringify(b)}),env);
test('diagnostic sink authenticates and stores only bounded, allowlisted numeric records for seven days',async()=>{
 assert.equal((await send({...body,ownerProof:undefined})).status,401);
 assert.equal((await send({...body,ownerProof:'b'.repeat(64)})).status,403);
 assert.equal((await send(body,'https://evil.test')).status,403);
 assert.equal((await send({...body,events:[[Date.now(),'show','secret']]})).status,400);
 assert.equal((await send({...body,events:[[Date.now(),'unknown',1]]})).status,400);
 assert.equal((await send({...body,events:Array(201).fill(body.events[0])})).status,400);
 assert.equal(writes.length,0);
 assert.equal((await send({...body,unwanted:'do-not-store'})).status,200);
 const [key,value,options]=writes[0];assert.match(key,/^nav:/);assert.equal(options.expirationTtl,604800);assert.deepEqual(JSON.parse(value).events,body.events);assert.ok(!value.includes(proof)&&!value.includes('do-not-store'));
 assert.equal((await worker.fetch(new Request('https://worker.test/api/nav-diagnostics'),env)).status,404);
});

test('schema 2 accepts heartbeat and sequenced events, rejects invalid sequences, and preserves legacy records',async()=>{
 const t=Date.now(),events=[[t,'heartbeat',5000,1,1,0,20,2,5,500,0,1,0,0,0,0,200,1],[t,'show',2,1,4]];
 assert.equal((await send({...body,schema:2,events})).status,200);
 const [key,value]=writes.at(-1);assert.match(key,/:1-4:/);assert.equal(JSON.parse(value).schema,2);assert.deepEqual(JSON.parse(value).events,events);
 assert.equal((await send({...body,schema:2,events:[events[0],[t,'show',2,1,1]]})).status,400);
 assert.equal((await send({...body,schema:2,events:[[t,'show',0]]})).status,400);
 assert.equal((await send({...body,schema:1,events:[events[0]]})).status,400);
 assert.equal((await send({...body,schema:3})).status,400);
 const health=await worker.fetch(new Request('https://worker.test/health'),env);assert.deepEqual((await health.json()).schemas,[1,2]);
});

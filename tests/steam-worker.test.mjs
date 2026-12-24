import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from '../cloudflare-sync/scheduler.mjs';
test('Steam manual dispatch requires archive ownership and forwards only the fixed Steam workflow',async()=>{
 const proof='a'.repeat(64),id='12345678-1234-1234-1234-123456789abc',calls=[];
 const env={GITHUB_ACTIONS_TOKEN:'fixture',NINTENDO_AUTH:{get:async key=>key==='nintendo:owner-proof-digest'?createHash('sha256').update(proof).digest('hex'):null,put:async()=>{}},__testFetch:async(url,init)=>{calls.push({url,body:JSON.parse(init.body)});return new Response(null,{status:204});}};
 const request=(ownerProof,refreshArtwork)=>new Request('https://worker.example/api/steam/sync/dispatch',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({ownerProof,requestId:id,refreshArtwork})});
 assert.equal((await worker.fetch(request('b'.repeat(64),false),env)).status,403);assert.equal(calls.length,0);
 const ok=await worker.fetch(request(proof,true),env);assert.equal(ok.status,200);assert.equal((await ok.json()).requestId,id);
 assert.deepEqual(calls,[{url:'https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/steam-sync.yml/dispatches',body:{ref:'main',inputs:{request_id:id,sync_mechanism:'manual',refresh_artwork:true}}}]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyPublishedSnapshot} from '../scripts/verify-published-snapshot.mjs';
const expectedVault=Buffer.from('fixture-encrypted-vault');
const expectedStatus={vaultSha256:createHash('sha256').update(expectedVault).digest('hex'),latestAt:'2026-12-11T03:19:44.000Z'};
const oldStatus={vaultSha256:'a'.repeat(64),latestAt:'2026-12-11T02:19:44.000Z'};
const opts={expectedStatus,expectedVault,sleep:async()=>{},log:()=>{},nonce:'test',attempts:3};
test('published snapshot retries stale status and stale ciphertext, then verifies both',async()=>{
 const calls=[];
 await verifyPublishedSnapshot({...opts,fetchImpl:async(url,init)=>{
  calls.push(url.href);assert.equal(init.cache,'no-store');assert.match(init.headers['Cache-Control'],/no-cache/);
  const attempt=Number(url.searchParams.get('verify').split('-').at(-1));
  if(url.pathname.endsWith('/status.json'))return Response.json(attempt===1?oldStatus:expectedStatus);
  return new Response(attempt===2?'stale ciphertext':expectedVault);
 }});
 assert.equal(calls.length,5);
 assert.notEqual(calls[0],calls[1]);
});
test('published status alone is insufficient when ciphertext never matches',async()=>{
 await assert.rejects(verifyPublishedSnapshot({...opts,fetchImpl:async url=>url.pathname.endsWith('/status.json')?Response.json(expectedStatus):new Response('old')}),/not verified/);
});
test('invalid staged pair fails before any network call',async()=>{
 await assert.rejects(verifyPublishedSnapshot({...opts,expectedVault:Buffer.from('wrong'),fetchImpl:async()=>{assert.fail('unexpected network call');}}),/integrity check failed/);
});
test('network and malformed status failures are retried without leaking response data',async()=>{
 let calls=0;
 await verifyPublishedSnapshot({...opts,fetchImpl:async url=>{
  calls++;if(calls===1)throw Error('network');if(calls===2)return new Response('invalid json');
  return url.pathname.endsWith('/status.json')?Response.json(expectedStatus):new Response(expectedVault);
 }});
 assert.equal(calls,4);
});

test('default retry schedule tolerates longer edge propagation without weakening checksum',async()=>{
 const delays=[];let calls=0;
 await verifyPublishedSnapshot({...opts,attempts:32,sleep:async ms=>delays.push(ms),fetchImpl:async url=>{
  if(url.pathname.endsWith('/status.json'))return Response.json(++calls<27?oldStatus:expectedStatus);
  return new Response(expectedVault);
 }});
 assert.equal(delays.length,26);assert.equal(delays[0],5000);assert.equal(delays[12],15000);assert.equal(delays[24],30000);
});

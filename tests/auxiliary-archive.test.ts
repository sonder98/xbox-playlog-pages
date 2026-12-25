import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuxiliaryArchive,archiveDigest,matchingArchiveMarker} from '../src/auxiliary-archive.ts';
const t0=Date.parse('2026-12-12T10:00:00Z'),stamp=(n:number)=>new Date(t0+n).toISOString();
type Value={fetchedAt:string;games:string[]};
const first=JSON.stringify({fetchedAt:stamp(0),games:['old']}),second=JSON.stringify({fetchedAt:stamp(3600000),games:['old','new']});
const ctx={scope:'one',secret:'fixture'};
function fixture({local=first,legacy=null as string|null}: {local?:string|null;legacy?:string|null}={}){
 let at=t0,raw=first,marker:unknown='auto',offline=false,decodes=0;
 const reads:string[]=[],writes:string[]=[];
 const archive=createAuxiliaryArchive<Value>({platform:'nintendo',base:'/app/',now:()=>at,
  request:async(input)=>{const url=String(input);reads.push(url.split('?')[0]);if(offline)throw Error('offline');return url.includes('-status')?Response.json(marker==='auto'?{version:1,platform:'nintendo',sha256:await archiveDigest(raw)}:marker):new Response(raw);},
  readLocal:async()=>local,readLegacy:()=>legacy,saveLocal:async(_scope,bytes,current)=>{if(current())writes.push(bytes);},
  decode:async(bytes)=>{decodes++;const v=JSON.parse(bytes);if(!v.games||!Number.isFinite(Date.parse(v.fetchedAt)))throw Error('corrupt');return v;}
 });
 return {archive,reads,writes,get decodes(){return decodes;},advance:(ms:number)=>{at+=ms;},setRaw:(s:string)=>{raw=s;},setMarker:(s:unknown)=>{marker=s;},offline:()=>{offline=true;}};
}
test('unchanged validated local archive skips full requests and repeated decryption',async()=>{
 const f=fixture();let cached:Value|undefined;
 assert.deepEqual(await f.archive.refresh(ctx,v=>{cached=v;}),JSON.parse(first));assert.deepEqual(cached,JSON.parse(first));
 for(let i=0;i<10;i++){f.advance(60000);await f.archive.refresh(ctx);}
 assert.equal(f.reads.length,11);assert.ok(f.reads.every(v=>v.endsWith('-status.json')));assert.equal(f.decodes,1);assert.equal(f.writes.length,0);
});
test('changed marker triggers an authenticated refresh, stale or corrupt content cannot replace it',async()=>{
 const f=fixture();await f.archive.refresh(ctx);f.setRaw(second);
 assert.deepEqual(await f.archive.refresh(ctx),JSON.parse(second));assert.deepEqual(f.writes,[second]);assert.equal(f.decodes,2);
 f.setRaw(first);assert.deepEqual(await f.archive.refresh(ctx),JSON.parse(second));assert.deepEqual(f.writes,[second]);
 f.setRaw('bad json');assert.deepEqual(await f.archive.refresh(ctx),JSON.parse(second));assert.deepEqual(f.writes,[second]);
});
test('legacy storage migrates after validation and invalid markers fall back to full reads',async()=>{
 const f=fixture({local:'broken',legacy:first});await f.archive.refresh(ctx);assert.deepEqual(f.writes,[first]);
 f.setMarker({version:1,platform:'playstation',sha256:await archiveDigest(first)});
 await f.archive.refresh(ctx);assert.ok(f.reads.at(-1)?.endsWith('-vault.json'));
 const cold=fixture({local:null});await cold.archive.refresh(ctx);assert.equal(cold.reads.length,1);assert.ok(cold.reads[0].endsWith('-vault.json'));
});
test('periodic direct verification and explicit check defeat a stale marker',async()=>{
 const f=fixture();await f.archive.refresh(ctx);f.setMarker({version:1,platform:'nintendo',sha256:await archiveDigest(first)});f.setRaw(second);
 f.advance(15*60000);assert.deepEqual(await f.archive.refresh(ctx),JSON.parse(second));
 f.setRaw(first);assert.deepEqual(await f.archive.refresh(ctx,undefined,true),JSON.parse(second));assert.ok(f.reads.at(-1)?.endsWith('-vault.json'));
 f.offline();assert.deepEqual(await f.archive.refresh(ctx),JSON.parse(second));await assert.rejects(f.archive.refresh(ctx,undefined,true));
});
test('overlapping refreshes coalesce, lock discards pending result and does not write it',async()=>{
 const f=fixture({local:null});const a=f.archive.refresh(ctx),b=f.archive.refresh(ctx);assert.equal(a,b);f.archive.reset();assert.equal(await a,null);assert.deepEqual(f.writes,[]);
});
test('marker must match exact encrypted bytes and platform',async()=>{
 const digest=await archiveDigest(first);assert.equal(matchingArchiveMarker({version:1,platform:'nintendo',sha256:digest},'nintendo',digest),true);
 for(const v of [null,{}, {version:2,platform:'nintendo',sha256:digest},{version:1,platform:'playstation',sha256:digest}])assert.equal(matchingArchiveMarker(v,'nintendo',digest),false);
});

test('explicit refresh queued behind an automatic check still reads the full archive',async()=>{const f=fixture();const auto=f.archive.refresh(ctx),manual=f.archive.refresh(ctx,undefined,true);await Promise.all([auto,manual]);assert.equal(f.reads.length,2);assert.ok(f.reads[0].endsWith('-status.json'));assert.ok(f.reads[1].endsWith('-vault.json'));assert.equal(f.decodes,1);});
test('queued explicit refresh cannot resume an old generation after locking',async()=>{const f=fixture();const auto=f.archive.refresh(ctx),manual=f.archive.refresh(ctx,undefined,true);f.archive.reset();const fresh=f.archive.refresh(ctx);assert.equal(await auto,null);assert.equal(await manual,null);await fresh;assert.equal(f.reads.length,1);});
test('manual pull shares a marker check, downloads only changed archives and reports offline failures',async()=>{
 const f=fixture();
 await f.archive.refresh(ctx);
 f.reads.length=0;
 const auto=f.archive.refresh(ctx);
 const pull=f.archive.refresh(ctx,undefined,'pull');
 await Promise.all([auto,pull]);
 assert.equal(f.reads.length,1);
 assert.ok(f.reads[0].endsWith('-status.json'));
 f.setRaw(second);
 assert.deepEqual(await f.archive.refresh(ctx,undefined,'pull'),JSON.parse(second));
 assert.ok(f.reads.at(-1)?.endsWith('-vault.json'));
 f.offline();
 const background=f.archive.refresh(ctx);
 await assert.rejects(f.archive.refresh(ctx,undefined,'pull'));
 assert.deepEqual(await background,JSON.parse(second));
});

test('cache-only startup authenticates once without any network request, and offline refresh keeps the initial value',async()=>{
 const f=fixture();
 const a=f.archive.prime(ctx),b=f.archive.prime(ctx);assert.equal(a,b);
 assert.deepEqual(await a,JSON.parse(first));assert.deepEqual(f.archive.peek(),JSON.parse(first));assert.equal(f.reads.length,0);assert.equal(f.decodes,1);
 f.offline();assert.deepEqual(await f.archive.refresh(ctx),JSON.parse(first));assert.equal(f.decodes,1);
 f.archive.reset();assert.equal(f.archive.peek(),null);
});
test('missing or corrupt local archives never block startup on a cloud request',async()=>{
 for(const local of [null,'invalid']){
  const f=fixture({local});assert.equal(await f.archive.prime(ctx),null);assert.equal(f.reads.length,0);
  assert.deepEqual(await f.archive.refresh(ctx),JSON.parse(first));assert.equal(f.reads.length,1);
 }
});
test('reset during cache priming discards old data',async()=>{
 const f=fixture();const pending=f.archive.prime(ctx);f.archive.reset();
 assert.equal(await pending,null);assert.equal(f.archive.peek(),null);
});

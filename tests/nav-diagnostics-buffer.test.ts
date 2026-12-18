import test from 'node:test';
import assert from 'node:assert/strict';
import {DiagnosticQueue,clearDiagnosticStorage,LEGACY_KEY,BATCH_PREFIX,PENDING_PREFIX,batchKey,type Batch,type Entry} from '../src/nav-diagnostics-buffer.ts';
function memoryStorage():Storage{
 const map=new Map<string,string>();
 return {get length(){return map.size;},clear(){map.clear();},getItem(k){return map.get(k)??null;},key(i){return [...map.keys()][i]??null;},removeItem(k){map.delete(k);},setItem(k,v){map.set(k,v);}};
}
const t=Date.now();
function batch(session:string,events:Entry[]):Batch{return {schema:2,session,version:'test',events};}
test('diagnostic queue recovers legacy batches and abandoned checkpoints without discarding current session',()=>{
 const store=memoryStorage(),old={session:'old',version:'old',events:[[t-1000,'show',2,1]]};
 store.setItem(LEGACY_KEY,JSON.stringify([old]));
 const pending=batch('abandoned',[[t-120000,'heartbeat',1]]);
 store.setItem(PENDING_PREFIX+'abandoned',JSON.stringify(pending));
 const current=batch('current',[[t-120000,'heartbeat',1]]);
 store.setItem(PENDING_PREFIX+'current',JSON.stringify(current));
 const q=new DiagnosticQueue(store);q.load(t,'current');
 assert.equal(q.items.size,2);assert.equal(store.getItem(LEGACY_KEY),null);assert.equal(store.getItem(PENDING_PREFIX+'abandoned'),null);
 assert.notEqual(store.getItem(PENDING_PREFIX+'current'),null);
 assert.equal(q.next()?.batch.session,'abandoned');
 q.remove(q.next()!);assert.equal(store.getItem(batchKey(pending)),null);
 const q2=new DiagnosticQueue(store);q2.load(t,'current');assert.equal(q2.items.size,1);
 clearDiagnosticStorage(store);assert.equal(store.length,0);
});
test('bounded queue drops routine batches before abnormal render records and reports dropped events',()=>{
 const store=memoryStorage(),q=new DiagnosticQueue(store,900);
 const abnormal=batch('a',[[t-100,'render',1,1,1,1,901,974,73,894,894,0,0,0,0,440,1]]);
 q.add(abnormal);
 for(let i=0;i<12;i++)q.add(batch('b',[[t+i,'show',2,1,i+1]]));
 q.trim(t+12);
 assert.ok(q.items.has(batchKey(abnormal)));assert.ok(q.dropped>0);
 assert.ok([...q.items.values()].reduce((n,x)=>n+2*(x.key.length+x.raw.length),0)<=900);
 assert.ok([...Array.from({length:store.length},(_,i)=>store.key(i))].every(k=>k?.startsWith(BATCH_PREFIX)));
});
test('checkpoint is incrementally replaceable and acknowledged batches do not reappear',()=>{
 const store=memoryStorage(),q=new DiagnosticQueue(store);
 const b=batch('s',[[t,'heartbeat',1]]);q.checkpoint('s',b);
 const b2=batch('s',[[t,'heartbeat',1],[t+5000,'heartbeat',2]]);
 q.checkpoint('s',b2);assert.deepEqual(JSON.parse(store.getItem(PENDING_PREFIX+'s')!).events,b2.events);
 q.add(b2);q.checkpoint('s',null);assert.equal(store.getItem(PENDING_PREFIX+'s'),null);
 q.remove(q.next()!);q.load(t+5000,'s');assert.equal(q.items.size,0);
});

 test('expired abandoned diagnostic checkpoints are deleted without being uploaded',()=>{
 const store=memoryStorage(),q=new DiagnosticQueue(store);
 const b=batch('expired',[[t-8*86400000,'heartbeat',1]]);
 store.setItem(PENDING_PREFIX+'expired',JSON.stringify(b));
 q.load(t,'current');assert.equal(q.items.size,0);assert.equal(q.dropped,1);assert.equal(store.getItem(PENDING_PREFIX+'expired'),null);
 });

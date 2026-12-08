import test from 'node:test';
import assert from 'node:assert/strict';
import {readNintendoHistory,createLoginRequest,parseCallback} from '../tools/nintendo-sync-api.mjs';
import {mergeNintendoState} from '../tools/nintendo-sync-state.mjs';
const game={titleId:'a',titleName:'Game A',platform:'BEE',totalPlayedMinutes:180,firstPlayedAt:'2023-05-11T00:00:00Z',lastPlayedAt:'2026-12-05T00:00:00Z'};
const day=(date,n)=>({playedDate:date,dailyPlayHistories:[{titleId:'a',platform:'BEE',totalPlayedMinutes:n}]});
const history=(days=[],titles=[game])=>({playHistories:titles,recentPlayHistories:days});
const now=new Date('2026-12-08T12:00:00Z');
test('overlapping recent daily snapshots replace totals and retain rolled-out days',()=>{
 const a=mergeNintendoState(null,history([day('2026-12-02',60),day('2026-12-03',30)]),{now,subject:'a'});
 const b=mergeNintendoState(a,history([day('2026-12-03',45),day('2026-12-04',10)]),{now,subject:'a'});
 assert.deepEqual(b.games[0].dailyActivity,[{date:'2026-12-02',minutes:60},{date:'2026-12-03',minutes:45},{date:'2026-12-04',minutes:10}]);
 assert.equal(b.games[0].dailyRecordedMinutes,115);
 assert.deepEqual(b.dailyCoverageDates,['2026-12-02','2026-12-03','2026-12-04']);
 const c=mergeNintendoState(b,history([day('2026-12-03',45),day('2026-12-04',10)]),{now,subject:'a'});
 assert.deepEqual(c,b);
});
test('empty window retains prior ledger; never fills dates or invents playtime',()=>{
 const a=mergeNintendoState(null,history([day('2025-12-31',10),day('2026-01-01',20)]),{now});
 assert.deepEqual(a.dailyCoverageDates,['2026-01-01']);
 assert.equal(a.games[0].dailyRecordedMinutes,20);
 const b=mergeNintendoState(a,history(),{now});
 assert.deepEqual(b.dailyLedger,a.dailyLedger);
 assert.deepEqual(b.dailyCoverageDates,a.dailyCoverageDates);
});
test('malformed or ambiguous inventory and changed account cannot replace checkpoint',()=>{
 const a=mergeNintendoState(null,history(),{now,subject:'a'});
 assert.throws(()=>mergeNintendoState(a,history(),{now,subject:'b'}),/account differs/);
 assert.throws(()=>mergeNintendoState(a,history([],[]),{now}),/incomplete/);
 assert.throws(()=>mergeNintendoState(a,history([],[game,{...game,platform:'HAC'}]),{now}),/Ambiguous/);
 assert.throws(()=>mergeNintendoState(a,{playHistories:[]},{now}),/schema/);
});
test('each polling run exchanges the same session token for a new short-lived token',async()=>{
 let exchanges=0,reads=0;
 const mocked=async(url,init)=>{
  if(url.endsWith('/api/token')){
   assert.equal(JSON.parse(init.body).session_token,'test-session');
   return Response.json({access_token:'access-'+(++exchanges)});
  }
  assert.equal(init.headers.Authorization,'Bearer access-'+exchanges);
  reads++;return Response.json(history());
 };
 await readNintendoHistory('test-session',mocked);
 await readNintendoHistory('test-session',mocked);
 assert.equal(exchanges,2);assert.equal(reads,2);
});
test('non-authorization errors do not retry via ID token or expose upstream body',async()=>{
 let reads=0;
 const mocked=async(url)=>url.endsWith('/api/token')?Response.json({access_token:'a',id_token:'b'}):(reads++,new Response('private-value',{status:429}));
 await assert.rejects(readNintendoHistory('test-session',mocked),e=>e.message.includes('429')&&!e.message.includes('private-value'));
 assert.equal(reads,1);
});
test('PKCE authorization rejects wrong callback state',()=>{
 const request=createLoginRequest();
 assert.equal(new URL(request.url).origin,'https://accounts.nintendo.com');
 assert.throws(()=>parseCallback('npf5c38e31cd085304b://auth#session_token_code=code&state=wrong',request.state),/state/);
});

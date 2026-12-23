import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectArchive,inspectGroups,groupProgress,mergeArchive} from '../tools/steam-archive.mjs';
import {steamClient} from '../tools/steam-lab.mjs';
const ok=body=>({status:'ok',body});
const schema=achievements=>ok({game:{availableGameStats:{achievements,groups:[{id:1,name:'Expansion',dlcappid:55},{id:2,name:'Challenge'}]}}});
test('only explicit group membership is accepted; unknown is never base',()=>{
 const a={name:'A',groupid:0},b={name:'B',groupid:1},c={name:'C',groupid:2};
 assert.equal(inspectGroups(schema([a,{name:'B'}])).status,'unverified');
 assert.equal(inspectGroups(schema([a,{name:'B',groupid:88}])).status,'unverified');
 const result=inspectGroups(schema([a,b,c]));
 assert.equal(result.status,'explicit-membership');
 assert.deepEqual(result.groups.map(g=>g.kind),['base','dlc','other']);
 assert.equal(result.groups[1].dlcAppId,55);
});
test('archived achievements do not block current completion; historic official completion remains unknown',()=>{
 const g=inspectGroups(schema([{name:'A',groupid:0},{name:'B',groupid:0,archived:1},{name:'C',groupid:1}]));
 const p=groupProgress(g,[{id:'A',unlocked:true},{id:'B',unlocked:false},{id:'C',unlocked:false}]);
 assert.equal(p[0].currentlyComplete,true);assert.equal(p[0].officialCompleted,null);assert.equal(p[0].total,1);
 assert.equal(p[1].currentlyComplete,false);assert.equal(p[1].ownership,null);
});
const ids=['76561198000000000','76561198000000001'],key='a'.repeat(32);
function fixture({fail=false,personalFail=false}={}){
 return steamClient(async(url)=>{
  const path=url.pathname;
  if(path.includes('GetOwnedGames'))return fail?new Response('',{status:401}):Response.json({response:{game_count:2,games:[{appid:1,name:'Shared',playtime_forever:60,playtime_deck_forever:0},{appid:2,name:'Unplayed',playtime_forever:0}]}});
  if(path.includes('GetRecentlyPlayedGames'))return Response.json({response:{total_count:0}});
  if(path.includes('GetSchemaForGame'))return Response.json(schema([{name:'A',displayName:'本体成就',groupid:0},{name:'B',displayName:'扩展成就',groupid:1}]).body);
  if(path.includes('GetPlayerAchievements')){
   if(personalFail)return new Response('',{status:403});
   const first=url.searchParams.get('steamid')===ids[0];
   return Response.json({playerstats:{success:true,achievements:[{apiname:'A',achieved:first?1:0},{apiname:'B',achieved:first?0:1}]}});
  }
  if(path.includes('GetGlobalAchievement'))return Response.json({achievementpercentages:{achievements:[{name:'A',percent:'0.8'},{name:'B',percent:'20'}]}});
  return Response.json({[url.searchParams.get('appids')]:{success:true,data:{metacritic:{score:89},header_image:'https://cdn.cloudflare.steamstatic.com/header.jpg'}}});
 });
}
const configs=(a,b)=>[{key,steamid:ids[0],client:a},{key,steamid:ids[1],client:b}];
test('full library processes unplayed and shared titles once, not just sampled titles',async()=>{
 const r=await collectArchive(configs(fixture(),fixture()),{now:Date.UTC(2026,11,22)});
 assert.equal(r.complete,true);assert.equal(r.games.length,2);assert.equal(r.coverage.shared,2);
 assert.equal(r.games[0].minutes,120);assert.equal(r.games[0].allListedComplete,false);
 assert.equal(r.games[0].baseCurrentlyComplete,true);
 assert.equal(r.games[0].achievements.unlocked,1);assert.equal(r.games[0].score,89);
 assert.equal(r.accounts.reduce((n,a)=>n+a.requests,0),14);
 assert.ok(!JSON.stringify(r).includes(key)&&!JSON.stringify(r).includes(ids[0]));
});
test('reuses static metadata, refreshes personal progress and preserves stale state on failure',async()=>{
 const now=Date.UTC(2026,11,22);
 const a=await collectArchive(configs(fixture(),fixture()),{now});
 const b=await collectArchive(configs(fixture({personalFail:true}),fixture()),{now:now+3600000,previous:a});
 assert.equal(b.accounts.reduce((n,x)=>n+x.requests,0),8);
 assert.equal(b.accounts[0].games[0].achievements.stale,true);
 assert.equal(b.games[0].completionAccount,2);
 const c=await collectArchive(configs(fixture({fail:true}),fixture()),{now:now+7200000,previous:b});
 assert.equal(c.complete,false);assert.equal(c.accounts[0].games.length,2);assert.equal(c.games[0].minutes,null);
});
test('no verified membership means base completion unknown even at all-listed 100%',()=>{
 const rows=[{account:1,status:'ok',games:[{appid:1,name:'Test',minutes:0,deckMinutes:null,achievements:{total:1,unlocked:1,groups:[]}}]}];
 const g=mergeArchive(rows,{})[0];assert.equal(g.baseCurrentlyComplete,null);assert.equal(g.allListedComplete,true);
});

import {parseCommunityGroups,normalizeCommunityGroups} from '../tools/steam-community-sets.mjs';
import {cacheSteamArtwork} from '../tools/steam-artwork-cache.mjs';
test('community achievement set JSON accepts HTML entities and embedded quotes, but requires exact API membership',()=>{
 const groups=[{id:0,name:'Base Game',achievements:[{api_name:'A',archived:false,description:'Say "hello" & continue'}]},{id:2,name:'Expansion',dlcappid:55,achievements:[{api_name:'B',archived:false}]}];
 const raw=JSON.stringify({groups}),escaped=raw.replaceAll('&','&amp;').replaceAll('"','&quot;');
 const r=parseCommunityGroups('<div data-achievements="'+escaped+'"></div>',['A','B']);
 assert.equal(r.status,'explicit-membership');
 assert.equal(r.groups[1].kind,'dlc');assert.equal(r.groups[1].dlcAppId,55);
 assert.equal(parseCommunityGroups(raw,['A','B','C']).status,'unverified');
 assert.equal(normalizeCommunityGroups(groups).status,'public-membership');
 const conflict=JSON.stringify({groups:[{id:0,achievements:[{api_name:'A'},{api_name:'B'}]}]});
 assert.equal(parseCommunityGroups(raw+conflict,['A','B']).status,'unverified');
});
test('cache allows only Steam artwork, preserves valid cache entries and enforces capacity',async()=>{
 const url='https://cdn.cloudflare.steamstatic.com/test.jpg';
 const report={games:[{minutes:1,header:url,capsule:'https://example.com/not-steam.jpg',achievements:{items:[]}}]};
 let calls=0;const fetcher=async u=>{calls++;assert.equal(u,url);return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'image/jpeg'}});};
 const a=await cacheSteamArtwork(report,{},fetcher,3);
 assert.equal(a.coverage.requested,1);assert.equal(a.coverage.cached,1);assert.equal(a.coverage.bytes,3);
 const b=await cacheSteamArtwork(report,a.cache,fetcher,3);
 assert.equal(b.coverage.cached,1);assert.equal(calls,1);
 const c=await cacheSteamArtwork(report,a.cache,fetcher,2);
 assert.equal(c.coverage.cached,0);
});

test('nested SSR query-state JSON decodes without destroying quotes inside descriptions',()=>{
 const groups=[{id:0,name:'',dlcappid:0,achievements:[{api_name:'A',description:'Quote "x" & [bracket]'}]},{id:4,name:'DLC',dlcappid:55,achievements:[{api_name:'B'}]}];
 const data={appid:1,groups};
 const ssr=JSON.stringify({route:'/achievements/1',queryData:JSON.stringify({queries:[{state:{data}}]})});
 const html='<script type="application/json" id="valve-ssr-data">'+ssr+'</script>';
 const r=parseCommunityGroups(html,['A','B']);
 assert.equal(r.status,'explicit-membership');assert.equal(r.groups[0].kind,'base');assert.equal(r.groups[1].kind,'dlc');
 assert.equal(parseCommunityGroups(html,['A']).status,'unverified');
});

test('Steam artwork cache follows allowed CDN redirects, prioritizes displayed achievement icons, and retains previous cached artwork',async()=>{
 const active='https://cdn.cloudflare.steamstatic.com/locked.jpg',other='https://cdn.cloudflare.steamstatic.com/unlocked.jpg',destination='https://shared.akamai.steamstatic.com/icon.jpg',old='https://cdn.cloudflare.steamstatic.com/old.jpg';
 const report={games:[{minutes:1,header:old,achievements:{items:[{unlocked:false,icon:other,lockedIcon:active}]}}]};
 const calls=[];const fetcher=async u=>{calls.push(u);if(u===active)return new Response(null,{status:302,headers:{location:destination}});return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'image/jpeg'}});};
 const result=await cacheSteamArtwork(report,{},fetcher,9);
 assert.equal(calls[0],active);assert.ok(calls.includes(destination));assert.equal(result.coverage.activeCached,1);assert.equal(result.coverage.cached,3);
 const next=await cacheSteamArtwork(report,result.cache,()=>{throw Error('must not fetch cached images');},9);
 assert.equal(next.coverage.cached,3);assert.equal(next.coverage.requests,0);
 const bad=await cacheSteamArtwork({games:[{header:active}]},{},async()=>new Response(null,{status:302,headers:{location:'https://example.com/not-allowed.png'}}),100);
 assert.equal(bad.coverage.cached,0);
});

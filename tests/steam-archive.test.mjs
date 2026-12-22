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

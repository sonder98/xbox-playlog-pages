import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountProbe,ownedGames,publicProbe,steamClient,summarizeAchievements,mergeAccounts,multiAccountProbe} from '../tools/steam-lab.mjs';
const ok=body=>({status:'ok',body});
test('private or incomplete library never becomes an empty collection',()=>{
 assert.equal(ownedGames(ok({response:{}})).games,null);
 assert.equal(ownedGames(ok({response:{game_count:2,games:[{appid:1}]}})).status,'incomplete');
 assert.deepEqual(ownedGames(ok({response:{game_count:0}})).games,[]);
});
test('zero playtime is distinct from an absent field; zero timestamp is unknown',()=>{
 const {games}=ownedGames(ok({response:{game_count:2,games:[{appid:1,playtime_forever:0,playtime_deck_forever:0,rtime_last_played:0},{appid:2,playtime_forever:60,rtime_last_played:1700000000}]}}));
 assert.equal(games[0].deckMinutes,0);assert.equal(games[1].deckMinutes,null);
 assert.equal(games[0].lastPlayed,null);assert.equal(games[1].lastPlayed,'2023-11-14T22:13:20.000Z');
});
test('joins achievements by API name, preserves unknown earned states and zero rarity',()=>{
 const definitions=ok({game:{availableGameStats:{achievements:[{name:'A',displayName:'成就甲',description:'描述',icon:'https://example.test/icon'},{name:'B',displayName:'成就乙'}]}}});
 const personal=ok({playerstats:{success:true,achievements:[{apiname:'A',achieved:1,unlocktime:1700000000}]}});
 const global=ok({achievementpercentages:{achievements:[{name:'A',percent:'0'}]}});
 const r=summarizeAchievements(personal,definitions,definitions,global);
 assert.equal(r.total,2);assert.equal(r.unlocked,null);assert.equal(r.items[0].rarity,0);assert.equal(r.items[1].unlocked,null);
 assert.equal(r.items[1].rarity,null);assert.equal(r.unlockDates,1);assert.equal(r.chineseNames,2);
});
test('credentialed probe uses only bounded GETs; credentials never enter the report',async()=>{
 const key='a'.repeat(32),steamid='76561198000000000';
 const client=steamClient(async (url,opts)=>{
  assert.equal(opts.redirect,'error');
  if(url.pathname.includes('GetOwnedGames'))return Response.json({response:{game_count:1,games:[{appid:413150,name:'Fixture',playtime_forever:60,playtime_deck_forever:5}]}});
  if(url.pathname.includes('GetRecentlyPlayedGames'))return Response.json({response:{total_count:1}});
  if(url.pathname.includes('GetPlayerAchievements'))return Response.json({playerstats:{success:true,achievements:[{apiname:'A',achieved:1,unlocktime:1700000000}]}});
  if(url.pathname.includes('GetSchemaForGame'))return Response.json({game:{availableGameStats:{achievements:[{name:'A',displayName:'成就'}]}}});
  assert.equal(url.searchParams.has('key'),false);
  if(url.pathname.includes('GetGlobalAchievement'))return Response.json({achievementpercentages:{achievements:[{name:'A',percent:'2.4'}]}});
  return Response.json({'413150':{success:true,data:{metacritic:{score:89},header_image:'https://example.test/header'}}});
 });
 const report=await accountProbe({key,steamid,client});
 assert.equal(report.requests,7);assert.equal(report.coverage.deckField,1);assert.equal(report.samples[0].achievements.unlocked,1);
 assert.equal(report.samples[0].achievements.items[0].rarity,2.4);assert.equal(report.samples[0].store.score,89);assert.ok(!JSON.stringify(report).includes(key)&&!JSON.stringify(report).includes(steamid));
});
test('network and HTTP errors are sanitized, and public probe needs no credentials',async()=>{
 const client=steamClient(async()=>{throw Error('private request URL');});
 assert.deepEqual(await client.read('https://example.test','/',{}),{status:'network'});
 const report=await publicProbe(steamClient(async()=>new Response('private body',{status:403})));
 assert.equal(report.rarityStatus,'http-403');assert.equal(report.storeStatus,'http-403');assert.equal(report.metacritic,null);
});

test('duplicate title playtime sums; separate achievements are never unioned',()=>{
 const game={appid:1,minutes:90,deckMinutes:0,lastPlayed:'2026-01-01T00:00:00Z'};
 const sample=(unlocked,id)=>({appid:1,achievements:{total:2,unlocked,items:[{id,unlocked:true}]}});
 const a={account:1,status:'ok',games:[game],samples:[sample(1,'A')]};
 const b={account:2,status:'ok',games:[{...game,minutes:60,deckMinutes:null,lastPlayed:'2026-02-01T00:00:00Z'}],samples:[sample(1,'B')]};
 const merged=mergeAccounts([a,b]);
 assert.equal(merged.unique,1);assert.equal(merged.overlap,1);
 assert.equal(merged.games[0].minutes,150);assert.equal(merged.games[0].deckMinutes,null);
 assert.equal(merged.games[0].lastPlayed,'2026-02-01T00:00:00Z');
 assert.equal(merged.games[0].completion.unlocked,1);assert.equal(merged.games[0].full,false);
 b.samples=[sample(2,'B')];
 assert.equal(mergeAccounts([a,b]).games[0].full,true);
 const partial=mergeAccounts([a,{account:2,status:'http-403'}]);
 assert.equal(partial.complete,false);
});
test('independent account failures cannot erase a readable account',async()=>{
 const key='a'.repeat(32);
 const good=steamClient(async url=>url.pathname.includes('GetOwnedGames')?Response.json({response:{game_count:1,games:[{appid:1,playtime_forever:0}]}}):Response.json({response:{total_count:0}}));
 const bad=steamClient(async()=>new Response('',{status:403}));
 const report=await multiAccountProbe([{key,steamid:'76561198000000000',client:good},{key,steamid:'76561198000000001',client:bad}]);
 assert.equal(report.status,'partial');assert.equal(report.accounts[0].status,'ok');assert.equal(report.accounts[1].status,'http-403');
 assert.equal(report.merged.complete,false);assert.equal(report.merged.unique,1);
});
test('duplicate configured IDs are rejected without any network request',async()=>{
 const key='a'.repeat(32),steamid='76561198000000000';
 await assert.rejects(multiAccountProbe([{key,steamid},{key,steamid}]),/Duplicate Steam account/);
});

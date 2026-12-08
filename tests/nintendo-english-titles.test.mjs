import {test} from 'node:test';
import assert from 'node:assert/strict';
import {enrichNintendoEnglishTitles,parseEnglishStoreTitle,regionalEnglishTitle} from '../tools/nintendo-english-titles.mjs';
const id='0100123456789000',other='0100123456789001',game={gameId:'nintendo:title:'+id,titleIds:[id],titleName:'日本語'};
const page=(applicationId)=>'<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps:{initialApolloState:{p:{__typename:'Product',applicationId,title:'English Game'}}}}})+'</script>';
test('English storefront names must match exact title IDs',()=>{
 assert.equal(parseEnglishStoreTitle(page(id),id),'English Game');
 assert.equal(parseEnglishStoreTitle(page(other),id),null);
});
test('English display names are retained across later localized activity updates',async()=>{
 const fetcher=async()=>new Response(JSON.stringify({[id]:{id,name:'English Game'}}));
 const state={games:[{...game}]};
 assert.deepEqual(await enrichNintendoEnglishTitles(state,null,{fetcher}),{attempted:1,resolved:1,remaining:0});
 assert.equal(state.games[0].titleName,'English Game');assert.equal(state.games[0].originalTitleName,'日本語');
 const next={games:[{...game,titleName:'中文'}]};
 await enrichNintendoEnglishTitles(next,state,{fetcher:async()=>{throw Error('Unexpected network request');}});
 assert.equal(next.games[0].titleName,'English Game');assert.equal(next.games[0].originalTitleName,'中文');
 assert.equal(next.games[0].gameId,game.gameId);
});
test('Metadata failure does not remove games or falsely guess their identity',async()=>{
 const state={games:[{...game}]};
 const out=await enrichNintendoEnglishTitles(state,null,{fetcher:async()=>{throw Error('offline');}});
 assert.equal(out.remaining,1);assert.equal(state.games[0].titleName,game.titleName);
});
test('Regional title aliases require exact application identity and bypass expired lookup cache',async()=>{
 const game={gameId:'nintendo:title:0400106022ca4000',titleIds:['0400106022ca4000'],titleName:'勇者斗恶龙 VII Reimagined 率先启程体验版'};
 assert.equal(regionalEnglishTitle(game),'DRAGON QUEST VII Reimagined Demo');
 assert.equal(regionalEnglishTitle({...game,titleIds:['0400106022ca4001']}),null);
 assert.equal(regionalEnglishTitle({...game,titleName:'Unrelated demo'}),null);
 const state={games:[{...game}]},previous={games:[{...game,englishCheckedAt:new Date().toISOString()}]};
 const result=await enrichNintendoEnglishTitles(state,previous,{fetcher:async()=>{throw Error('Unexpected network request')}});
 assert.deepEqual(result,{attempted:1,resolved:1,remaining:0});
 assert.equal(state.games[0].gameId,game.gameId);
 assert.equal(state.games[0].titleName,'DRAGON QUEST VII Reimagined Demo');
});

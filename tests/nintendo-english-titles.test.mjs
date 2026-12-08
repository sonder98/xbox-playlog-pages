import {test} from 'node:test';
import assert from 'node:assert/strict';
import {enrichNintendoEnglishTitles,parseEnglishStoreTitle} from '../tools/nintendo-english-titles.mjs';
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

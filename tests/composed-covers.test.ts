import test from 'node:test';
import assert from 'node:assert/strict';
import {steamArtSource,composedCovers,steamSelectedCover,steamCoverSourceLabel,type SteamArchiveGame} from '../src/steam.ts';
import {normalizeSteamCoverPreferences,steamCoverChoices} from '../src/steam-cover-preferences.ts';
test('manual composition survives preference round trip and resets to source',()=>{
 const hash='a'.repeat(64);
 const composed=composedCovers([{hash,lang:'english',pos:'bottom'},{hash,lang:'schinese',pos:'bottom'}]);
 const grid={gridId:73,width:600,height:600,type:'image/webp',data:'abc'};
 const row={appid:42,composed,nativeArtwork:{sgdb:{selectedId:73,candidates:[grid]}}} as unknown as SteamArchiveGame;
 const choices=steamCoverChoices(normalizeSteamCoverPreferences(JSON.parse(JSON.stringify({42:{gridId:composed[1].gridId,updatedAt:Date.now()}}))));
 assert.equal(steamSelectedCover(row,choices),composed[1]);
 assert.equal(steamArtSource(steamSelectedCover(row,choices)??undefined,'/base/'),'/base/composed/'+hash+'.webp');
 assert.match(steamCoverSourceLabel(row,choices),/自动合成/);
 assert.equal(steamSelectedCover(row,{}),grid);
 assert.equal(steamSelectedCover({...row,composed:[]},choices),grid);
 assert.equal(steamSelectedCover({...row,nativeArtwork:undefined},choices),composed[1]);
});

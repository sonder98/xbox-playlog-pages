import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeNintendoLibrary,withNintendoArtworkChoice,nintendoRegionalArtwork} from '../src/nintendo.ts';
import {coverArtwork} from '../src/cover-artwork.ts';
const file=(n:string)=>'nintendo-media/'+n.repeat(32)+'.webp';
const base='/app/',g=normalizeNintendoLibrary({schemaVersion:1,platform:'Nintendo Switch',fetchedAt:'2026-12-13T00:00:00Z',dailyCoverageDates:[],games:[{gameId:'nintendo:title:fixture',titleName:'Fixture',totalPlayedMinutes:1,dailyActivity:[],imageUrl:'https://img-eshop.cdn.nintendo.net/default.jpg',artwork:{square:file('a'),large:file('b'),wide:file('c'),regional:{JPN:{square:file('d'),large:file('e')},USA:{square:file('f'),large:file('1')},ASI:{square:'https://example.com/not-cached'}}}}]},base).games[0];
test('saved physical region switches selected square and large covers without modifying base or accepting old landscape',()=>{
 const jp=withNintendoArtworkChoice(g,{kind:'physical1',region:'JPN',updatedAt:1});
 const us=withNintendoArtworkChoice(g,{kind:'physical2',region:'USA',updatedAt:2});
 assert.equal(coverArtwork(jp,false,base).candidates[0],base+file('d'));
 assert.equal(coverArtwork(jp,true,base).candidates[0],base+file('e'));
 assert.equal(coverArtwork(us,false,base).candidates[0],base+file('f'));
 assert.ok(coverArtwork(jp,false,base).candidates.includes(base+file('a')));
 assert.equal(g.selectedArtwork,undefined);assert.equal(g.cachedDetailImage,undefined);
 assert.equal(coverArtwork(jp,true,base).landscapes.length,0);
 assert.equal(nintendoRegionalArtwork(g,{kind:'physical1',region:'ASI',updatedAt:3}),undefined);
 assert.equal(withNintendoArtworkChoice(g,{kind:'digital1',updatedAt:4}),g);
 assert.equal(withNintendoArtworkChoice(g,{kind:'physical1',region:'KOR',updatedAt:5}),g);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingSteamArtwork} from '../tools/steam-artwork-refresh.mjs';
test('new Steam games get immediate artwork priority while existing candidates stay intact',()=>{
 const now=Date.parse('2026-12-25T00:00:00Z'),old={appid:1,nativeArtwork:{hero:{},sgdb:{candidates:[{gridId:99}]}}},fresh={appid:2},recent={appid:3,nativeArtwork:{checkedAt:new Date(now-1000).toISOString()}},missing={appid:4,nativeArtwork:{checkedAt:new Date(now-86400001).toISOString()}};
 assert.deepEqual(pendingSteamArtwork([old,missing,recent,fresh],{now}).map(g=>g.appid),[2,4]);
 assert.deepEqual(pendingSteamArtwork([old,missing,recent,fresh],{now,force:true}).map(g=>g.appid),[1,4,3,2]);
 assert.deepEqual(old.nativeArtwork.sgdb.candidates,[{gridId:99}]);
});

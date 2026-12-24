import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSteamCoverPreferences,mergeSteamCoverPreferences,steamCoverChoices,readSteamCoverPreferences,saveSteamCoverPreferences,clearLegacySteamCoverChoices} from '../src/steam-cover-preferences.ts';

test('validates stable AppIDs, GridIDs, timestamps and reset tombstones',()=>{
 const valid=normalizeSteamCoverPreferences({'413150':{gridId:42,updatedAt:10},'570':{gridId:null,updatedAt:11}});
 assert.deepEqual(valid,{'413150':{gridId:42,updatedAt:10},'570':{gridId:null,updatedAt:11}});
 assert.deepEqual(steamCoverChoices(valid),{'413150':42});
 for(const value of [{'0':{gridId:42,updatedAt:1}},{'413150':{gridId:0,updatedAt:1}},{'413150':{gridId:42,updatedAt:-1}},{'413150':{gridId:42,updatedAt:1.5}}])assert.throws(()=>normalizeSteamCoverPreferences(value));
});

test('newer cloud choices win, while reset tombstones prevent old local choices returning',()=>{
 const local=normalizeSteamCoverPreferences({'413150':{gridId:1,updatedAt:10},'570':{gridId:9,updatedAt:20}});
 const remote=normalizeSteamCoverPreferences({'413150':{gridId:2,updatedAt:11},'570':{gridId:null,updatedAt:21}});
 assert.deepEqual(mergeSteamCoverPreferences(local,remote),remote);
 assert.deepEqual(steamCoverChoices(mergeSteamCoverPreferences(local,remote)),{'413150':2});
});

test('encrypted cache is account-scoped and migrates the previous localStorage format',async()=>{
 const map=new Map<string,string>();
 const store={getItem:(key:string)=>map.get(key)||null,setItem:(key:string,value:string)=>{map.set(key,value);},removeItem:(key:string)=>{map.delete(key);}};
 store.setItem('steam-cover-overrides-v1',JSON.stringify({'413150':987,'570':123}));
 const migrated=await readSteamCoverPreferences('account-one','fixture-password',store);
 assert.deepEqual(migrated,{'413150':{gridId:987,updatedAt:0},'570':{gridId:123,updatedAt:0}});
 const saved=normalizeSteamCoverPreferences({'413150':{gridId:456,updatedAt:99},'570':{gridId:null,updatedAt:100}});
 await saveSteamCoverPreferences('account-one','fixture-password',saved,store);
 const encrypted=map.get('playlog-steam-cover-preferences-v1:account-one')!;
 assert.ok(!encrypted.includes('456'));assert.ok(!encrypted.includes('413150'));
 assert.deepEqual(await readSteamCoverPreferences('account-one','fixture-password',store),saved);
 assert.deepEqual(await readSteamCoverPreferences('account-two','fixture-password',store),{'413150':{gridId:987,updatedAt:0},'570':{gridId:123,updatedAt:0}});
 clearLegacySteamCoverChoices(store);
 assert.equal(store.getItem('steam-cover-overrides-v1'),null);
});

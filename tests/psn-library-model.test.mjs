import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildPlayStationLibrary} from '../tools/psn-library-model.mjs';

const games=[{titleId:'PPSA00001_00',name:'Game™',originalName:'Game™',category:'ps5_native_game',seconds:3600,playCount:4,firstPlayedDateTime:'2024-01-01T00:00:00Z',lastPlayedDateTime:'2026-12-09T12:00:00Z',localizedImageUrl:'https://image.api.playstation.com/game.jpg',conceptId:'123',conceptImages:[]}];
const trophy={npCommunicationId:'NPWR12345_00',npServiceName:'trophy2',trophyTitleName:'Game',trophyTitlePlatform:'PS5',trophySetVersion:'01.00',trophyTitleIconUrl:'https://psnobj.prod.dl.playstation.net/psnobj/icon.png'};
const details={npCommunicationId:trophy.npCommunicationId,trophySetVersion:'01.00',groups:[{trophyGroupId:'default',trophyGroupName:'Game'},{trophyGroupId:'001',trophyGroupName:'Expansion'}],definitions:[
 {trophyId:1,trophyGroupId:'default',trophyName:'First',trophyDetail:'Description',trophyType:'bronze',trophyIconUrl:'https://image.api.playstation.com/trophy.png'},
 {trophyId:2,trophyGroupId:'default',trophyName:'Secret',trophyHidden:true,trophyGroupId:'default'},
 {trophyId:3,trophyGroupId:'001',trophyName:'DLC Trophy'}
],earned:[{trophyId:1,trophyGroupId:'default',earned:true,earnedDateTime:'2026-12-01T12:00:00Z'}]};

test('PSN games map to stable title IDs and exact platform/name trophy sets with base/DLC grouping',async()=>{
 let calls=0;
 const library=await buildPlayStationLibrary({games,trophyTitles:[trophy],fetchedAt:'2026-12-10T08:00:00Z',fetchTitleDetails:async()=>{calls++;return details;}});
 const game=library.games[0];
 assert.equal(game.id,'playstation:title:PPSA00001_00');assert.equal(game.devices[0],'PS5');
 assert.equal(game.firstPlayed,'2024-01-01T00:00:00.000Z');assert.equal(game.minutes,60);
 assert.equal(game.total,3);assert.equal(game.earned,1);assert.equal(game.groupStatus,'verified');
 assert.equal(game.groups.find(x=>x.kind==='base').total,2);assert.equal(game.groups.find(x=>x.kind==='dlc').total,1);
 assert.equal(game.achievements.find(x=>x.id.endsWith(':1')).unlockedAt,'2026-12-01T12:00:00.000Z');
 assert.equal(game.achievements.find(x=>x.id.endsWith(':2')).name,'隐藏奖杯');
 assert.equal(calls,1);
});
test('PSN daily cumulative samples are attributed to the previous Shanghai calendar day and marked approximate',async()=>{
 const first=await buildPlayStationLibrary({games,trophyTitles:[],fetchedAt:'2026-12-08T15:00:00Z'});
 const next=await buildPlayStationLibrary({games:[{...games[0],seconds:5400}],trophyTitles:[],previous:first,fetchedAt:'2026-12-09T15:00:00Z'});
 const game=next.games[0];
 assert.deepEqual(game.dailyActivity,[{date:'2026-12-08',minutes:30,approximate:true}]);
 assert.deepEqual(next.coverageDates,['2026-12-08']);
});
test('PSN trophy title matching is exact after trademark normalization and refuses ambiguous matches',async()=>{
 let calls=0;
 const result=await buildPlayStationLibrary({games,trophyTitles:[trophy,{...trophy,npCommunicationId:'NPWR99999_00'}],fetchTitleDetails:async()=>{calls++;return details;}});
 assert.equal(result.games[0].trophyMatch,'ambiguous');assert.equal(result.games[0].total,0);assert.equal(calls,0);
});
test('PSN trophy details are reused when trophy set version is unchanged',async()=>{
 const previous=await buildPlayStationLibrary({games,trophyTitles:[trophy],fetchTitleDetails:async()=>details,fetchedAt:'2026-12-09T00:00:00Z'});
 let calls=0;
 const next=await buildPlayStationLibrary({games:[{...games[0],seconds:7200}],trophyTitles:[trophy],previous,fetchTitleDetails:async()=>{calls++;return details;},fetchedAt:'2026-12-10T00:00:00Z'});
 assert.equal(calls,0);assert.equal(next.games[0].total,3);assert.equal(next.games[0].earned,1);
});
test('PSN retains existing trophy details when the current catalogue temporarily omits a title',async()=>{
 const previous=await buildPlayStationLibrary({games,trophyTitles:[trophy],fetchTitleDetails:async()=>details});
 const next=await buildPlayStationLibrary({games,trophyTitles:[],previous});
 assert.equal(next.games[0].total,3);assert.equal(next.games[0].earned,1);
});

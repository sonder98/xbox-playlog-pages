import {test} from 'node:test';
import assert from 'node:assert/strict';
import {safePsnImage,parsePsnDuration,fetchPsnGames,fetchPsnTrophyTitles,fetchPsnTitleDetails} from '../tools/psn-sync-api.mjs';

test('PSN image URLs accept only HTTPS Sony artwork hosts',()=>{
 assert.equal(safePsnImage('https://image.api.playstation.com/vulcan/game.jpg'),'https://image.api.playstation.com/vulcan/game.jpg');
 assert.equal(safePsnImage('https://psnobj.prod.dl.playstation.net/psnobj/a.png'),'https://psnobj.prod.dl.playstation.net/psnobj/a.png');
 for(const url of ['http://image.api.playstation.com/a.jpg','https://evil.example/a.jpg','https://image.api.playstation.com.evil.example/a.jpg','https://user@image.api.playstation.com/a.jpg','https://image.api.playstation.com:8443/a.jpg'])assert.equal(safePsnImage(url),'');
});
test('PSN ISO-8601 play duration is converted to seconds',()=>{
 assert.equal(parsePsnDuration('PT2H30M15S'),9015);
 assert.equal(parsePsnDuration('P1DT2H'),93600);
 assert.equal(parsePsnDuration('PT45M'),2700);
 assert.equal(parsePsnDuration('invalid'),0);
});
test('PSN game pagination preserves exact title IDs and typed concept artwork',async()=>{
 const calls=[];
 const fetchImpl=async url=>{calls.push(String(url));const parsed=new URL(url);const offset=Number(parsed.searchParams.get('offset'));return Response.json({totalItemCount:2,titles:offset?[]:[{titleId:'PPSA00001_00',name:'Game',localizedName:'游戏',category:'ps5_native_game',playDuration:'PT2H',localizedImageUrl:'https://image.api.playstation.com/icon.jpg',concept:{id:123,name:'Game',titleIds:['PPSA00001_00'],media:{images:[{type:'MASTER',url:'https://image.api.playstation.com/master.jpg'},{type:'GAMEHUB_COVER_ART',url:'https://image.api.playstation.com/wide.jpg'}]}}},{titleId:'CUSA00002_00',name:'PS4 Game',category:'ps4_game',playDuration:'PT1H',imageUrl:'https://image.api.playstation.com/ps4.jpg'}]});};
 const result=await fetchPsnGames('access-token',fetchImpl);
 assert.equal(result.totalCount,2);assert.equal(result.games.length,2);
 assert.equal(result.games[0].name,'游戏');assert.equal(result.games[0].seconds,7200);
 assert.equal(result.games[0].conceptId,'123');
 assert.deepEqual(result.games[0].conceptImages.map(x=>x.type),['MASTER','GAMEHUB_COVER_ART']);
 assert.ok(calls[0].includes('categories=ps4_game%2Cps5_native_game'));
});
test('PSN trophy catalog and group, definitions, earned-state endpoints are read with correct service',async()=>{
 const calls=[];
 const fetchImpl=async url=>{calls.push(String(url));const parsed=new URL(url);
  if(parsed.pathname.endsWith('/trophyTitles'))return Response.json({totalItemCount:1,trophyTitles:[{npCommunicationId:'NPWR12345_00',npServiceName:'trophy',trophyTitleName:'Game',trophyTitlePlatform:'PS4',trophySetVersion:'01.00'}]});
  if(parsed.pathname.endsWith('/trophyGroups'))return Response.json({trophyGroups:[{trophyGroupId:'default',trophyGroupName:'Game'}]});
  if(parsed.pathname.endsWith('/trophyGroups/all/trophies'))return Response.json({totalItemCount:1,trophies:[{trophyId:1,trophyGroupId:'default'}]});
  throw Error('Unexpected '+url);
 };
 const titles=await fetchPsnTrophyTitles('token',fetchImpl);assert.equal(titles.length,1);
 const detail=await fetchPsnTitleDetails('token',titles[0],fetchImpl);
 assert.equal(detail.groups[0].trophyGroupName,'Game');assert.equal(detail.definitions[0].trophyId,1);
 assert.ok(calls.some(url=>url.includes('/users/me/npCommunicationIds/NPWR12345_00/trophyGroups/all/trophies')));
});

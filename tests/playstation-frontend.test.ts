import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePlayStationLibrary,normalizePlayStationHistory} from '../src/playstation.ts';
import {completion} from '../src/completion.ts';
import {matchesPlatform} from '../src/nintendo.ts';
import {mythicPosterWall} from '../src/mythic-posters.ts';
const id='playstation:concept:123',at='2026-12-10T10:00:00Z';
const state={schemaVersion:1,platform:'PlayStation',fetchedAt:at,games:[{gameId:id,title:'Example',totalPlaytimeSeconds:3600,platforms:['PS4','PS5'],trophyTitleIds:['NPWR1'],artwork:{square:'playstation-media/0123456789abcdef0123456789abcdef.webp'}}],trophyTitles:[{communicationId:'NPWR1',gameIds:[id],detailStatus:'complete',total:3,earned:2,groups:[{id:'default',name:'Base'},{id:'001',name:'DLC'}],trophies:[{id:'1',groupId:'default',name:'First',type:'bronze',earned:true,earnedAt:'2026-12-01T10:00:00Z'},{id:'2',groupId:'default',name:'Platinum',type:'platinum',earned:true,earnedAt:at},{id:'3',groupId:'001',name:'DLC',type:'gold',earned:false,rarity:4.5}]}]};
test('PlayStation uses verified base completion independently of DLC',()=>{const g=normalizePlayStationLibrary(state,'/app/').games[0];assert.equal(g.minutes,60);assert.equal(g.achievements?.[1].trophyType,'platinum');assert.equal(completion(g).mythic,true);assert.equal(completion(g).full,false);assert.equal(matchesPlatform(g,'xbox'),false);assert.equal(matchesPlatform(g,'playstation'),true);assert.equal(mythicPosterWall([g])[0].mythicAt,Date.parse(at));});
test('Incomplete detail never invents a platinum award',()=>{const broken=structuredClone(state);broken.trophyTitles[0].detailStatus='unavailable';broken.trophyTitles[0].earned=3;const g=normalizePlayStationLibrary(broken,'/').games[0];assert.equal(completion(g).mythic,false);assert.equal(completion(g).full,false);});

test('PSN history exposes merged game counts, chronological order and verified legacy mechanisms',()=>{
 const rows=[
  {at:'2026-12-10T09:49:40Z',games:20,titleIds:22},
  {at:'2026-12-11T04:20:10Z',games:20,titleIds:22},
  {at:'2026-12-11T05:20:10Z',games:21,mechanism:'schedule'},
  {at:'2026-12-11T06:20:10Z',games:21,mechanism:'manual'},
  {at:'2026-12-09T01:00:00Z',games:20},
  {at:'bad',games:10},{at:'2026-12-10T00:00:00Z',games:-1}
 ];
 const library=normalizePlayStationLibrary({...state,syncHistory:rows},'/');
 assert.deepEqual(library.history.map(x=>x.mechanism),['manual','schedule','schedule','manual','unknown']);
 assert.deepEqual(library.history.map(x=>x.games),[21,21,20,20,20]);
 assert.deepEqual(normalizePlayStationLibrary(state,'/').history,[]);
 assert.equal(normalizePlayStationHistory([...rows,rows[0]]).length,5);
 assert.equal(normalizePlayStationHistory(Array.from({length:40},(_,i)=>({at:new Date(Date.UTC(2026,11,1,i)).toISOString(),games:1}))).length,30);
});

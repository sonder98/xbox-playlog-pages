import {test} from 'node:test';
import assert from 'node:assert/strict';
import {completion,validateGroups} from '../src/completion.ts';
import {mergeAchievementPage} from '../scripts/exophase-page.ts';
import type {Game,Achievement,AchievementGroup} from '../src/data.ts';
const achievements:Achievement[]=[1,2,3].map(n=>({id:String(n),name:'Formal name '+n,image:'',rarity:3.2,unlocked:n<3,unlockedAt:null}));
const groups:AchievementGroup[]=[{id:'base',name:'本体',kind:'base',total:2,earned:0,achievementIds:['1','2']},{id:'update',name:'Title Update',kind:'update',total:1,earned:0,achievementIds:['3']}];
const game:Game={id:'1',name:'Test',image:'',devices:[],minutes:null,lastPlayed:null,earned:2,total:3,score:50,maxScore:100};
test('base completed with unfinished update is Mythic and not Full',()=>{const verified=validateGroups(groups,achievements,3,2);assert.ok(verified);const state=completion({...game,groups:verified,groupStatus:'verified'});assert.equal(state.mythic,true);assert.equal(state.full,false);assert.equal(state.base?.total,2);});
test('Full is also Mythic; unavailable grouping cannot infer base or 1000G',()=>{assert.equal(completion({...game,earned:3}).mythic,true);assert.equal(completion({...game,score:1000}).mythic,false);assert.equal(completion({...game,total:0,earned:0}).mythic,false);assert.equal(completion(game).known,false);});
test('reject mismatched counts, duplicate or absent IDs and ambiguous base',()=>{assert.equal(validateGroups(groups,achievements,4,2),undefined);assert.equal(validateGroups(groups,achievements,3,1),undefined);assert.equal(validateGroups([{...groups[0],achievementIds:['1','1']},groups[1]],achievements,3,2),undefined);assert.equal(validateGroups([{...groups[0],achievementIds:['1','9']},groups[1]],achievements,3,2),undefined);assert.equal(validateGroups(groups.map(g=>({...g,kind:'dlc' as const})),achievements,3,2),undefined);});
test('earned feed joins master IDs and preserves formal names, rarity and unlock times',()=>{const merged=mergeAchievementPage(game,{groups,achievements},[{masterAwardId:'1',timestamp:1700000000},{masterAwardId:'2',timestamp:1700000001}]);assert.equal(merged.groupStatus,'verified');assert.equal(merged.achievements?.[0].name,'Formal name 1');assert.equal(merged.achievements?.[0].rarity,3.2);assert.equal(merged.achievements?.[0].unlockedAt,'2023-11-14T22:13:20.000Z');assert.equal(merged.achievements?.[2].unlocked,false);assert.equal(merged.groups?.[0].earned,2);});
test('stale or unrecognized earned metadata is unavailable rather than a false Mythic',()=>{const merged=mergeAchievementPage(game,{groups,achievements},[{masterAwardId:'1',timestamp:1},{masterAwardId:'99',timestamp:1}]);assert.equal(merged.groupStatus,'unavailable');assert.equal(completion(merged).mythic,false);});

test('Apex requires every achievement, including DLC and title updates; base-only completion qualifies',()=>{
 const base={...groups[0],earned:2};
 const extra={...groups[1],earned:0};
 const baseOnly=completion({...game,total:2,earned:2,groups:[base],groupStatus:'verified'});
 assert.equal(baseOnly.full,true);assert.equal(baseOnly.mythic,true);
 const partial=completion({...game,groups:[base,extra],groupStatus:'verified'});
 assert.equal(partial.full,false);assert.equal(partial.mythic,true);
 for(const kind of ['dlc','update'] as const){
  const done=completion({...game,earned:3,groups:[base,{...extra,kind,earned:1}],groupStatus:'verified'});
  assert.equal(done.full,true);assert.equal(done.mythic,true);
 }
 assert.equal(completion({...game,total:0,earned:0}).full,false);
});

test('Premium Apex artwork requires verified DLC and all achievements; base-only, update-only and unknown grouping remain original',()=>{
 const base={...groups[0],earned:2},dlc={...groups[1],kind:'dlc' as const,earned:1};
 assert.equal(completion({...game,total:2,earned:2,groupStatus:'verified',groups:[base]}).apexVisual,false);
 assert.equal(completion({...game,earned:3,groupStatus:'verified',groups:[base,dlc]}).apexVisual,true);
 assert.equal(completion({...game,earned:2,groupStatus:'verified',groups:[base,{...dlc,earned:0}]}).apexVisual,false);
 assert.equal(completion({...game,earned:3,groupStatus:'verified',groups:[base,{...dlc,kind:'update'}]}).apexVisual,false);
 assert.equal(completion({...game,earned:3,groupStatus:'unavailable',groups:[base,dlc]}).apexVisual,false);
 assert.equal(completion({...game,earned:3}).full,true);
});

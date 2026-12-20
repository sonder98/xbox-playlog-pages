import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scoreTitle,uniqueScoreMatch} from '../src/score-title.ts';
import {publicReviewForTitle,addMissingPublicReviews} from '../src/score-reference.ts';
test('public PC references match known titles and verified aliases',()=>{
 const cases:[string,number][]=[
  ['Alan Wake 2',89],['Call of Duty®: Black Ops 6 - Launcher',83],
  ['Call of Duty®: Modern Warfare® - Digital Standard Edition (Windows)',81],
  ["Hellblade II: Senua's Saga",81],['METRO Exodus Enhanced Edition (Windows)',85],
  ['RESIDENT EVIL 3 for Windows',77],['Sekiro™: Shadows Die Twice - GOTY Edition',88],
  ['Yakuza 0 for Windows 10',86]
 ];
 for(const [name,score] of cases)assert.equal(publicReviewForTitle(name)?.score,score,name);
});
test('do not guess shared launchers, different games or different editions',()=>{
 for(const name of ['Call of Duty®','Call of Duty Black Ops 7','Yakuza 0 Director’s Cut','Metro Exodus','Resident Evil 2','Alan Wake Remastered','Hellblade','The Exit 8','Constructor'])assert.equal(publicReviewForTitle(name),null,name);
 assert.equal(scoreTitle('Cyberpunk™ 2077'),'cyberpunk 2077');
 assert.equal(uniqueScoreMatch('Example for Windows',['Example','Example (Windows 10)'],x=>x),null);
 assert.equal(uniqueScoreMatch('Example',['Example','Example for Windows'],x=>x),'Example');
});
test('only fill missing scores, never overwrite snapshot values',()=>{
 const original=new Map([['a',91]]);
 const result=addMissingPublicReviews(original,[{id:'a',name:'Alan Wake 2'},{id:'b',name:'Yakuza 0 for Windows 10'},{id:'c',name:'Call of Duty'}]);
 assert.deepEqual([...result],[['a',91],['b',86]]);
 assert.deepEqual([...original],[['a',91]]);
});

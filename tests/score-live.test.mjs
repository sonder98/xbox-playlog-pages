import test from 'node:test';
import assert from 'node:assert/strict';
import {scoreEntries} from '../src/score-live.ts';
import {scoreTargets,selectVerifiedScore,needsScoreCheck,collectScoreGames,refreshScores,seedKnownScore} from '../scripts/refresh-metascores.mjs';
import {indexCartridgeCatalog} from '../src/cartridge-catalog.ts';
const catalog=indexCartridgeCatalog({version:1,ids:{},games:[{id:'g-98adc4ecc3a9d06b',names:['The Legend of Zelda: Ocarina of Time'],editions:{'2':{regions:{JPN:['LB-AA9JA-JPN-0']}}}}]});
test('new titles and missing scores are daily, verified scores weekly; reject wrong platform',()=>{
 const now=Date.parse('2026-12-25T00:00:00Z'),c={version:1,scores:{},attempts:{}};
 assert.equal(needsScoreCheck(c,'123',now),true);
 c.attempts['123']=new Date(now-1000).toISOString();assert.equal(needsScoreCheck(c,'123',now),false);
 c.scores['123']={checkedAt:new Date(now-2*86400000).toISOString()};delete c.attempts['123'];assert.equal(needsScoreCheck(c,'123',now),false);
 const game={id:'nintendo:title:1',name:'The Legend of Zelda: Ocarina of Time',platform:'nintendo'};
 assert.deepEqual(scoreTargets(game,catalog),['nintendo-switch-2','switch-2']);
 assert.equal(seedKnownScore(game,scoreTargets(game,catalog),catalog).score,95);
 assert.equal(selectVerifiedScore([{slug:'old',platforms:[{slug:'nintendo-64',criticScoreSummary:{score:99}}]}],scoreTargets(game,catalog)),null);
 assert.equal(selectVerifiedScore([{slug:'new',platforms:[{slug:'nintendo-switch-2',criticScoreSummary:{score:95}}]}],scoreTargets(game,catalog)).score,95);
 assert.equal(selectVerifiedScore([{slug:'a',platforms:[{slug:'pc',criticScoreSummary:{score:95}}]},{slug:'b',platforms:[{slug:'pc',criticScoreSummary:{score:99}}]}],['pc']),null);
});
test('failed lookup preserves score and marks attempt without inventing values',async()=>{
 const now=Date.parse('2026-12-25T00:00:00Z'),c={version:1,scores:{'123':{score:87,platform:'PC',source:'fixture',checkedAt:'2026-12-01T00:00:00Z'}},attempts:{}};
 await refreshScores(c,[{id:'123',name:'Fixture',platform:'xbox'}],catalog,{now,fetcher:async()=>new Response('',{status:503}),budgetMs:3000});
 assert.equal(scoreEntries(c).get('123'),87);assert.equal(c.attempts['123'],new Date(now).toISOString());
 const games=collectScoreGames({records:[{games:[{id:'123',name:'X'}]}]},{games:[{gameId:'nintendo:title:1',titleName:'N'}]},{games:[{gameId:'playstation:title:1',title:'P'}]},{games:[{appid:42,name:'S',score:88}]});
 assert.equal(games.length,4);
});

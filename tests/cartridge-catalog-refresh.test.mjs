import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCsv,sheetGroups,mergeCartridgeSources} from '../tools/cartridge-catalog-refresh.mjs';
const base={version:1,ids:{'0100000000000000':'a'},games:[{id:'a',names:['fixture'],editions:{'2':{regions:{USA:['LN-ABCDE-USA-0'],ASI:['']}}}}]};
const hdr='Master Title,Game Title,Region,Release Date,Card Type,Cart ID\n';
const rows=hdr+'Fixture,Fixture,USA,2026/12/01,Game Card,LN-ABCDE-JPN-0\nFixture,Fixture,ASI,2026/12/01,Game Card,LN-ABCDE-JN1-0\n"New, game","New, game",JPN,2026/12/01,Game-Key Card,LP-XYZ12-JPN-0\nFuture,Future,JPN,2027/01/01,Game Card,LB-AAAAA-JPN-0\nBox,Box,JPN,2026/12/01,Code in a Box,LB-BBBBB-JPN-0\nUnknown,Unknown,JPN,2026/12/01,Game Card,\n';
test('complete exact title rows fill unknowns; conflicts and digital boxes stay out',()=>{
 const {groups}=sheetGroups(rows,'2','2026-12-13');
 const {catalog,stats}=mergeCartridgeSources(base,groups);
 assert.equal(stats.addedGames,1);assert.equal(stats.filledRegions,2);assert.equal(stats.conflicts,1);
 assert.deepEqual(catalog.games[0].editions['2'].regions,{USA:['LN-ABCDE-USA-0'],ASI:['LN-ABCDE-JN1-0']});
 assert.equal(catalog.games[1].names[0],'new, game');assert.deepEqual(catalog.ids,base.ids);
 assert.equal(base.games[0].editions['2'].regions.ASI[0],'');
 assert.deepEqual(mergeCartridgeSources(catalog,groups).catalog,catalog);
});
test('partial or ambiguous rows do not open regions or create duplicate products',()=>{
 const d=hdr+'Fixture,Fixture,ASI,2026/12/01,Game Card,LN-ABCDE-JN1-0\nFixture,Fixture,ASI,2026/12/01,Game Card,\nAlias,Alias,JPN,2026/12/01,Game Card,LN-ABCDE-JPN-0\n';
 const {catalog}=mergeCartridgeSources(base,sheetGroups(d,'2','2026-12-13').groups);
 assert.deepEqual(catalog,base);assert.throws(()=>sheetGroups('error','2','2026-12-13',1));
 assert.throws(()=>sheetGroups(rows,'2','2026-12-13',8000));assert.deepEqual(parseCsv('"a,b","c""d"\r\n'),[['a,b','c"d']]);
});

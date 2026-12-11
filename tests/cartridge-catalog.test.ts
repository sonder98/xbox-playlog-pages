import test from 'node:test';import assert from 'node:assert/strict';
import {indexCartridgeCatalog,matchCartridgeCatalog,resolveCatalogCode} from '../src/cartridge-catalog.ts';
const game={id:'zelda',names:['zelda'],editions:{'1':{regions:{JPN:['LA-H-AXN7A-JPN'],USA:['LA-H-AXN7A-USA']}},'2':{regions:{JPN:['LN-AXN7B-JPN-0'],USA:['LN-AXN7B-USA-0','LP-AXN7C-USA-0'],CHT:['LN-XXXXX-CHT-0'],KOR:['LN-AXN7B-KOR-0','']}}}};
const index=indexCartridgeCatalog({version:1,games:[game,{id:'other',names:['other'],editions:{}}],ids:{'0100000000000000':'zelda'}});
test('exact name, explicit Switch 2 suffix and ID bridge match conservatively',()=>{
 assert.equal(matchCartridgeCatalog(index,{id:'nintendo:title:x',name:'Zelda – Nintendo Switch 2 Edition'})?.id,'zelda');
 assert.equal(matchCartridgeCatalog(index,{id:'nintendo:title:0100000000000000',name:'unknown'})?.id,'zelda');
 assert.equal(matchCartridgeCatalog(index,{id:'nintendo:title:0100000000000000',name:'Other'}),undefined);
 assert.equal(matchCartridgeCatalog(index,{id:'nintendo:title:0100000000000000',name:'Zelda Demo'}),undefined);
});
test('only explicitly confirmed physical kind and region produce verified unique codes',()=>{
 assert.equal(resolveCatalogCode(game,{kind:'physical1',updatedAt:0,region:'JPN'}),'LA-H-AXN7A-JPN');
 assert.equal(resolveCatalogCode(game,{kind:'physical2',updatedAt:0,region:'JPN'}),'LN-AXN7B-JPN-0');
 assert.equal(resolveCatalogCode(game,{kind:'physical2',updatedAt:0,region:'USA'}),'');
 assert.equal(resolveCatalogCode(game,{kind:'physical2',updatedAt:0,region:'USA',code:'LP-AXN7C-USA-0'}),'LP-AXN7C-USA-0');
 assert.equal(resolveCatalogCode(game,{kind:'physical2',updatedAt:0,region:'CHT'}),'');
 assert.equal(resolveCatalogCode(game,{kind:'physical2',updatedAt:0,region:'KOR'}),'');
 assert.equal(resolveCatalogCode(game,{kind:'physical2',updatedAt:0}),'');
 assert.equal(resolveCatalogCode(game,{kind:'digital1',updatedAt:0}),'');
});

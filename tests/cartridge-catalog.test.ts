import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {availableCartridgeKinds,availableCartridgeRegions,cartridgeCoverAvailable,editionFor,indexCartridgeCatalog,matchCartridgeCatalog,resolveCatalogCode,loadCartridgeCatalog,peekCartridgeCatalog} from '../src/cartridge-catalog.ts';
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

const productionCatalog=JSON.parse(readFileSync('public/cartridge-catalog.json','utf8'));
const productionIndex=indexCartridgeCatalog(productionCatalog);
test('Ring Fit resolves from its Switch title ID and only exposes its NS1 physical edition',()=>{
 const match=matchCartridgeCatalog(productionIndex,{id:'nintendo:title:01002ff008c24000',name:'Unmatched localized title',titleIds:['01002ff008c24000']});
 assert.equal(match?.id,'g-6bc3f666de10a324');
 assert.equal(resolveCatalogCode(match,{kind:'physical1',updatedAt:0,region:'JPN'}),'LA-H-AL3PA-JPN');
 assert.equal(resolveCatalogCode(match,{kind:'physical1',updatedAt:0,region:'CHT'}),'LA-H-AL3PA-CHT');
 assert.equal(resolveCatalogCode(match,{kind:'physical2',updatedAt:0,region:'JPN'}),'','A Switch 1 cartridge must not be mislabeled as a Switch 2 physical edition');
});

test('catalog-driven options omit physical generations and regions without complete cartridge codes',()=>{
 const incomplete={id:'incomplete',names:['incomplete'],editions:{'1':{regions:{JPN:['LA-H-AXN7A-JPN','XXXXX'],USA:['LA-H-AXN7A-USA']}},'2':{regions:{CHT:['LN-XXXXX-CHT-0']}}}};
 assert.deepEqual(availableCartridgeKinds(incomplete),['physical1','digital1','digital2']);
 assert.deepEqual(availableCartridgeRegions(incomplete.editions['1']),['USA']);
 assert.deepEqual(availableCartridgeRegions(incomplete.editions['2']),[]);
 assert.deepEqual(availableCartridgeKinds(undefined),['digital1','digital2']);
});
test('Hades title ID resolves to its NS1 physical edition and does not offer a CHT code',()=>{
 const hades=matchCartridgeCatalog(productionIndex,{id:'nintendo:title:0100535012974000',name:'Unmatched localized title',titleIds:['0100535012974000']});
 assert.equal(hades?.id,'g-915320dfdd5b3b49');
 assert.deepEqual(availableCartridgeKinds(hades),['physical1','digital1','digital2']);
 assert.deepEqual(availableCartridgeRegions(editionFor(hades,'physical1')),['JPN','USA','EUR','KOR','AUS']);
 assert.equal(resolveCatalogCode(hades,{kind:'physical1',updatedAt:0,region:'CHT'}),'');
 assert.equal(resolveCatalogCode(hades,{kind:'physical1',updatedAt:0,region:'EUR'}),'LA-H-AY9RA-EUR');
});

test('warm catalog is reused synchronously and a failed request can be retried',async t=>{
 let calls=0;
 t.mock.method(globalThis,'fetch',async()=>{calls++;return calls===1?new Response('',{status:503}):Response.json({version:1,games:[game],ids:{}});});
 const base='/catalog-cache-test/';
 assert.equal(peekCartridgeCatalog(base),undefined);
 assert.equal(await loadCartridgeCatalog(base),undefined);
 assert.equal(peekCartridgeCatalog(base),undefined);
 const first=loadCartridgeCatalog(base);
 assert.equal(loadCartridgeCatalog(base),first);
 const result=await first;
 assert.equal(peekCartridgeCatalog(base),result);
 assert.equal(await loadCartridgeCatalog(base),result);
 assert.equal(calls,2);
});

test('physical generation and market options require verified codes and a cached regional cover',()=>{
 const hasCover=(region:string)=>region==='JPN';
 assert.deepEqual(availableCartridgeRegions(game.editions['2'],hasCover),['JPN']);
 assert.deepEqual(availableCartridgeKinds(game,()=>false),['digital1','digital2']);
 assert.deepEqual(availableCartridgeKinds(game,hasCover),['physical1','physical2','digital1','digital2']);
 const special={regions:{ASI:['LP-AAMJA-JN1-0'],USA:['LA-H-A7RAA-USA1'],KOR:['LP-XXXXX-JN1-0']}};
 assert.deepEqual(availableCartridgeRegions(special),['USA','ASI']);
});

test('Ocarina of Time exposes the verified Japanese NS2 cartridge even before regional art is cached',()=>{
 const game={id:'nintendo:title:ocarina',name:'The Legend of Zelda: Ocarina of Time',image:'official-square'};
 const match=matchCartridgeCatalog(productionIndex,game);
 assert.equal(match?.id,'g-98adc4ecc3a9d06b');
 const cover=(region:Parameters<typeof cartridgeCoverAvailable>[2])=>cartridgeCoverAvailable(match,game,region);
 assert.deepEqual(availableCartridgeKinds(match,cover),['physical2','digital1','digital2']);
 assert.deepEqual(availableCartridgeRegions(editionFor(match,'physical2'),cover),['JPN']);
 assert.equal(resolveCatalogCode(match,{kind:'physical2',region:'JPN',updatedAt:1}),'LB-AA9JA-JPN-0');
 assert.equal(cartridgeCoverAvailable(match,{image:''},'JPN'),false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {RasterCache,cartridgeRasterKey} from '../src/cartridge/raster-cache.js';
test('cartridge raster keys distinguish artwork, edition, code, theme and resolution',()=>{
 const spec={release:{id:'game',original:'cover-a'},displayKind:'physical1',code:'A'};
 const key=cartridgeRasterKey(spec,false,480,true,'light');
 assert.equal(key,cartridgeRasterKey(structuredClone(spec),false,480,true,'light'));
 for(const args of [[{...spec,code:'B'},false,480,true,'light'],[{...spec,displayKind:'physical2'},false,480,true,'light'],[{...spec,release:{...spec.release,original:'cover-b'}},false,480,true,'light'],[spec,false,720,true,'light'],[spec,false,480,true,'dark'],[spec,false,480,false,'light']])assert.notEqual(key,cartridgeRasterKey(...args));
});
test('raster cache evicts least recently used entries and releases oversized rasters',()=>{
 const disposed=[],cache=new RasterCache(10,v=>v.bytes,v=>disposed.push(v.id));
 cache.set('a',{id:'a',bytes:4});cache.set('b',{id:'b',bytes:4});
 assert.equal(cache.get('a').id,'a');
 cache.set('c',{id:'c',bytes:4});assert.equal(cache.get('b'),undefined);assert.deepEqual(disposed,['b']);
 cache.set('large',{id:'large',bytes:12});assert.equal(cache.get('large'),undefined);
 assert.equal(cache.bytes,8);assert.deepEqual(disposed,['b','large']);
});

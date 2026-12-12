import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveRasterKeys,rasterStorageId,sealRaster,openRaster} from '../src/cartridge/raster-storage.js';
test('private raster cache uses deterministic opaque scoped IDs and authenticated ciphertext',async()=>{
 const [a,b,other]=await Promise.all([deriveRasterKeys('fixture-password','one'),deriveRasterKeys('fixture-password','one'),deriveRasterKeys('fixture-password','two')]);
 const spec='fixture physical2 JPN LN-AB123-JPN-0 dark';
 const id=await rasterStorageId(a,spec);
 assert.match(id,/^[a-f0-9]{64}$/);assert.equal(id,await rasterStorageId(b,spec));assert.notEqual(id,await rasterStorageId(other,spec));assert.notEqual(id,await rasterStorageId(a,spec+' light'));
 const bytes=new TextEncoder().encode('fixture PNG bytes');
 const entry=await sealRaster(a,id,bytes),next=await sealRaster(a,id,bytes);
 assert.notDeepEqual(entry.iv,next.iv);assert.notDeepEqual(new Uint8Array(entry.ciphertext),bytes);
 assert.deepEqual(new Uint8Array(await openRaster(b,id,entry)),bytes);
 await assert.rejects(openRaster(other,id,entry));await assert.rejects(openRaster(a,id+'0',entry));
 const corrupted=structuredClone(entry);new Uint8Array(corrupted.ciphertext)[0]^=1;await assert.rejects(openRaster(a,id,corrupted));
});

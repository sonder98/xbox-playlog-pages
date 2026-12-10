import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('Every PlayStation rank has a local 400×503 RGBA PNG, not an enlarged thumbnail',()=>{
 const component=readFileSync('src/components/playstation-art.tsx','utf8');
 assert.match(component,/-hd\.png/);
 for(const rank of ['platinum','gold','silver','bronze']){
  const p=readFileSync('public/ps-trophy-'+rank+'-hd.png');
  assert.equal(p.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(p.readUInt32BE(16),400);assert.equal(p.readUInt32BE(20),503);
  assert.equal(p[25],6,'RGBA alpha channel');
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {verifyWebp} from '../scripts/artwork-integrity.mjs';
test('WebP structure detects truncation, wrong type and content-address mismatch',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'art-check-'));
 try{
  const bytes=await sharp({create:{width:64,height:64,channels:3,background:'#446688'}}).webp().toBuffer();
  const file=path.join(root,createHash('sha256').update(bytes).digest('hex').slice(0,32)+'.webp');
  fs.writeFileSync(file,bytes);assert.equal(verifyWebp(file),true);assert.equal(verifyWebp(file,true),true);
  fs.writeFileSync(file,bytes.subarray(0,bytes.length-1));assert.equal(verifyWebp(file),false);
  const different=Buffer.from(bytes);different[different.length-1]^=1;fs.writeFileSync(file,different);assert.equal(verifyWebp(file,true),false);
  fs.writeFileSync(file,'<html>');assert.equal(verifyWebp(file),false);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

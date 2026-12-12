import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';

// Cheap structural validation for the large Xbox URL-addressed cache.
// Auxiliary images are content-addressed, so verify their exact bytes too.
export function webpHeaderValid(header,size){
 return header.length>=20&&size>=20&&header.toString('ascii',0,4)==='RIFF'&&
  header.readUInt32LE(4)+8===size&&header.toString('ascii',8,12)==='WEBP'&&
  ['VP8 ','VP8L','VP8X'].includes(header.toString('ascii',12,16))&&
  header.readUInt32LE(16)>0&&header.readUInt32LE(16)+20<=size;
}
export function verifyWebp(file,contentAddressed=false){
 try{
  const size=fs.statSync(file).size;
  if(size<20||size>16*1024*1024)return false;
  if(contentAddressed){
   const bytes=fs.readFileSync(file);
   return webpHeaderValid(bytes,size)&&createHash('sha256').update(bytes).digest('hex').slice(0,32)+'.webp'===path.basename(file);
  }
  const fd=fs.openSync(file,'r');
  try{const header=Buffer.alloc(20);return fs.readSync(fd,header,0,20,0)===20&&webpHeaderValid(header,size);}
  finally{fs.closeSync(fd);}
 }catch{return false;}
}

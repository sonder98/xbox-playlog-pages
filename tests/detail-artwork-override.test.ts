import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import sharp from 'sharp';
import {detailArtworkOverride,INFINITE_WARFARE_PC_DETAIL} from '../src/detail-artwork-override.ts';

const pcBox='https://store-images.s-microsoft.com/image/apps.27131.13510798887670808.1152921504711551348.18914d77-5da2-4f44-ba13-7f876ae74bde';
test('only the exact Windows PC edition gets a pinned detail screenshot',()=>{
 const pc={id:'pc-fixture',name:'Call of Duty®: Infinite Warfare (PC)',image:''};
 assert.equal(detailArtworkOverride(pc),INFINITE_WARFARE_PC_DETAIL);
 assert.equal(detailArtworkOverride({...pc,id:'796798669'}),null);
 assert.equal(detailArtworkOverride({...pc,name:'Call of Duty®: Infinite Warfare'}),null);
 assert.equal(detailArtworkOverride({...pc,name:'Call of Duty®: Infinite Warfare',image:pcBox+'?w=1080'}),INFINITE_WARFARE_PC_DETAIL);
 assert.equal(detailArtworkOverride({...pc,id:'796798669',name:'Call of Duty®: Infinite Warfare',image:pcBox}),null);
 assert.equal(detailArtworkOverride({...pc,name:'Call of Duty®: Infinite Warfare Digital Deluxe',image:pcBox}),null);
 assert.equal(detailArtworkOverride({...pc,name:'Call of Duty®: WWII (PC)'}),null);
});
test('replacement is the audited PC product screenshot, a real landscape file without dominant placeholder green',async()=>{
 const manifest=JSON.parse(fs.readFileSync('public/artwork-audit/infinite-warfare-pc/manifest.json','utf8'));
 const item=manifest.images.find((x:{file:string})=>'artwork-audit/infinite-warfare-pc/'+x.file===INFINITE_WARFARE_PC_DETAIL);
 assert.equal(item.productId,'9NBLGGH52PH9');
 assert.equal(item.purpose,'Screenshot');
 const file='public/'+INFINITE_WARFARE_PC_DETAIL;
 const info=await sharp(file).metadata();
 assert.ok(info.width&&info.height&&info.width/info.height>1.7&&info.width>=960);
 const {data,info:raw}=await sharp(file).resize(96,54,{fit:'fill'}).removeAlpha().toColourspace('srgb').raw().toBuffer({resolveWithObject:true});
 let green=0;
 for(let i=0;i<data.length;i+=raw.channels)if(data[i+1]>85&&data[i+1]>data[i]*1.45&&data[i+1]>data[i+2]*1.45)green++;
 assert.ok(green/(raw.width*raw.height)<.6,'Replacement must not resemble the bright green placeholder');
});

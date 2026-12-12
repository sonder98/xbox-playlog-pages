import test from 'node:test';
import assert from 'node:assert/strict';
import {coverArtwork} from '../src/cover-artwork.ts';
import type {Game} from '../src/data.ts';
test('cover warmup uses the real detail candidate order, including audited replacement',()=>{
 const g={id:'1',name:'Fixture',cachedImage:'small',cachedImageLarge:'large',cachedDetailImage:'hero',detailImage:'remote',imageWide:'wide',image3x:'large',image:'small'} as Game;
 assert.deepEqual(coverArtwork(g,true,'/app/'),{landscapes:['hero','remote','wide'],candidates:['hero','remote','wide','large','small']});
 assert.deepEqual(coverArtwork(g,false,'/app/').candidates,['small','large']);
 assert.equal(coverArtwork({...g,name:'Call of Duty: Infinite Warfare (PC)'},true,'/app/').candidates[0],'/app/artwork-audit/infinite-warfare-pc/images/001-Screenshot-9NBLGGH52PH9.webp');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {beijingDay,mythicBackdrop,mythicBackdropCandidates,mythicCoverCandidates} from '../src/mythic-assets.ts';
import type {Game} from '../src/data.ts';
test('Mythic fallback keeps original daily index and never uses another game or square as background',()=>{
 const game={posterScreenshots:['original0','original1'],cachedPosterScreenshots:['full0','full1'],cachedPosterScreenshotsSmall:['preview0','preview1'],posterRotationStartDay:'2026-12-12',posterImage:'poster',cachedPosterImage:'cachedPoster',detailImage:'hero',detailImagePurpose:'TitledHeroArt',cachedDetailImage:'cachedHero',image:'square',cachedImage:'small',cachedImageLarge:'large'} as Game;
 const day=beijingDay(Date.parse('2026-12-12T05:00:00Z'));
 assert.equal(mythicBackdrop(game,day),'full0');
 assert.deepEqual(mythicBackdropCandidates(game,day),['full0','preview0','original0','cachedPoster','poster','cachedHero','hero']);
 assert.equal(mythicBackdropCandidates(game,day+1,true)[0],'preview1');
 assert.ok(!mythicBackdropCandidates(game,day).includes('square'));assert.deepEqual(mythicCoverCandidates(game),['small','large','square']);
});

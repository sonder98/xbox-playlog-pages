import test from 'node:test';
import assert from 'node:assert/strict';
import {
 isNestedRoute,isStaleNavigationEntry,navigationDepth,navigationScrollY,parsePageRoute,planTabNavigation,withNavigationState,
 type PageRoute, type PageTab
} from '../src/navigation-state.ts';

const route=(tab:PageTab,extra:Partial<Omit<PageRoute,'tab'>>={})=>({tab,...extra});

test('switching between root tabs replaces the current entry and the active tab is a no-op',()=>{
 const root={playlog:true,epoch:'one',depth:0,scrollY:240};
 assert.deepEqual(planTabNavigation(route('manage'),'library',root),
  {action:'replace',target:'library',resetScroll:false});
 assert.deepEqual(planTabNavigation(route('manage'),'manage',root),{action:'none'});
});

test('switching tabs from a nested game or achievement view unwinds the full detail stack',()=>{
 for(const nested of [
  route('library',{gameId:'123'}),
  route('achievements',{dayId:'2026-11-26'}),
  route('achievements',{showcase:true}),
  route('achievements',{gapShowcase:true}),
  route('library',{mythicShowcase:true}),
  route('library',{mythicShowcase:true,mythicPosterId:'123'}),
  route('library',{gameId:'123',mythicPosterId:'123'})
 ]){
  assert.equal(isNestedRoute(nested),true);
  assert.deepEqual(planTabNavigation(nested,'manage',{playlog:true,epoch:'one',depth:2}),
   {action:'unwind',steps:2,target:'manage'});
 }
});

test('Mythic gallery and poster routes are nested so tab switches unwind them safely',()=>{
 const gallery=route('library',{mythicShowcase:true});
 const poster=route('library',{mythicShowcase:true,mythicPosterId:'123'});
 const detailPoster=route('library',{gameId:'123',mythicPosterId:'123'});
 assert.equal(isNestedRoute(gallery),true);
 assert.equal(isNestedRoute(poster),true);
 assert.equal(isNestedRoute(detailPoster),true);
 assert.deepEqual(planTabNavigation(gallery,'overview',{playlog:true,epoch:'one',depth:1}),
  {action:'unwind',steps:1,target:'overview'});
 assert.deepEqual(planTabNavigation(poster,'manage',{playlog:true,epoch:'one',depth:2}),
  {action:'unwind',steps:2,target:'manage'});
 assert.deepEqual(planTabNavigation(detailPoster,'overview',{playlog:true,epoch:'one',depth:2}),
  {action:'unwind',steps:2,target:'overview'});
});

test('a directly opened detail with no in-app history replaces to its tab instead of navigating outside',()=>{
 const direct=route('achievements',{dayId:'2026-11-26'});
 assert.deepEqual(planTabNavigation(direct,'achievements',{playlog:true,epoch:'one',depth:0}),
  {action:'replace',target:'achievements',resetScroll:true});
 assert.deepEqual(planTabNavigation(direct,'library',{playlog:true,epoch:'one',depth:0}),
  {action:'replace',target:'library',resetScroll:false});
});

test('history state parsing rejects invalid depth and scroll values',()=>{
 assert.equal(navigationDepth(null),0);
 assert.equal(navigationDepth({playlog:true,depth:-1}),0);
 assert.equal(navigationDepth({playlog:true,depth:1.5}),0);
 assert.equal(navigationDepth({playlog:false,depth:4}),0);
 assert.equal(navigationDepth({playlog:true,depth:3}),3);
 assert.equal(navigationScrollY({scrollY:-2},17),17);
 assert.equal(navigationScrollY({scrollY:NaN},17),17);
 assert.equal(navigationScrollY({scrollY:125.5},17),125.5);
});

test('navigation epochs identify abandoned tab and detail entries without blocking current details',()=>{
 assert.equal(isStaleNavigationEntry({playlog:true,epoch:'old'},'new'),true);
 assert.equal(isStaleNavigationEntry({playlog:true},'new'),true);
 assert.equal(isStaleNavigationEntry({playlog:true,epoch:'new'},'new'),false);
 assert.equal(isStaleNavigationEntry({playlog:false,epoch:'old'},'new'),false);
 const preserved=withNavigationState({other:'keep'},'new',0,90);
 assert.deepEqual(preserved,{other:'keep',playlog:true,epoch:'new',depth:0,scrollY:90});
});

test('a linked Overview destination has one return entry; any explicit tab selection unwinds it',()=>{
 const linked={playlog:true,epoch:'one',depth:1,scrollY:0};
 for(const from of [route('library'),route('achievements'),route('dusty'),route('achievements',{showcase:true}),route('achievements',{gapShowcase:true}),route('achievements',{dayId:'2026-11-26'}),route('overview',{gameId:'123'})]){
  for(const target of ['overview','library','achievements','manage'] as const){
   assert.deepEqual(planTabNavigation(from,target,linked),{action:'unwind',steps:1,target});
  }
 }
});


test('Mythic posters opened from any game detail preserve the originating tab and game route',()=>{
 for(const tab of ['overview','library','achievements','manage','dusty'] as const){
  const poster=parsePageRoute('#'+tab+'/game/123/mythic');
  assert.equal(poster.tab,tab);
  assert.equal(poster.gameId,'123');
  assert.equal(poster.mythicPosterId,'123');
  assert.equal(isNestedRoute(poster),true);
  const detail=parsePageRoute('#'+tab+'/game/123');
  assert.equal(detail.gameId,'123');
  assert.equal(detail.mythicPosterId,null);
 }
 const gallery=parsePageRoute('#library/mythic/123');
 assert.equal(gallery.mythicShowcase,true);
 assert.equal(gallery.mythicPosterId,'123');
});

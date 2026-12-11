import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeNintendoLibrary,isNintendoGame,combinedPlaytimeLedger,togglePlatform,matchesPlatform,nintendoPercent} from '../src/nintendo.ts';
import {buildActivity} from '../src/achievement-activity.ts';
import {buildHeatmapIntensities} from '../src/achievement-heat-intensity.ts';
import {dailyAchievementRecap} from '../src/daily-achievement-recap.ts';
import {monthlyPlayedGames} from '../src/monthly-played.ts';
import {emptyPlaytimeLedger} from '../src/playtime-ledger.ts';
import {normalizeDisplayPreferences} from '../src/display-preferences.ts';
const input={schemaVersion:1,platform:'Nintendo Switch',fetchedAt:'2026-12-08T12:00:00Z',dailyCoverageDates:['2026-12-03'],games:[{gameId:'nintendo:title:abc',titleName:'Test Switch',totalPlayedMinutes:120,firstPlayedAt:'2023-01-01T00:00:00Z',lastPlayedAt:'2026-12-03T00:00:00Z',imageUrl:'https://img-eshop.cdn.nintendo.net/a.png',dailyActivity:[{date:'2026-12-03',minutes:60}],artwork:{square:'nintendo-media/0123456789abcdef0123456789abcdef.webp'}}]};
test('Nintendo adapts into library without fabricated achievements or Xbox ID collision',()=>{
 const library=normalizeNintendoLibrary(input,'/app/'),g=library.games[0];
 assert.ok(isNintendoGame(g));assert.equal(g.earned,0);assert.equal(g.total,0);assert.equal(g.achievements,undefined);assert.equal(g.cachedImage,'/app/nintendo-media/0123456789abcdef0123456789abcdef.webp');
 assert.equal(nintendoPercent(g,240),50);assert.equal(togglePlatform('nintendo','nintendo'),'all');assert.equal(matchesPlatform(g,'xbox'),false);
 assert.deepEqual(normalizeDisplayPreferences({hiddenGameIds:['12',g.id]}).hiddenGameIds,['12',g.id]);
});
test('Nintendo daily ledger overlays without changing Xbox ledger; Nintendo-only heat is pure time',()=>{
 const g=normalizeNintendoLibrary(input,'/').games[0],xbox=emptyPlaytimeLedger();
 xbox.days['2026-12-03']={};xbox.days['2026-12-04']={'10':20};
 const ledger=combinedPlaytimeLedger(xbox,[g]);
 assert.equal(xbox.days['2026-12-03'][g.id],undefined);assert.equal(ledger!.days['2026-12-03'][g.id],60);
 const activity=buildActivity([g],new Date('2026-12-08T12:00:00Z'));
 const heat=buildHeatmapIntensities(activity,ledger);
 assert.equal(heat.get('2026-12-03')?.source,'nintendo');assert.equal(heat.get('2026-12-03')?.level,4);
 assert.equal(dailyAchievementRecap('2026-12-03',undefined,[g],ledger).totalMinutes,60);
 assert.equal(monthlyPlayedGames([g],[],activity).get('2026-12')?.[0].id,g.id);
});
test('invalid duplicate daily rows and invalid IDs cannot enter the application',()=>{
 const bad=structuredClone(input);bad.games[0].dailyActivity.push({...bad.games[0].dailyActivity[0]});assert.throws(()=>normalizeNintendoLibrary(bad,'/'));
 assert.throws(()=>normalizeNintendoLibrary({...input,games:[{...input.games[0],gameId:'1'}]},'/'));
});

test('optional source system metadata stays separate from unified Nintendo platform',()=>{const g=normalizeNintendoLibrary({...input,games:[{...input.games[0],sourceSystemCodes:['BEE','BEE','other','HAC']}]},'/').games[0];assert.deepEqual(g.sourceSystemCodes,['HAC','BEE']);assert.equal(g.platform,'nintendo');assert.deepEqual(g.devices,['Nintendo Switch']);assert.deepEqual(normalizeNintendoLibrary(input,'/').games[0].sourceSystemCodes,[]);});

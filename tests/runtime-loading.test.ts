import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('core browsing stays eager while management and labs load on intent',()=>{
 const d=readFileSync('src/dashboard.tsx','utf8');
 for(const path of ['game','nintendo-game','nintendo-cartridge','mythic-wall','mythic-showcase','recent-games'])assert.ok(d.includes("from './components/"+path+"'"),path);
 assert.ok(d.includes("import('./components/management-panels')"));
 for(const path of ['nintendo-manage','playstation-manage','xbox-manage','manual-sync','sync-history','mythic-font-demo','mythic-gold-demo','mythic-moment-demo'])assert.ok(!d.includes("from './components/"+path+"'"),path);
 assert.ok(d.includes("createLibraryMetrics(playtimeLedger)"));
 assert.ok(d.includes("span={libraryMetrics.span(g)}"));
 assert.ok(d.includes("manageDisplay?officialAvailableGames.filter"));
});
test('CI runs the identical unit suite once while retaining all three browser configurations and builds',()=>{
 const ci=readFileSync('.github/workflows/ci.yml','utf8');
 assert.match(ci,/suite: \[aux, mobile, desktop\]/);
 assert.match(ci,/run: npm test\n\s+if: matrix.suite == 'desktop'/);
 assert.match(ci,/run: npm run build\n\s+- name: Verify desktop and mobile/);
});

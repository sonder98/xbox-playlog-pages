import test from 'node:test';
import assert from 'node:assert/strict';
import {odysseySegments,odysseyPoint,odysseyArc} from '../src/odyssey-geometry.ts';
test('arc lengths follow actual playtime, with consistent gaps and midpoint positions',()=>{
 const segments=odysseySegments([{minutes:600},{minutes:150},{minutes:75},{minutes:175}]);
 assert.equal(segments.length,4);
 const sweep=segments.reduce((n,s)=>n+s.end-s.start,0);
 assert.ok(Math.abs((segments[0].end-segments[0].start)/sweep-.6)<1e-12);
 assert.ok(Math.abs(segments[1].start-segments[0].end-(segments[2].start-segments[1].end))<1e-12);
 assert.ok(segments.at(-1)!.end<360);
 assert.equal(odysseyPoint(0).y,37);
 assert.ok(!odysseyArc(segments[0].start,segments[0].end).includes('NaN'));
 assert.deepEqual(odysseySegments([{minutes:0}]),[]);
 assert.equal(odysseySegments([{minutes:60},{minutes:0}]).length,1);
});

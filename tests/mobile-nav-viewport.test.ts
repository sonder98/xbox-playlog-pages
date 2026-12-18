import test from 'node:test';
import assert from 'node:assert/strict';
import {mobileNavBounceInset} from '../src/mobile-nav-viewport.ts';
import {diagnosticHeartbeatDue,diagnosticRenderKey} from '../src/nav-diagnostics-policy.ts';
import {navLog,setNavDiagnosticSink} from '../src/nav-diagnostics.ts';
test('incident offsets are compensated once and return to zero on recovery',()=>{
 for(const y of [-64,-53,-37,-9,-1,0,128,666])assert.equal(mobileNavBounceInset(y,y<0?y:0),Math.max(0,-y));
 assert.equal(mobileNavBounceInset(-37,-64),64);assert.equal(mobileNavBounceInset(0,0),0);
 assert.equal(mobileNavBounceInset(NaN,-37),37);
});
test('heartbeat retains active cadence, reduces idle and skips hidden periodic work',()=>{
 assert.equal(diagnosticHeartbeatDue(true,20000,5000),true);
 assert.equal(diagnosticHeartbeatDue(true,60000,5000),false);
 assert.equal(diagnosticHeartbeatDue(true,60000,30000),true);
 assert.equal(diagnosticHeartbeatDue(false,0,30000),false);
});
test('render coalescing retains actual displacement, occlusion and hit-test changes',()=>{
 const normal=[1,1,1,1,821,894,73,894,894,0,1,0,0,440];
 const scroll=normal.slice();scroll[12]=100;
 assert.equal(diagnosticRenderKey(normal),diagnosticRenderKey(scroll));
 const bounce=normal.slice();bounce[4]=885;bounce[5]=958;bounce[9]=-64;bounce[10]=0;bounce[12]=-64;
 assert.notEqual(diagnosticRenderKey(normal),diagnosticRenderKey(bounce));
 const modal=normal.slice();modal[10]=0;modal[11]=1;assert.notEqual(diagnosticRenderKey(normal),diagnosticRenderKey(modal));
});
test('diagnostics sink failure never interrupts navigation',()=>{
 setNavDiagnosticSink(()=>{throw Error('diagnostic failure');});try{assert.doesNotThrow(()=>navLog('show',2,1));}finally{setNavDiagnosticSink(null);}
});

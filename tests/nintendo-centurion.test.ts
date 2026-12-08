import test from 'node:test';
import assert from 'node:assert/strict';
import {isCenturion} from '../src/nintendo.ts';
import type {Game} from '../src/data.ts';
test('Centurion starts at 6000 actual minutes and belongs only to Nintendo games',()=>{
 const game={id:'nintendo:title:test',minutes:5999} as Game;
 assert.equal(isCenturion(game),false);
 assert.equal(isCenturion({...game,minutes:6000}),true);
 assert.equal(isCenturion({...game,minutes:8700}),true);
 assert.equal(isCenturion({...game,minutes:null}),false);
 assert.equal(isCenturion({...game,id:'1234',minutes:30000}),false);
});

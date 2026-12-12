import test from 'node:test';
import assert from 'node:assert/strict';
import {shellProfile,shelfSide} from '../src/cartridge/shelf-material.js';
test('approved V6.4 C resin for both physical generations',()=>{
 assert.deepEqual(shellProfile(1).colors,['#282829','#222223','#1e1e1f']);
 assert.deepEqual(shellProfile(2).colors,['#b41a20','#b31a1f','#b2191e']);
 assert.equal(shelfSide(1),'#1d1d1e');assert.equal(shelfSide(2),'#8b141a');
 assert.equal(shellProfile(2).grainOpacity,.42);assert.equal(shellProfile(2).seam,'#51080d');
 assert.equal(shellProfile(2).slot,'#60060d');assert.equal(shellProfile(2).arrow,'#50070c');
});

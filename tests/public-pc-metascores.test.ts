import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicPcMetascore} from '../src/metascores.ts';
test('public PC score metadata is edition-specific and leaves unknown ratings absent',()=>{
 assert.equal(publicPcMetascore('Dispatch')?.score,87);
 assert.equal(publicPcMetascore('Well Dweller')?.score,89);
 assert.equal(publicPcMetascore('METRO Last Light Redux')?.score,76);
 assert.equal(publicPcMetascore('Metro: Last Light Redux')?.score,76);
 assert.equal(publicPcMetascore('Metro: Last Light'),null);
 assert.equal(publicPcMetascore('PlateUp!'),null);
 assert.equal(publicPcMetascore('FINAL FANTASY RESONANCE')?.score,85);
});

import test from 'node:test';import assert from 'node:assert/strict';
import {bandAlpha,bandPosition} from '../src/cartridge/light-lab-profile.js';
test('laboratory band stays visible over a wide front-facing angle sweep, without whitening all ink',()=>{
 for(let yaw=-65;yaw<=65;yaw+=5)for(let pitch=-30;pitch<=30;pitch+=10){
  const a=yaw*Math.PI/180,b=pitch*Math.PI/180,nx=Math.sin(a),ny=-Math.sin(b)*Math.cos(a),nz=Math.cos(a)*Math.cos(b);
  const center=bandPosition(nx,ny);
  for(const v of ['B','C']){
   const peak=bandAlpha(v,center,0,nx,ny,nz),opposite=bandAlpha(v,center>0?-.5:.5,0,nx,ny,nz);
   assert.ok(peak>.12&&peak<.48);assert.ok(opposite<peak*.40);
  }
 }
 assert.ok(bandPosition(-.5,0)<bandPosition(.5,0));
 assert.notEqual(bandPosition(0,-.4),bandPosition(0,.4));
 assert.equal(bandAlpha('B',0,0,1,0,0),0);
 assert.ok(bandAlpha('C',-.14,0,0,0,1)>bandAlpha('B',-.14,0,0,0,1));
});

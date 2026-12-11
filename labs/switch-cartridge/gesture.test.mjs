import test from 'node:test';
import assert from 'node:assert/strict';
import {dragScrollLeft,swipeDirection,snapIndex} from './gesture.js';

const step=100,count=7;

test('swiping left advances to the next card, which enters from the right',()=>{
  const scroll=dragScrollLeft(3*step,200,120,(count-1)*step);
  assert.equal(scroll,380);
  assert.equal(snapIndex(scroll,0,step,count),4);
  assert.equal(swipeDirection(200,120),'next-from-right');
});

test('swiping right returns to the previous card, which enters from the left',()=>{
  const scroll=dragScrollLeft(4*step,120,200,(count-1)*step);
  assert.equal(scroll,320);
  assert.equal(snapIndex(scroll,0,step,count),3);
  assert.equal(swipeDirection(120,200),'previous-from-left');
});

test('flick velocity keeps the same directional mapping and clamps at both ends',()=>{
  assert.equal(snapIndex(390,0.5,step,count),5);
  assert.equal(snapIndex(20,-0.8,step,count),0);
  assert.equal(snapIndex(580,0.8,step,count),6);
});

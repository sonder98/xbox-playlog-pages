import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {AchievementRarityIcon} from '../src/components/achievement-rarity-icon.ts';
test('rarity icon follows the same 10 percent rule on every achievement surface',()=>{
 for(const rarity of [0,0.99,1,9.99])assert.match(renderToStaticMarkup(createElement(AchievementRarityIcon,{rarity})),/lucide-gem/);
 for(const rarity of [10,11.65,27.8,100,null,NaN,-1,101])assert.match(renderToStaticMarkup(createElement(AchievementRarityIcon,{rarity})),/lucide-trophy/);
});

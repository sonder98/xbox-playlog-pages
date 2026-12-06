import {createElement} from 'react';
import {Gem,Trophy} from 'lucide-react';
import {achievementRarityTier} from '../rare-achievements.ts';

// One icon rule for all achievement rarity percentages. Unknown values
// use the same neutral trophy as ordinary achievements, not a diamond.
export function AchievementRarityIcon({rarity,size=14,commonSize=size}:{rarity:number|null;size?:number;commonSize?:number}){
 const rare=achievementRarityTier(rarity)!=='common';
 return createElement(rare?Gem:Trophy,{size:rare?size:commonSize,'aria-hidden':true});
}

import type {Achievement,Game} from './data.ts';

/** One earned Xbox achievement in the global rarity ranking.
 * Rarity is a percentage of players who unlocked it; lower means rarer.
 * A missing unlock date does not exclude a known unlocked achievement. */
export type RareAchievement={
 key:string;
 game:Game;
 achievement:Achievement;
 time:number|null;
};

/** Display tier for the original Xbox rarity percentage, not the showcase rank.
 * Both showcase rankings default to 100 entries; display tiers still use Xbox rarity. */
export function achievementRarityTier(rarity:number|null):'common'|'rare'|'ultra'{
 if(rarity===null||!Number.isFinite(rarity)||rarity<0||rarity>100)return 'common';
 return rarity<1?'ultra':rarity<10?'rare':'common';
}

export type RareAchievementFilter='all'|'base'|'dlc';

export function rareAchievementTop(games:Game[],limit=100,filter:RareAchievementFilter='all'):RareAchievement[]{
 const ranked:RareAchievement[]=[];
 for(const game of games){
  // Do not infer base/DLC from overall completion or missing group metadata.
  const eligibleIds=filter==='all'?null:new Set(game.groupStatus==='verified'?
   (game.groups||[]).filter(g=>filter==='base'?g.kind==='base':g.kind==='dlc'||g.kind==='update').flatMap(g=>g.achievementIds):[]);
  for(const achievement of game.achievements||[]){
   if(eligibleIds&&!eligibleIds.has(achievement.id))continue;
   if(!achievement.unlocked||achievement.rarity===null||!Number.isFinite(achievement.rarity)||
      achievement.rarity<0||achievement.rarity>100)continue;
   const parsed=achievement.unlockedAt?Date.parse(achievement.unlockedAt):NaN;
   ranked.push({key:game.id+':'+achievement.id,game,achievement,time:Number.isFinite(parsed)?parsed:null});
  }
 }
 return ranked.sort((a,b)=>a.achievement.rarity!-b.achievement.rarity!||
  (b.time??-Infinity)-(a.time??-Infinity)||
  a.game.name.localeCompare(b.game.name)||
  a.game.id.localeCompare(b.game.id)||
  a.achievement.id.localeCompare(b.achievement.id)).slice(0,Math.max(0,limit));
}

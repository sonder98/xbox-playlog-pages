import {uniqueScoreMatch} from './score-title.ts';
type Review={title:string;score:number;platform:'PC';source:string;checkedAt:string};
const checkedAt='2026-12-20';
const reviews:readonly Review[]=[
 {title:'Alan Wake II',score:89,platform:'PC',source:'https://gg.deals/game/alan-wake-2',checkedAt},
 {title:'Call of Duty: Modern Warfare',score:81,platform:'PC',source:'https://gamefaqs.gamespot.com/pc/265241-call-of-duty-modern-warfare/reviews',checkedAt},
 {title:"Senua's Saga: Hellblade II",score:81,platform:'PC',source:'https://en.wikipedia.org/wiki/Senua%27s_Saga%3A_Hellblade_II',checkedAt},
 {title:'Resident Evil 3',score:77,platform:'PC',source:'https://steamdb.info/app/952060/info/',checkedAt},
 {title:'Sekiro: Shadows Die Twice',score:88,platform:'PC',source:'https://store.steampowered.com/app/814380/',checkedAt},
 {title:'Yakuza 0',score:86,platform:'PC',source:'https://steamdb.info/app/638970/info/',checkedAt},
 {title:'Metro Exodus Enhanced Edition',score:85,platform:'PC',source:'https://www.pcgamingwiki.com/wiki/Metro_Exodus_Enhanced_Edition',checkedAt},
 {title:'Call of Duty: Black Ops 6',score:83,platform:'PC',source:'https://gamefaqs.gamespot.com/pc/466498-call-of-duty-black-ops-6/reviews',checkedAt}
];
export function publicReviewForTitle(title:string):Review|null{
 return uniqueScoreMatch(title,reviews,item=>item.title);
}
export function addMissingPublicReviews(scores:ReadonlyMap<string,number>,games:readonly {id:string;name:string}[]):Map<string,number>{
 const merged=new Map(scores);
 for(const game of games){
  if(merged.has(game.id))continue;
  const review=publicReviewForTitle(game.name);
  if(review)merged.set(game.id,review.score);
 }
 return merged;
}

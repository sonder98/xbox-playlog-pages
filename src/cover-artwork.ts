import type {Game} from './data.ts';
import {isNintendoGame} from './nintendo.ts';
import {detailArtworkOverride} from './detail-artwork-override.ts';
// The same candidate order drives the actual cover and speculative fetch.
export function coverArtwork(game:Game,wide:boolean,base:string){
 if(game.id.startsWith('steam:')){const candidates=(wide?[game.imageWide]:[game.image]).filter((url):url is string=>!!url);return {landscapes:wide?candidates:[],candidates};}
 const nintendo=isNintendoGame(game),selected=nintendo?game.selectedArtwork:undefined;
 const override=wide&&!nintendo?detailArtworkOverride(game):null;
 const landscapes=wide&&!nintendo?(override?[base+override]:[game.cachedDetailImage,game.detailImage,game.imageWide]).filter((url):url is string=>!!url):[];
 const squares=[wide?selected?.large:selected?.square,wide?selected?.square:selected?.large,wide?game.cachedImageLarge:game.cachedImage,wide?game.cachedImage:game.cachedImageLarge,game.image3x,game.image2x,game.image].filter((url):url is string=>!!url);
 return {landscapes,candidates:[...new Set([...landscapes,...squares])]};
}
const warmed=new Set<string>(),pending=new Set<string>();
export function preloadDetailArtwork(game:Game,base:string){
 const url=coverArtwork(game,true,base).candidates[0];
 if(!url||document.hidden||(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData||warmed.has(url)||pending.has(url)||pending.size>=3)return;
 const image=new Image();pending.add(url);image.decoding='async';image.fetchPriority='low';
 let timer:number;
 const finish=(ok:boolean)=>{window.clearTimeout(timer);image.onload=image.onerror=null;pending.delete(url);if(ok){warmed.add(url);if(warmed.size>64)warmed.delete(warmed.values().next().value!);}};
 image.onload=()=>finish(true);image.onerror=()=>finish(false);
 timer=window.setTimeout(()=>{finish(false);image.removeAttribute('src');},10000);
 image.src=url;
}

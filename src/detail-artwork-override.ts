import type {Game} from './data.ts';

// AU Microsoft Store product 9NBLGGH52PH9 (Windows PC).
// The console product BTCHP5NTZ053 has XboxTitleId 796798669 and its own art.
// Source: public/artwork-audit/infinite-warfare-pc/manifest.json (2026-11-06).
const PC_BOX='https://store-images.s-microsoft.com/image/apps.27131.13510798887670808.1152921504711551348.18914d77-5da2-4f44-ba13-7f876ae74bde';
const PC_HERO='https://store-images.s-microsoft.com/image/apps.6565.13510798887670808.1152921504712054391.0654d62a-00ec-4088-b503-f1a9bfbe9776';
export const INFINITE_WARFARE_PC_DETAIL='artwork-audit/infinite-warfare-pc/images/001-Screenshot-9NBLGGH52PH9.webp';
function sameAsset(value:string|undefined,expected:string){
 if(!value)return false;
 try{const a=new URL(value,'https://store-images.s-microsoft.com'),b=new URL(expected);return a.origin===b.origin&&a.pathname===b.pathname;}catch{return false;}
}
export function detailArtworkOverride(game:Pick<Game,'id'|'name'|'image'|'image2x'|'image3x'|'detailImage'|'imageWide'>):string|null{
 if(game.id==='796798669')return null;
 const title=game.name.normalize('NFC').replace(/[®™]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
 if(title==='call of duty: infinite warfare (pc)')return INFINITE_WARFARE_PC_DETAIL;
 // Catalog refresh can remove the PC suffix. Require the exact generic title
 // AND an image URL from the audited PC product, never a fuzzy name match.
 if(title==='call of duty: infinite warfare'&&(
 [game.image,game.image2x,game.image3x].some(url=>sameAsset(url,PC_BOX))||
 [game.detailImage,game.imageWide].some(url=>sameAsset(url,PC_HERO))
 ))return INFINITE_WARFARE_PC_DETAIL;
 return null;
}

import sharp from 'sharp';
import {assetUrl,storeAssets} from './steam-native-artwork.mjs';

async function firstImage(urls,logo){
 for(const url of new Set(urls.filter(Boolean))){
  try{
   const r=await fetch(url,{signal:AbortSignal.timeout(6500)});
   if(!r.ok||!r.headers.get('content-type')?.startsWith('image/'))continue;
   const bytes=Buffer.from(await r.arrayBuffer());
   const m=await sharp(bytes).metadata();
   if(logo?m.hasAlpha&&m.width>60:m.width>=640&&m.width>m.height)return bytes;
  }catch{}
 }
}

export async function composeCenter(hero,logo){
 const mark=await sharp(logo).trim().resize(500,208,{fit:'inside'}).png().toBuffer({resolveWithObject:true});
 const top=Math.round(448-mark.info.height/2);
 const shade=Buffer.from('<svg width="640" height="640"><radialGradient id="s"><stop stop-opacity=".44"/><stop offset="1" stop-opacity="0"/></radialGradient><ellipse cx="320" cy="448" rx="380" ry="190" fill="url(#s)"/></svg>');
 return sharp(hero).resize(640,640,{fit:'cover',position:'centre'}).composite([{input:shade},{input:mark.data,top,left:Math.round((640-mark.info.width)/2)}]).webp({quality:90}).toBuffer();
}

export async function generateCenters(games){
 const assets=await storeAssets(games.map(g=>g.appid));
 let index=0;
 async function worker(){
  while(index<games.length){
   const g=games[index++],art=g.nativeArtwork??={},a=assets.get(g.appid);
   art.centerAttempt=Date.now();
   const base='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/'+g.appid+'/';
   try{
    const [hero,logo]=await Promise.all([
     firstImage([assetUrl(a,'library_hero_2x'),assetUrl(a,'library_hero'),base+'library_hero.jpg',base+'library_hero_2x.jpg'],false),
     firstImage([assetUrl(a,'library_logo'),assetUrl(a,'logo'),base+'logo_schinese.png',base+'logo.png',base+'logo_2x.png'],true)
    ]);
    if(!hero||!logo)continue;
    const data=await composeCenter(hero,logo);
    if(data.length<=1048576)art.center={type:'image/webp',width:640,height:640,data:data.toString('base64')};
   }catch{}
  }
 }
 await Promise.all(Array.from({length:5},worker));
 console.log('Center covers generated: '+games.filter(g=>g.nativeArtwork?.center).length+'/'+games.length);
}

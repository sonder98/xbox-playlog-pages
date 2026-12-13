export const REGIONAL_CATALOGS={JPN:'JP.ja',CHT:'HK.zh',USA:'US.en',EUR:'GB.en',KOR:'KR.ko',AUS:'AU.en'};
export function safeNintendoImage(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&/(^|\.)nintendo\.(com|net|co\.jp|co\.uk|com\.au)$/.test(u.hostname)?u.href:null;}catch{return null;}}
export function indexRegionalIcons(data,ids){
 const matches=new Map();
 for(const v of Object.values(data)){
  const id=String(v?.id||'').toLowerCase(),url=safeNintendoImage(v?.iconUrl);
  if(!ids.has(id)||!url)continue;
  if(!matches.has(id))matches.set(id,new Set());
  matches.get(id).add(url);
 }
 return matches;
}
export function exactRegionalIcon(map,titleIds){
 const urls=new Set((titleIds||[]).flatMap(id=>[...(map.get(id.toLowerCase())||[])]));
 return urls.size===1?[...urls][0]:null;
}
export async function loadRegionalIcons(region,ids,{fetcher=fetch,deadline=Date.now()+60000}={}){
 const url='https://raw.githubusercontent.com/blawar/titledb/master/'+REGIONAL_CATALOGS[region]+'.json';
 const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(60000,deadline-Date.now())))});
 if(!r.ok)throw Error('Regional index unavailable');
 return indexRegionalIcons(await r.json(),ids);
}

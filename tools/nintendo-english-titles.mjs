// Exact-ID English metadata only. Keep the original title when no verified translation exists.
export const hasEastAsianScript=value=>/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(String(value||''));
const english=value=>typeof value==='string'&&value.trim()&& !hasEastAsianScript(value)&&/\p{Script=Latin}/u.test(value)?value.trim().slice(0,300):null;
const ids=g=>(g.titleIds||[]).filter(id=>/^[0-9a-f]{16}$/i.test(id)).map(id=>id.toLowerCase());
// Public regional release metadata; match both application ID and original title.
const regionalTitles=Object.freeze({
 '0400106022ca4000':['勇者斗恶龙 VII Reimagined 率先启程体验版','DRAGON QUEST VII Reimagined Demo'],
 '010054b01ad92000':['圣兽之王','Unicorn Overlord'],
 '01008d7016438000':['十三机兵防卫圈','13 Sentinels: Aegis Rim'],
 '01005bd010872000':['女神異聞錄５ 亂戰：魅影攻手','Persona 5 Strikers'],
 '01004b10157f2000':['女神异闻录5皇家版','Persona 5 Royal'],
 '0100f3400332c000':['ゼノブレイド２','Xenoblade Chronicles 2'],
});
export function regionalEnglishTitle(game){
 const source=String(game.titleName||'').normalize('NFKC').trim();
 const matches=new Set(ids(game).map(id=>regionalTitles[id]).filter(pair=>pair&&pair[0].normalize('NFKC').trim()===source).map(pair=>pair[1]));
 return matches.size===1?[...matches][0]:null;
}
export function parseEnglishStoreTitle(html,id){
 try{
  const m=html.match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  const data=JSON.parse(m?.[1]||'{}')?.props?.pageProps?.initialApolloState;
  if(!data)return null;
  const titles=new Set(Object.values(data).filter(p=>p?.__typename==='Product'&&String(p.applicationId).toLowerCase()===id.toLowerCase()).map(p=>english(p.title)||english(p.name)||english(p.productTitle)).filter(Boolean));
  return titles.size===1?[...titles][0]:null;
 }catch{return null;}
}
export async function enrichNintendoEnglishTitles(state,previous,{fetcher=fetch,now=Date.now()}={}){
 const old=new Map((previous?.games||[]).map(g=>[g.gameId,g]));
 const pending=[];let mapped=0;
 for(const g of state.games){
  const prior=old.get(g.gameId);
  const regional=regionalEnglishTitle(g);
  if(regional){g.originalTitleName=g.titleName;g.englishTitle=regional;g.titleName=regional;mapped++;}
  else if(prior?.englishTitle&&english(prior.englishTitle)){
   g.originalTitleName=g.titleName;g.englishTitle=prior.englishTitle;g.titleName=prior.englishTitle;
  }else if(hasEastAsianScript(g.titleName)&&(!prior?.englishCheckedAt||now-Date.parse(prior.englishCheckedAt)>=86400000)){
   pending.push(g);
  }else if(prior?.englishCheckedAt)g.englishCheckedAt=prior.englishCheckedAt;
 }
 if(!pending.length)return {attempted:mapped,resolved:mapped,remaining:state.games.filter(g=>hasEastAsianScript(g.titleName)).length};
 const headers={'User-Agent':'Mozilla/5.0','Accept-Language':'en-US,en;q=0.9'};
 const get=async(url,timeout=12000)=>{
  const r=await fetcher(url,{headers,signal:AbortSignal.timeout(timeout)});
  if(!r.ok)throw Error('metadata unavailable');return r;
 };
 const catalogs=await Promise.all(['US.en','AU.en'].map(async region=>{
  try{
   const data=await (await get('https://raw.githubusercontent.com/blawar/titledb/master/'+region+'.json',20000)).json();
   const map=new Map();
   for(const v of Object.values(data)){
    const name=english(v?.name);if(!name||!/^[a-f0-9]{16}$/i.test(v?.id||''))continue;
    const id=v.id.toLowerCase();
    if(map.has(id)&&map.get(id)!==name)map.set(id,null);else map.set(id,name);
   }
   return map;
  }catch{return new Map();}
 }));
 let resolved=0;
 async function one(g){
  const prior=old.get(g.gameId);let title=null;
  g.englishCheckedAt=new Date(now).toISOString();
  for(const id of ids(g)){
   for(const map of catalogs){title=map.get(id);if(title)break;}
   if(title)break;
  }
  if(!title)for(const id of ids(g)){
   try{
    const r=await get('https://ec.nintendo.com/apps/'+id.toUpperCase()+'/US');
    if(new URL(r.url).hostname!=='www.nintendo.com')continue;
    title=parseEnglishStoreTitle(await r.text(),id);
    if(title)break;
   }catch{}
  }
  if(!title&&prior&&english(prior.titleName))title=english(prior.titleName);
  if(title){g.originalTitleName=g.titleName;g.englishTitle=title;g.titleName=title;resolved++;}
 }
 for(let i=0;i<pending.length;i+=5)await Promise.all(pending.slice(i,i+5).map(one));
 return {attempted:pending.length+mapped,resolved:resolved+mapped,remaining:state.games.filter(g=>hasEastAsianScript(g.titleName)).length};
}

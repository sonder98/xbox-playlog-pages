import {readVault,getPasswords} from './password.ts';
import {chooseSteam,pcScore} from './steam-metacritic-matcher.ts';
const {old,target}=getPasswords(process.env);
const clean=t=>t.replace(/[®™©]/g,'').trim();
const key=t=>clean(t).normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const last={};
async function get(url,a,src){
 const host=new URL(url).host;
 await delay(Math.max(0,(last[host]||0)+1050-Date.now()));last[host]=Date.now();
 try{
 const r=await fetch(url,{headers:{'User-Agent':'GameTimeCoverage/1.0 (https://github.com/sonder98/xbox-playlog-pages)'},signal:AbortSignal.timeout(src==="deku"?15000:8000)});
 if(!r.ok){const k=src+r.status;a[k]=(a[k]||0)+1;if(r.status===429)await delay(15000);return ''}
 return await r.text()
 }catch(e){a[src+"Net"]=(a[src+"Net"]||0)+1;a[e.name==="TimeoutError"?"timeout":"other"]=(a[e.name==="TimeoutError"?"timeout":"other"]||0)+1;return ''}
}
const groups=[];
for(const p of ['nintendo','playstation','xbox']){
 const v=await readVault(JSON.parse(await get('https://sonder98.github.io/xbox-playlog-pages/'+(p==='xbox'?'':p+'-')+'vault.json',{},'vault')),old,target);
 const games=p==='xbox'?v.records[0].games.filter(g=>g.officialHidden===undefined):v.games;
 const a={platform:p,total:games.length};
 for(const g of games){
 const name=clean(g.name||g.titleName||g.title);
 const code=p==='xbox'?'PC':p==='playstation'?g.platforms?.[0]:g.sourceSystemCodes?.includes('BEE')?'NS2':'NS';
 groups.push({id:g.gameId||g.id,name,code,a,manual:v.metacriticScores?.[g.id]?.score})
 }
 console.log('INPUT',JSON.stringify(a))
}


for(const g of groups){
 const {a,code}=g;
 if(/\b(demo|trial)$/i.test(g.name)){g.demo=true;continue}
 const name=g.name.replace(/\s*(?:[-–—]\s*)?(?:Nintendo Switch 2 Edition|Xbox Series X\|S|\(PC\)|Standard Edition)$/i,'').trim().replace(/^PUBG:\s*BATTLEGROUNDS$/i,"PlayerUnknown's Battlegrounds");
 try{
 const data=JSON.parse(await get('https://backend.metacritic.com/finder/metacritic/search/'+encodeURIComponent(name)+'/web?offset=0&limit=10&mcoTypeId=13&sortBy=&sortDirection=DESC&componentName=search&componentDisplayName=Search&componentType=SearchResults',a,'search')||'{}');
 let opts=(data.data?.items||[]).filter(x=>x.title&&key(x.title)===key(name)&&x.slug);
 if(opts.length>1)opts=opts.filter(x=>key(x.slug)===key(name));
 if(opts.length!==1)continue;
 const detail=JSON.parse(await get('https://backend.metacritic.com/games/metacritic/'+encodeURIComponent(opts[0].slug)+'/web',a,'detail')||'{}').data?.item;
 if(!detail||key(detail.title)!==key(name))continue;
 g.match=true;
 const order={PC:['PC','Xbox Series X','Xbox One','Xbox 360'],PS4:['PlayStation 4'],PS5:['PlayStation 5'],NS:['Nintendo Switch'],NS2:['Nintendo Switch 2','Nintendo Switch']}[code]||[];
 for(const [i,p] of order.entries()){
 const value=detail.platforms?.find(x=>x.name===p)?.criticScoreSummary?.score;
 if(Number.isInteger(value)&&value>0&&value<=100){g.score=value;g.source=p;g.fallback=i>0;break}
 }
 }catch{a.errors=(a.errors||0)+1}
}
for(const a of new Set(groups.map(g=>g.a))){
 const n=f=>groups.filter(g=>g.a===a&&f(g)).length;
 console.log('RESULT',JSON.stringify({...a,demo:n(g=>g.demo),matched:n(g=>g.match),primary:n(g=>!g.fallback&&g.score),fallbackAdded:n(g=>g.fallback&&!g.manual),manualOnly:n(g=>g.manual&&!g.score),totalScored:n(g=>!g.demo&&(g.manual||g.score)),compared:n(g=>g.manual&&g.score&&!g.fallback),diff:n(g=>g.manual&&g.score&&!g.fallback&&g.score!==g.manual),noScore:n(g=>g.match&&!g.score&&!g.manual),unmatched:n(g=>!g.demo&&!g.match&&!g.manual)}))
}
import {encryptVault} from '../src/crypto.ts';
const scores=groups.filter(g=>!g.demo&&(g.manual||g.score)).map(g=>[g.id,g.manual||g.score]);
console.log('PREVIEW '+JSON.stringify(await encryptVault({scores},target)));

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
 const r=await fetch(url,{headers:{'User-Agent':'GameTimeCoverage/1.0 (https://github.com/sonder98/xbox-playlog-pages)'},signal:AbortSignal.timeout(9000)});
 if(!r.ok){const k=src+r.status;a[k]=(a[k]||0)+1;if(r.status===429)await delay(15000);return ''}
 return await r.text()
 }catch{a.network=(a.network||0)+1;return ''}
}
const groups=[];
for(const p of ['nintendo','playstation','xbox']){
 const v=await readVault(JSON.parse(await get('https://sonder98.github.io/xbox-playlog-pages/'+(p==='xbox'?'':p+'-')+'vault.json',{},'vault')),old,target);
 const games=p==='xbox'?v.records[0].games.filter(g=>g.officialHidden===undefined):v.games;
 const a={platform:p,total:games.length};
 for(const g of games){
 const name=clean(g.name||g.titleName||g.title);
 const code=p==='xbox'?'PC':p==='playstation'?g.platforms?.[0]:g.sourceSystemCodes?.includes('BEE')?'NS2':'NS';
 groups.push({name,code,a,manual:v.metacriticScores?.[g.id]?.score})
 }
 console.log('INPUT',JSON.stringify(a))
}
async function steam(g){
 const {name,a}=g;
 const j=async url=>JSON.parse(await get('https://store.steampowered.com/api/'+url+'&l=english&cc=US',a,'steam')||'{}');
 const id=chooseSteam(name,(await j('storesearch/?term='+encodeURIComponent(name))).items||[]);
 if(!id)return;
 g.sm=true;g.s=pcScore((await j('appdetails?appids='+id))[id]?.data,name)
}
async function wiki(g){
 const {name,code,a}=g;
 const html=await get('https://en.wikipedia.org/wiki/'+encodeURIComponent(name.replaceAll(' ','_')),a,'wiki');
 const title=html.match(/<title[^>]*>(.*?)<\/title>/i)?.[1]?.replace(/ - Wikipedia$/,'').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
 if(!title||key(name)!==key(title))return;
 const rows=[...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].filter(x=>/>Metacritic</i.test(x[1]));
 if(rows.length!==1)return;
 g.wm=true;
 const row=rows[0][1].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
 if(!['PC','NS','NS2','PS4','PS5'].includes(code))return;
 const re=new RegExp('(?:\\('+code+'\\)|\\b'+code+':) (\\d+)/100|(\\d+)/100 \\('+code+'\\)','g');
 const scores=[...row.matchAll(re)];
 if(scores.length===1&&!/redux|remaster|director.s cut/i.test(row))g.w=Number(scores[0][1]||scores[0][2])
}
async function deku(g){
 const slug=g.name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 const s=await get('https://www.dekudeals.com/items/'+slug,g.a,'deku');
 if(key(s.match(/<title>(.*?) \| Deku Deals/)?.[1]||'')!==key(g.name))return;
 g.d=Number(s.match(/class=['"]metacritic['"][^>]*><span[^>]*>(\d+)</)?.[1])
}
await Promise.all([wiki,steam,deku].map(async f=>{
 for(const g of groups)if(f===wiki||g.a.platform===(f===steam?'xbox':'nintendo'))try{await f(g)}catch{g.a.errors=(g.a.errors||0)+1}
}));
for(const a of new Set(groups.map(g=>g.a))){
 const list=groups.filter(g=>g.a===a),n=f=>list.filter(f).length;
 console.log('RESULT',JSON.stringify({...a,steamMatch:n(g=>g.sm),steam:n(g=>g.s),wikiTable:n(g=>g.wm),wiki:n(g=>g.w),dekuCandidate:n(g=>g.d),union:n(g=>g.s||g.w),conflict:n(g=>g.s&&g.w&&g.s!==g.w),manual:n(g=>g.manual),compared:n(g=>g.manual&&(g.s||g.w)),same:n(g=>g.manual&&g.manual===(g.s||g.w))}))
}
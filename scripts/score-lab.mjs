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
 let html=await get('https://en.wikipedia.org/wiki/'+encodeURIComponent(name.replaceAll(' ','_')),a,'wiki');
 const titleOf=html=>html.match(/<title[^>]*>(.*?)<\/title>/i)?.[1]?.replace(/ - Wikipedia$/,'').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
 const valid=t=>t&&key(t.replace(/ \((?:\d{4} )?video game\)$/i,''))===key(name);
 if(!valid(titleOf(html))||!html.includes('>Metacritic<')){
 const url='https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=6&srsearch='+encodeURIComponent(name+' video game');
 const hits=JSON.parse(await get(url,a,'search')||'{}').query?.search?.filter(x=>valid(x.title))||[];
 if(hits.length===1&&hits[0].title!==titleOf(html)){
 html=await get('https://en.wikipedia.org/wiki/'+encodeURIComponent(hits[0].title.replaceAll(' ','_')),a,'wiki');g.search=true;
 }}
 if(!valid(titleOf(html)))return;
 g.q=html.match(/wgWikibaseItemId":"(Q\d+)"/)?.[1]||html.match(/Special:EntityPage\/(Q\d+)/)?.[1];
 const links=[...new Set([...html.matchAll(/href="https?:\/\/(?:www\.)?metacritic\.com\/game\/([^"/?#]+)\/critic-reviews\/\?platform=pc/g)].map(x=>x[1]))];
 if(links.length===1)g.link=true;
 const rows=[...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].filter(x=>/>Metacritic</i.test(x[1]));
 if(rows.length!==1)return;
 g.wm=true;
 const row=rows[0][1].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
 if(!['PC','NS','NS2','PS4','PS5'].includes(code))return;
 const re=new RegExp('(?:\\('+code+'\\)|\\b'+code+':) (\\d+)/100|(\\d+)/100 \\('+code+'\\)','g');
 const scores=[...row.matchAll(re)];
 if(scores.length===1&&!/redux|remaster|director.s cut/i.test(row))g.w=Number(scores[0][1]||scores[0][2]);
 const bare=row.match(/^\s*Metacritic\s+(\d+)\/100\s*(?:\[[^\]]+\]\s*)*$/i);
 if(bare)g.bare=+bare[1];
 if(!g.w&&!bare&&g.code==='PC'&&/redux/i.test(g.name))g.w=Number(row.match(/PC\s*\(\s*Redux\s*\):\s*(\d+)\/100/i)?.[1]);
}
async function deku(g){
 const slug=g.name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 let s=await get('https://www.dekudeals.com/items/'+slug,g.a,'deku');
 if(!s){g.retry=true;s=await get('https://www.dekudeals.com/items/'+slug,g.a,'retry');if(s)g.recovered=true}
 if(key(s.match(/<title>(.*?) \| Deku Deals/)?.[1]||'')!==key(g.name))return;
 g.dm=true;g.d=Number(s.match(/class=['"]metacritic['"][^>]*><span[^>]*>(\d+)</)?.[1])
}
await Promise.all([wiki,steam,deku].map(async f=>{
 for(const g of groups)if(f===wiki||g.a.platform===(f===steam?'xbox':'nintendo'))try{await f(g)}catch{g.a.errors=(g.a.errors||0)+1}
}));
const candidates=groups.filter(g=>g.q);
for(let i=0;i<candidates.length;i+=10){
 const chunk=candidates.slice(i,i+10);
 const data=JSON.parse(await get('https://www.wikidata.org/w/api.php?action=wbgetentities&props=claims&format=json&ids='+chunk.map(g=>g.q).join('|'),chunk[0].a,'wd')||'{}');
 for(const g of chunk){
 const c=data.entities?.[g.q]?.claims;if(!c)continue;
 g.wd=true;g.mc=c.P12054?.length||c.P1712?.some(x=>x.mainsnak.datavalue?.value?.startsWith('game/'));g.app=c.P1733?.length;g.store=c.P5885?.length||c.P8084?.length;
 }
}
for(const a of new Set(groups.map(g=>g.a))){
 const list=groups.filter(g=>g.a===a),n=f=>list.filter(f).length;
 console.log('DETAIL',JSON.stringify({p:a.platform,q:n(g=>g.q),wd:n(g=>g.wd),mc:n(g=>g.mc),app:n(g=>g.app),store:n(g=>g.store),link:n(g=>g.link),search:n(g=>g.search),bare:n(g=>g.bare),dm:n(g=>g.dm),retry:n(g=>g.retry),recovered:n(g=>g.recovered),extra:n(g=>!g.w&&g.d),agree:n(g=>g.d&&g.d===g.w),different:n(g=>g.d&&g.w&&g.d!==g.w)}));
 console.log('RESULT',JSON.stringify({...a,steamMatch:n(g=>g.sm),steam:n(g=>g.s),wikiTable:n(g=>g.wm),wiki:n(g=>g.w),dekuCandidate:n(g=>g.d),union:n(g=>g.s||g.w),conflict:n(g=>g.s&&g.w&&g.s!==g.w),manual:n(g=>g.manual),compared:n(g=>g.manual&&(g.s||g.w)),same:n(g=>g.manual&&g.manual===(g.s||g.w))}))
}
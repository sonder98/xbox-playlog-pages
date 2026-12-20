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

for(const g of groups){
 const {a,name,code}=g;
 try{
 const data=JSON.parse(await get('https://backend.metacritic.com/finder/metacritic/search/'+encodeURIComponent(name)+'/web?offset=0&limit=10&mcoTypeId=13&sortBy=&sortDirection=DESC&componentName=search&componentDisplayName=Search&componentType=SearchResults',a,'search')||'{}');
 const items=data.data?.items||[];
 if(items.length)g.hit=true;
 const opts=items.map(x=>x.item||x).filter(x=>x.title&&key(x.title)===key(name)&&x.slug);
 if(opts.length!==1){g.miss=[opts.length,items.slice(0,4).map(x=>[x.title,x.slug])];continue;}
 g.m=true;
 const detail=JSON.parse(await get('https://backend.metacritic.com/games/metacritic/'+encodeURIComponent(opts[0].slug)+'/web',a,'detail')||'{}').data?.item;
 if(!detail||key(detail.title)!==key(name))continue;
 g.d=true;
 const ps=detail.platforms||[];
 const score=p=>ps.find(x=>x.name===p)?.criticScoreSummary?.score;
 g.s=score(({PC:'PC',PS4:'PlayStation 4',PS5:'PlayStation 5',NS:'Nintendo Switch',NS2:'Nintendo Switch 2'})[code]);
 if(!g.s)g.miss=ps.map(x=>[x.name,x.criticScoreSummary?.score,x.criticScoreSummary?.reviewCount]);
 g.any=ps.some(x=>x.criticScoreSummary?.score);
 if(code==='PC')g.alt=score('Xbox Series X')||score('Xbox One')||score('Xbox 360');
 }catch{a.error=(a.error||0)+1}
}
for(const a of new Set(groups.map(g=>g.a))){
 const n=f=>groups.filter(g=>g.a===a&&f(g)).length;
 console.log('RESULT',JSON.stringify({...a,hit:n(g=>g.hit),match:n(g=>g.m),detail:n(g=>g.d),any:n(g=>g.any),score:n(g=>g.s),altOnly:n(g=>!g.s&&g.alt),manual:n(g=>g.manual),compared:n(g=>g.manual&&g.s),same:n(g=>g.manual&&g.manual===g.s)}))
}
import {randomBytes,publicEncrypt,createCipheriv} from 'node:crypto';
import {gzipSync} from 'node:zlib';
const secret=randomBytes(32),iv=randomBytes(12),c=createCipheriv('aes-256-gcm',secret,iv);
const result=groups.filter(g=>!g.s).map(g=>[g.code,g.name,g.manual,g.miss]);
const data=Buffer.concat([publicEncrypt(`-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA0z8EC4noZ+BnetKGP8qm
Tcu7r75mDkT5phENrvZl38j4J9WTPBKP4Yke5hr0BAAcFz95yqF44k5P3jsEwpng
GKFbZoTzESA/e41nHiUax/tk92/lZF0PdkwGJozqxiOceCM6fXvi/TapfGrnGZio
zdNSCQTZTwEZYmPwe9aDmjG2PR9BDMjKHdF2KY9qWfogw/Ml+2NLW0T50cBNvj8n
1IUwdmMF9rY1A7HwmTSewj/uF3G0DtoTEMbwhrRR02i6eurYfVWMCOqgW8mv1FGl
xLDwj89ig5mtAqJras0l1bh2zKDrFFKc+Wnkf+3CIDQJ5utDRkzQLuDo9RSUDMct
WwIDAQAB
-----END PUBLIC KEY-----
`,secret),iv,c.update(gzipSync(JSON.stringify(result))),c.final(),c.getAuthTag()]);
for(const part of data.toString('base64').match(/.{1,500}/g))console.log('SEALED '+part);

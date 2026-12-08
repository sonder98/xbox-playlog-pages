import {readFile} from 'node:fs/promises';
import {decryptVault} from '../src/crypto.ts';
import sharp from 'sharp';
const envelope=JSON.parse(await readFile(process.argv[2],'utf8'));
let state;
for(const p of [process.env.APP_PASSWORD,process.env.NEW_APP_PASSWORD].filter(Boolean)){try{state=await decryptVault(envelope,p);break}catch{}}
if(!state||!Array.isArray(state.games))throw Error('Read-only checkpoint unavailable');
const games=state.games.map(g=>({ids:g.titleIds||[],original:g.imageUrl}));
const samples=new Set(['0100e65002bb8000','01007ef00011e000','0400a3a01ee4c000','0100755017ee0000']);
const headers={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36','Accept-Language':'en-US,en;q=0.9'};
const get=async(url,ms=12000)=>{const r=await fetch(url,{headers,signal:AbortSignal.timeout(ms)});if(!r.ok)throw Error('HTTP_'+r.status);return r};
const safe=url=>{try{const u=new URL(url);return u.protocol==='https:'&&/(^|\.)nintendo\.(com|net|co\.jp|co\.uk|com\.au)$/.test(u.hostname)?u.href:null}catch{return null}};
function imageUrl(v){
 if(typeof v!=='string'||!v)return null;
 if(!v.startsWith('https://'))return v.startsWith('store/')?'https://assets.nintendo.com/image/upload/f_jpg/q_auto/'+v:null;
 if(!safe(v))return null;
 if(v.includes('/image/upload/')){
  const parts=new URL(v).pathname.split('/image/upload/')[1].split('/');
  while(parts.length&&parts[0].includes('_'))parts.shift();
  if(parts[0]==='store')return 'https://assets.nintendo.com/image/upload/f_jpg/q_auto/'+parts.join('/');
 }
 if(v.includes('/image/fetch/')){const i=v.indexOf('https://',8);if(i>=0&&safe(v.slice(i)))return v.slice(i);}
 return v;
}
async function dimensions(url){if(!safe(url))throw Error('unsafe_url');const r=await get(url);if(!safe(r.url))throw Error('unsafe_redirect');const raw=Buffer.from(await r.arrayBuffer());if(raw.length>20e6)throw Error('large_image');const m=await sharp(raw,{limitInputPixels:30e6}).metadata();return {url,width:m.width,height:m.height,bytes:raw.length,wide:m.width>=m.height*1.45&&m.width>=800};}
async function store(id){
 const r=await get('https://ec.nintendo.com/apps/'+id.toUpperCase()+'/US');
 if(new URL(r.url).hostname!=='www.nintendo.com')throw Error('unexpected_redirect');
 const html=await r.text();
 const match=html.match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
 if(!match)throw Error('no_next_data');
 const apollo=JSON.parse(match[1])?.props?.pageProps?.initialApolloState;
 if(!apollo)throw Error('no_apollo');
 const resolve=v=>v?.__ref?apollo[v.__ref]:v;
 const products=Object.values(apollo).filter(p=>p?.__typename==='Product'&&String(p.applicationId).toLowerCase()===id.toLowerCase()).sort((a,b)=>Number(!a.productImage)-Number(!b.productImage)||String(a.sku||'').localeCompare(String(b.sku||'')));
 if(!products.length)throw Error('no_exact_id');
 const p=products[0], img=resolve(p.productImage);
 const banner=imageUrl(img?.url||img?.publicId);
 const gallery=(p.productGallery||[]).map(resolve).filter(x=>x?.resourceType==='image').map(x=>imageUrl(x.publicId||x.url)).filter(Boolean);
 return {banner,gallery};
}
const catalogs=new Map();
async function catalog(region){
 if(!catalogs.has(region))catalogs.set(region,(async()=>{try{const data=await (await get('https://raw.githubusercontent.com/blawar/titledb/master/'+region+'.json',25000)).json();const map=new Map();for(const v of Object.values(data)){if(v?.id&&v.bannerUrl)map.set(String(v.id).toLowerCase(),v.bannerUrl);}return map}catch{return new Map()}})());
 return catalogs.get(region);
}
const dbs=await Promise.all(['US.en','AU.en','JP.ja','HK.zh'].map(catalog));
console.log('Catalog indexed entries: '+JSON.stringify(dbs.map(d=>d.size)));
const errors={},results=[];
const err=e=>{const k=/^HTTP_\d+$|^no_|^unexpected_|^unsafe_|^large_image$/.test(e.message)?e.message:e.name==='TimeoutError'?'timeout':'other';errors[k]=(errors[k]||0)+1;};
async function inspect(g){
 const id=g.ids[0];if(!/^[0-9a-f]{16}$/i.test(id||''))return {kind:'invalid_id'};
 let page;try{page=await store(id);}catch(e){err(e);}
 let original=null;
 if(g.original)try{original=await dimensions(g.original)}catch{}
 let official=null,db=null,shot=null;
 if(page?.banner)try{const d=await dimensions(page.banner);if(d.wide)official=d;}catch(e){err(e);}
 for(const map of dbs){const u=map.get(id.toLowerCase());if(!u)continue;try{const d=await dimensions(u);if(d.wide){db=d;break;}}catch(e){err(e);}}
 if(!official&&!db)for(const u of (page?.gallery||[]).slice(0,2)){try{const d=await dimensions(u);if(d.wide){shot=d;break}}catch(e){err(e);}}
 const chosen=official||db||shot||(original?.wide?original:null);
 const kind=official?'store_banner':db?'titledb_banner':shot?'store_screenshot':original?.wide?'original_wide':'missing';
 if(samples.has(id.toLowerCase()))console.log('PUBLIC_SAMPLE '+JSON.stringify({id,kind,chosen,storeExact:!!page}));
 return {kind,storeExact:!!page,official:!!official,db:!!db,originalWide:!!original?.wide,width:chosen?.width||0,height:chosen?.height||0};
}
for(let i=0;i<games.length;i+=5){results.push(...await Promise.all(games.slice(i,i+5).map(inspect)));console.log('Progress '+results.length+'/'+games.length);}
const counts={};for(const x of results)counts[x.kind]=(counts[x.kind]||0)+1;
console.log('ARTWORK_REPORT '+JSON.stringify({total:games.length,counts,exactStorePages:results.filter(x=>x.storeExact).length,storeBanners:results.filter(x=>x.official).length,titleDbBanners:results.filter(x=>x.db).length,originalWide:results.filter(x=>x.originalWide).length,atLeast1000:results.filter(x=>x.width>=1000).length,dimensions:results.filter(x=>x.width).reduce((a,x)=>(a[x.width+'x'+x.height]=(a[x.width+'x'+x.height]||0)+1,a),{}),errors}));

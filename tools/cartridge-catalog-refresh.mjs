import {createHash} from 'node:crypto';
import {readFile,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {isCartridgeCode,CARTRIDGE_REGIONS} from '../src/cartridge-preferences.ts';
import {normalizeCatalogName,indexCartridgeCatalog} from '../src/cartridge-catalog.ts';
const sources=[['1','1FNyvbbU64Pb9lheg28gC_5fMalIYJ0aD763T7M1QqF0','Physical Release Master',8000],['2','1LEIJUOanvkKq9kv1fSOnD40GdE1Jt5LzSYsg8yAPmb8','Switch 2 Release Details',500]];
const hash=s=>createHash('sha256').update(s).digest('hex');
const sorted=s=>[...s].sort();
const product=c=>c.split('-')[c.startsWith('LA-H-')?2:1];
const codeFor=(code,gen)=>isCartridgeCode(code)&&(gen==='1'?code.startsWith('LA-H-'):!code.startsWith('LA-H-'));
export function parseCsv(text){
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=c;}
  else if(c==='"'&&!cell)quoted=true;
  else if(c===','){row.push(cell);cell='';}
  else if(c==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}
  else cell+=c;
 }
 if(quoted)throw Error('Unterminated CSV field');
 if(row.length||cell){row.push(cell);rows.push(row);}
 return rows;
}
function releaseDay(value){
 const v=value.trim();let m=v.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/),y,mo,d;
 if(m){[,y,mo,d]=m;}else{m=v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);if(!m)return;[,mo,d,y]=m;}
 const s=y+'-'+mo.padStart(2,'0')+'-'+d.padStart(2,'0');const date=new Date(s+'T00:00:00Z');return Number.isFinite(+date)&&date.toISOString().slice(0,10)===s?s:undefined;
}
export function sheetGroups(text,gen,today,minRows=0){
 const rows=parseCsv(text.replace(/^\uFEFF/,''));
 if(!rows.slice(0,4).flat().some(s=>/Cart ID/i.test(s)))throw Error('Missing Cart ID header');
 const groups=new Map();let count=0;
 for(const r of rows){
  const [master,title,region,date,type]=r,day=releaseDay(date||'');
  if(!master||!CARTRIDGE_REGIONS.includes(region)||!day||day>today||gen==='2'&&!['Game Card','Game-Key Card'].includes(type))continue;
  count++;
  const name=normalizeCatalogName(master),key=JSON.stringify([name,gen,region]);
  const g=groups.get(key)||{name,gen,region,titles:new Set(),codes:new Set(),incomplete:false};
  if(title)g.titles.add(normalizeCatalogName(title));
  const c=(r[gen==='1'?4:5]||'').trim().toUpperCase();
  if(codeFor(c,gen))g.codes.add(c);else g.incomplete=true;
  groups.set(key,g);
 }
 if(count<minRows)throw Error('Catalogue row count below minimum');
 return {groups:[...groups.values()],count};
}
export function mergeCartridgeSources(base,groups){
 const result=structuredClone(base),index=indexCartridgeCatalog(result),stats={addedGames:0,filledRegions:0,unchanged:0,conflicts:0,ambiguous:0,incomplete:0};
 const ownership=new Map(),products=new Map();
 function register(g,gen,c){
  for(const [map,k] of [[ownership,gen+':'+c],[products,gen+':'+product(c)]]){
   const set=map.get(k)||new Set();set.add(g);map.set(k,set);
  }
 }
 for(const g of result.games)for(const [gen,e] of Object.entries(g.editions))for(const codes of Object.values(e.regions))for(const c of codes)if(codeFor(c,gen))register(g.id,gen,c);
 const grouped=new Map();
 for(const g of groups){const list=grouped.get(g.name)||[];list.push(g);grouped.set(g.name,list);}
 const upstreamProducts=new Map();
 for(const g of groups)for(const c of g.codes){const k=g.gen+':'+product(c),set=upstreamProducts.get(k)||new Set();set.add(g.name);upstreamProducts.set(k,set);}
 for(const [name,items] of grouped){
  const master=index.names.get(name)||new Set();
  const candidates=new Set(master);
  for(const g of items)for(const n of g.titles)for(const id of index.names.get(n)||[])candidates.add(id);
  if(master.size>1||candidates.size>1){stats.ambiguous++;continue;}
  const existing=master.size===1?index.games.get([...master][0]):undefined;
  // An alternate title or reused product code alone cannot establish identity.
  if(!existing&&candidates.size){stats.ambiguous++;continue;}
  const usable=items.filter(g=>!g.incomplete&&g.codes.size);
  stats.incomplete+=items.length-usable.length;
  if(!usable.length)continue;
  if(!existing&&usable.some(g=>[...g.codes].some(c=>products.has(g.gen+':'+product(c))||upstreamProducts.get(g.gen+':'+product(c))?.size>1))){stats.ambiguous++;continue;}
  const game=existing||{id:'nsc-'+hash(name).slice(0,16),names:[name],editions:{}};
  let changed=false;
  for(const g of usable){
   const codes=sorted(g.codes),edition=game.editions[g.gen],old=edition?.regions[g.region]||[],known=old.filter(c=>codeFor(c,g.gen));
   if(old.length&&old.every(c=>codeFor(c,g.gen))){
    if(known.length===codes.length&&known.every(c=>g.codes.has(c)))stats.unchanged++;else stats.conflicts++;
    continue;
   }
   if(known.some(c=>!g.codes.has(c))||codes.some(c=>[...(ownership.get(g.gen+':'+c)||[])].some(id=>id!==game.id))){stats.conflicts++;continue;}
   (game.editions[g.gen]??={regions:{}}).regions[g.region]=codes;
   for(const c of codes)register(game.id,g.gen,c);
   stats.filledRegions++;changed=true;
  }
  if(!existing&&changed){result.games.push(game);index.games.set(game.id,game);index.names.set(name,new Set([game.id]));stats.addedGames++;}
 }
 return {catalog:result,stats};
}
async function atomic(file,data){await writeFile(file+'.tmp',data);await rename(file+'.tmp',file);}
export async function refresh(root,now=new Date(),{newGames=false}={}){
 const baseBytes=await readFile('public/cartridge-catalog.json'),base=JSON.parse(baseBytes),baseHash=hash(baseBytes);
 const target=path.join(root,'cartridge-catalog.json'),marker=path.join(root,'cartridge-catalog-check.json');
 let previous=base,checked;
 try{checked=JSON.parse(await readFile(marker,'utf8'));const snapshot=JSON.parse(await readFile(target,'utf8'));if(snapshot.version===1&&snapshot.refreshBase===baseHash&&snapshot.games.length>=base.games.length)previous=snapshot;}catch{}
 if(!newGames&&previous!==base&&checked?.baseHash===baseHash&&Number.isFinite(Date.parse(checked.at))&&+now-Date.parse(checked.at)<86400000){console.log('Cartridge catalogue already checked today');return;}
 const groups=[];
 for(const [gen,id,sheet,min] of sources){
  const url=new URL('https://docs.google.com/spreadsheets/d/'+id+'/gviz/tq');url.search=new URLSearchParams({sheet,tqx:'out:csv',tq:'select *'}).toString();
  const response=await fetch(url,{signal:AbortSignal.timeout(45000)});if(!response.ok)throw Error('NSCollectors HTTP '+response.status);
  const data=await response.text();if(data.length>20_000_000)throw Error('Unexpected catalogue size');
  const parsed=sheetGroups(data,gen,now.toISOString().slice(0,10),min);
  console.log('NSCollectors '+gen+' released market rows: '+parsed.count);groups.push(...parsed.groups);
 }
 const {catalog,stats}=mergeCartridgeSources(previous,groups);catalog.refreshBase=baseHash;
 const bytes=JSON.stringify(catalog);
 let old='';try{old=await readFile(target,'utf8');}catch{}
 if(bytes!==old)await atomic(target,bytes);
 await atomic(marker,JSON.stringify({at:now.toISOString(),baseHash}));
 console.log('CARTRIDGE_CATALOG_REFRESH '+JSON.stringify({...stats,games:catalog.games.length,changed:bytes!==old}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)refresh(process.argv[2]).catch(e=>{console.error('Cartridge refresh failed: '+e.message);process.exitCode=1;});

import {readFile} from 'node:fs/promises';
import {readNintendoHistory} from './nintendo-sync-api.mjs';
import {decryptVault} from '../src/crypto.ts';
const normalize=s=>typeof s==='string'?s.normalize('NFKC').toLowerCase().replace(/[™®©]/g,'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim():'';
const id=s=>typeof s==='string'&&/^[0-9a-f]{16}$/i.test(s)?s.toLowerCase():null;
const catalogUrl='https://raw.githubusercontent.com/GuLu-Mi/NSVault/926a4619c609652d25760079ba692b606cd2dfb9/catalog/games.json';
const core=s=>String(s||'').toUpperCase().match(/^(?:LA-H-|LB-|LN-)([A-Z0-9]{5})(?:-|$)/)?.[1];
function fields(rows){
 const result={};
 for(const row of rows){if(!row||typeof row!=='object'||Array.isArray(row))continue;for(const [k,v] of Object.entries(row)){if(!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(k)||/token|password|secret|email|account|userId/i.test(k))continue;const x=result[k]??={present:0,nonNull:0,types:[]};x.present++;if(v!==null&&v!==undefined){x.nonNull++;const t=Array.isArray(v)?'array':typeof v;if(!x.types.includes(t))x.types.push(t);}}}
 return Object.fromEntries(Object.entries(result).sort(([a],[b])=>a.localeCompare(b)));
}
async function get(url,max=20_000_000){const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('public metadata unavailable');const b=await r.arrayBuffer();if(b.byteLength>max)throw Error('public metadata too large');return new TextDecoder().decode(b);}
function add(map,k,v){if(!k)return;if(!map.has(k))map.set(k,new Set());map.get(k).add(v);}
function indexCatalog(catalog){
 const names=new Map(),codes=new Map();
 for(const g of catalog){for(const n of [g.name,g.zh,...Object.values(g.titles||{}),...(Array.isArray(g.searchNames)?g.searchNames:[]),g.aliases])add(names,normalize(n),g.id);
  for(const e of Object.values(g.editions||{}))for(const r of Object.values(e.regions||{}))for(const v of r)add(codes,core(v.code),g.id);}
 return {names,codes};
}
function bridgeFromWiki(html){const map=new Map();for(const row of html.match(/<tr\b[\s\S]*?<\/tr>/gi)||[]){const clean=row.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ');const title=clean.match(/\b[0-9a-f]{16}\b/i)?.[0]?.toLowerCase();if(!title)continue;for(const m of clean.matchAll(/(?:LA-H-|LB-|LN-)([A-Z0-9]{5})-/g))add(map,title,m[1]);}return map;}
function parseWikiBackup(raw){
 const codes=new Map(),names=new Map();for(const line of raw.split('\n')){const row=line.match(/^\|\s*([0-9a-f]{16})\s*\|\|\s*(.*?)\s*\|\|/i);if(!row)continue;const title=row[1].toLowerCase();add(names,title,row[2]);for(const m of line.matchAll(/(?:LA-H-|LB-|LN-)([A-Z0-9]{5})-/g))add(codes,title,m[1]);}return {codes,names};
}
function summarize(history,catalog,checkpoint,wiki,wikiNames){
 const rows=history.playHistories,daily=history.recentPlayHistories.flatMap(x=>Array.isArray(x.dailyPlayHistories)?x.dailyPlayHistories:[]);
 const byId=new Map();for(const row of rows){const k=id(row.titleId);if(!k)continue;if(!byId.has(k))byId.set(k,[]);byId.get(k).push(row);}
 const {names,codes}=indexCatalog(catalog),catalogById=new Map(catalog.map(g=>[g.id,g])),cached=new Map();
 for(const g of checkpoint?.games||[])for(const t of g.titleIds||[])if(id(t))cached.set(id(t),g);
 const result={distinctValidTitleIds:byId.size,rawTitleRows:rows.length,invalidTitleIdRows:rows.filter(r=>!id(r.titleId)).length,dailyRows:daily.length,rootFields:fields([history]),titleFields:fields(rows),dailyGroupFields:fields(history.recentPlayHistories),dailyFields:fields(daily),catalogEntries:catalog.length,wikiTitleCodePairs:wiki.size,wikiTitleNames:wikiNames.size,checkpointAvailable:!!checkpoint,matching:{directIdCodeUnique:0,exactNameUnique:0,wikiIdNameUnique:0,ambiguous:0,unmatched:0,unmatchedDemoLike:0,conflictingEvidence:0,matchedWithNS1:0,matchedWithNS2:0,matchedWithBoth:0,matchedWithMultipleCodes:0,matchedWithSingleCode:0},sourceCodes:{HAC:0,BEE:0,both:0,unknown:0}};
 for(const [title,rs] of byId){
  const systems=new Set(rs.map(r=>String(r.platform||r.deviceType||'').toUpperCase()));
  result.sourceCodes[systems.has('HAC')&&systems.has('BEE')?'both':systems.has('HAC')?'HAC':systems.has('BEE')?'BEE':'unknown']++;
  const known=cached.get(title),nameMatches=new Set(),direct=new Set();
  for(const name of [...rs.map(r=>r.titleName),known?.titleName,known?.originalTitleName,known?.englishTitle])for(const match of names.get(normalize(name))||[])nameMatches.add(match);
  for(const code of wiki.get(title)||[])for(const match of codes.get(code)||[])direct.add(match);
  const indirect=new Set();for(const name of wikiNames.get(title)||[])for(const match of names.get(normalize(name))||[])indirect.add(match);
  let matched;
  if(direct.size===1&&(!nameMatches.size||nameMatches.has([...direct][0]))){result.matching.directIdCodeUnique++;matched=[...direct][0];}
  else if(direct.size&&nameMatches.size&&![...direct].some(v=>nameMatches.has(v))){result.matching.conflictingEvidence++;}
  else if(!direct.size&&nameMatches.size===1){result.matching.exactNameUnique++;matched=[...nameMatches][0];}
  else if(!direct.size&&!nameMatches.size&&indirect.size===1){result.matching.wikiIdNameUnique++;matched=[...indirect][0];}
  else if(direct.size||nameMatches.size||indirect.size)result.matching.ambiguous++;
  else {result.matching.unmatched++;if([...rs.map(r=>r.titleName),known?.titleName].some(n=>/demo|trial|体験版|体验版|試玩版|试试玩|试用版/i.test(n||'')))result.matching.unmatchedDemoLike++;}
  if(matched){const editions=catalogById.get(matched).editions||{},one=!!editions['1'],two=!!editions['2'];if(one)result.matching.matchedWithNS1++;if(two)result.matching.matchedWithNS2++;if(one&&two)result.matching.matchedWithBoth++;const distinct=new Set(Object.values(editions).flatMap(e=>Object.values(e.regions||{}).flatMap(v=>v.map(x=>x.code).filter(Boolean))));if(distinct.size===1)result.matching.matchedWithSingleCode++;if(distinct.size>1)result.matching.matchedWithMultipleCodes++;}
 }
 return result;
}
async function main(){
 const catalog=JSON.parse(await get(catalogUrl));if(!Array.isArray(catalog)||catalog.length<4000)throw Error('catalog unavailable');
 let wiki=new Map(),wikiNames=new Map();try{const backup=parseWikiBackup(await get('https://raw.githubusercontent.com/backupbrew/switchbrew/12787d8d212a164c7d6f2dacb4e35ff6bff087e1/Title%20list%20Games.txt'));wiki=backup.codes;wikiNames=backup.names;}catch{}
 let checkpoint=null;
 if(process.argv[2]){const envelope=JSON.parse(await readFile(process.argv[2],'utf8'));for(const p of new Set([process.env.APP_PASSWORD,process.env.NEW_APP_PASSWORD].filter(Boolean)))try{checkpoint=await decryptVault(envelope,p);break;}catch{}}
 const {history,subject}=await readNintendoHistory(process.env.NINTENDO_SESSION_TOKEN);
 if(checkpoint?.subject&&subject&&checkpoint.subject!==subject)throw Error('account mismatch');
 const report=summarize(history,catalog,checkpoint,wiki,wikiNames);
 console.log('NINTENDO_METADATA_REPORT '+JSON.stringify(report));
}
main().catch(()=>{console.error('Nintendo metadata probe failed; no data was written.');process.exitCode=1;});

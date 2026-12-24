import {readFile,writeFile,rename} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {decryptVault,encryptVault} from '../src/crypto.ts';
import {scoreTitle,exactScoreTitle,uniqueScoreMatch} from '../src/score-title.ts';
import {validScore} from '../src/score-live.ts';
import {indexCartridgeCatalog,matchCartridgeCatalog} from '../src/cartridge-catalog.ts';
import {getPasswords,readVault} from './password.ts';
import legacy from '../src/score-preview-data.ts';
const DAY=86400000;
const base='https://backend.metacritic.com';
const key='1MOZgmNFxvmljaQR1X9KAij9Mo4xAY3u';
const params=new URLSearchParams({componentName:'product',componentType:'Product',apiKey:key});
const validId=id=>typeof id==='string'&&/^(?:\d{1,20}|(?:nintendo|playstation|steam):[A-Za-z0-9_:-]{1,120})$/.test(id);
const titleMatch=(a,b)=>typeof b==='string'&&scoreTitle(a)===scoreTitle(b);
export function scoreTargets(game,catalog){
 if(game.platform==='steam')return ['pc'];
 if(game.platform==='playstation'){
  const p=game.platforms||[];
  return [...(p.includes('PS5')?['playstation-5']:[]),...(p.includes('PS4')?['playstation-4']:[])];
 }
 if(game.platform==='nintendo'){
  const match=matchCartridgeCatalog(catalog,{id:game.id,name:game.name,originalTitleName:game.originalTitleName,titleIds:game.titleIds});
  if(/nintendo switch 2 edition$/i.test(game.name)||match?.editions['2']&&!match?.editions['1'])return ['nintendo-switch-2','switch-2'];
  return ['nintendo-switch','switch'];
 }
 return ['pc','xbox-series-x','xbox-one','xbox-360'];
}
const platformSlug=value=>String(value||'').toLowerCase();
export function selectVerifiedScore(items,targets){
 for(const target of targets){
  const matched=items.flatMap(item=>(item.platforms||[]).filter(p=>platformSlug(p.slug)===target).map(p=>({item,p})));
  if(matched.length!==1)continue;
  const {item,p}=matched[0],score=p.criticScoreSummary?.score;
  if(validScore(score))return {score,platform:p.name||target,source:'https://www.metacritic.com/game/'+item.slug+'/'};
 }
 return null;
}
export function needsScoreCheck(checkpoint,id,now){
 const value=checkpoint.scores[id],attempt=Date.parse(checkpoint.attempts[id]||'');
 return (!Number.isFinite(attempt)||now-attempt>=DAY)&&(!value||!Number.isFinite(Date.parse(value.checkedAt))||now-Date.parse(value.checkedAt)>=7*DAY);
}
export function seedKnownScore(game,targets,catalog){
 if(game.platform==='nintendo'&&exactScoreTitle(game.name)==='the legend of zelda ocarina of time'&&targets.includes('nintendo-switch-2')&&matchCartridgeCatalog(catalog,{id:game.id,name:game.name,titleIds:game.titleIds,originalTitleName:game.originalTitleName})?.id==='g-98adc4ecc3a9d06b')return {score:95,platform:'Nintendo Switch 2',source:'https://www.egg.network/en/reviews/the-legend-of-zelda-ocarina-of-time-review',checkedAt:'2026-12-11T00:00:00.000Z'};
 return null;
}
export function collectScoreGames(xbox,nintendo,playstation,steam){
 const rows=[];
 for(const game of xbox?.records?.[0]?.games||[])if(validId(game.id)&&typeof game.name==='string'&&game.officialHidden!==true)rows.push({id:game.id,name:game.name,platform:'xbox'});
 for(const game of nintendo?.games||[])if(validId(game.gameId)&&typeof game.titleName==='string')rows.push({id:game.gameId,name:game.titleName,originalTitleName:game.originalTitleName,titleIds:game.titleIds,platform:'nintendo'});
 for(const game of playstation?.games||[])if(validId(game.gameId)&&typeof game.title==='string')rows.push({id:game.gameId,name:game.title,platforms:game.platforms,platform:'playstation'});
 for(const game of steam?.games||[])if(Number.isSafeInteger(game.appid)&&game.appid>0&&typeof game.name==='string')rows.push({id:'steam:'+game.appid,name:game.name,platform:'steam',appid:game.appid,score:game.score});
 return [...new Map(rows.map(game=>[game.id,game])).values()];
}
export async function refreshScores(checkpoint,games,catalog,{now=Date.now(),fetcher=fetch,budgetMs=55000,maxGames=20}={}){
 const stop=Date.now()+budgetMs,at=new Date(now).toISOString();
 const stats={eligible:games.length,attempted:0,updated:0,missing:0,errors:0,blocked:0,seeded:0};let blocked=false,last=0;
 const request=async url=>{
  const wait=Math.max(0,750-(Date.now()-last));if(wait)await new Promise(r=>setTimeout(r,wait));last=Date.now();
  if(Date.now()>=stop)throw Error('budget');
  const response=await fetcher(url,{headers:{Accept:'application/json','User-Agent':'GameTime-Score-Refresh/1.0'},signal:AbortSignal.timeout(Math.max(1,Math.min(8000,stop-Date.now())))});
  if(!response.ok){if([401,403,429].includes(response.status)&&url.startsWith(base)){blocked=true;stats.blocked++;}throw Error('source unavailable');}
  return response.json();
 };
 const mc=async(game,targets)=>{
  if(blocked||!targets.length)return null;
  const p=new URLSearchParams({offset:'0',limit:'20',sortBy:'META_SCORE',sortDirection:'DESC',mcoTypeId:'13',componentName:'search',componentType:'SearchResult',apiKey:key});
  const result=await request(base+'/finder/metacritic/search/'+encodeURIComponent(game.name)+'/web?'+p);
  const search=result?.data?.items;
  if(!Array.isArray(search))return null;
  const matches=[...new Map(search.filter(x=>x?.type==='game-title'&&titleMatch(game.name,x.title)&&typeof x.slug==='string'&&/^[a-z0-9-]+$/.test(x.slug)).map(x=>[x.slug,x])).values()];
  if(matches.length>4)return null;
  const items=[];
  for(const match of matches){
   const detail=await request(base+'/games/metacritic/'+match.slug+'/web?'+params);
   const item=detail?.data?.item;
   if(item&&titleMatch(game.name,item.title)&&Array.isArray(item.platforms))items.push({...item,slug:match.slug});
  }
  return selectVerifiedScore(items,targets);
 };
 const pc=async game=>{
  const found=await request('https://store.steampowered.com/api/storesearch/?term='+encodeURIComponent(game.name)+'&l=english&cc=US');
  const options=Array.isArray(found?.items)?found.items.filter(x=>Number.isSafeInteger(x.id)&&x.id>0&&typeof x.name==='string'):[];
  const app=uniqueScoreMatch(game.name,options,x=>x.name);
  if(!app)return null;
  const detail=await request('https://store.steampowered.com/api/appdetails?appids='+app.id+'&l=english&cc=US');
  const d=detail?.[String(app.id)]?.data;
  return d?.type==='game'&&d.platforms?.windows===true&&titleMatch(game.name,d.name)&&validScore(d.metacritic?.score)?{score:d.metacritic.score,platform:'PC',source:'https://store.steampowered.com/app/'+app.id+'/'}:null;
 };
 for(const game of games){
  const targets=scoreTargets(game,catalog),seed=seedKnownScore(game,targets,catalog);
  if(seed&&!checkpoint.scores[game.id]){checkpoint.scores[game.id]=seed;stats.seeded++;}
  // Steam has an exact AppID collector. Never replace its known score with a title search.
  if(game.platform==='steam'&&validScore(game.score)){
   const current=checkpoint.scores[game.id];
   if(!current||current.score!==game.score||!current.source.startsWith('https://store.steampowered.com/app/')){checkpoint.scores[game.id]={score:game.score,platform:'PC',source:'https://store.steampowered.com/app/'+game.appid+'/',checkedAt:at};stats.updated++;}
  }
 }
 const pending=games.filter(g=>g.platform!=='steam'&&needsScoreCheck(checkpoint,g.id,now)).sort((a,b)=>Number(!!checkpoint.scores[a.id])-Number(!!checkpoint.scores[b.id])||(Date.parse(checkpoint.attempts[a.id]||'')||0)-(Date.parse(checkpoint.attempts[b.id]||'')||0));
 for(const game of pending){
  if(stats.attempted>=maxGames||Date.now()>=stop)break;
  if(blocked&&game.platform!=='xbox')continue;
  const targets=scoreTargets(game,catalog);if(!targets.length)continue;
  stats.attempted++;checkpoint.attempts[game.id]=at;
  let result=null;
  if(game.platform==='xbox'){try{result=await pc(game);}catch{stats.errors++;}}
  if(!result&&!blocked){try{result=await mc(game,targets);}catch{stats.errors++;}}
  if(result){checkpoint.scores[game.id]={...result,checkedAt:at};stats.updated++;}else stats.missing++;
 }
 return stats;
}
const git=(args,options={})=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16*1024*1024,...options}).trim();
async function main(){
 const {old,target}=getPasswords(process.env);
 const dest='dist/metascore-vault.json',branch='refs/heads/data/metascore-live';
 const remote=git(['ls-remote','origin',branch]);
 let previous=null,priorCommit='';
 if(remote){git(['fetch','--no-tags','--depth=1','origin',branch]);priorCommit=git(['rev-parse','FETCH_HEAD']);previous=git(['show',priorCommit+':metascore-vault.json']);await writeFile(dest,previous);}
 const checkpoint=previous?await readVault(JSON.parse(previous),old,target):{version:1,scores:{},attempts:{}};
 if(checkpoint.version!==1||!checkpoint.scores||!checkpoint.attempts)throw Error('Invalid previous score checkpoint');
 const before=JSON.stringify(checkpoint);
 // Legacy scores remain in the original encrypted bundle. Only explicit verified refreshes are published here.
 const read=async file=>{try{return await readVault(JSON.parse(await readFile(file,'utf8')),old,target);}catch(e){if(e.code==='ENOENT')return null;throw e;}};
 const [xbox,nintendo,playstation,steam]=await Promise.all(['dist/vault.json','dist/nintendo-vault.json','dist/playstation-vault.json','dist/steam-vault.json'].map(read));
 const catalog=indexCartridgeCatalog(JSON.parse(await readFile('dist/cartridge-catalog.json','utf8')));
 const games=collectScoreGames(xbox,nintendo,playstation,steam);
 // Seed existing snapshot values as historical baselines so missing titles are prioritized.
 let original;
 try{original=await readVault(legacy,old,target);}catch{}
 for(const [id,score] of original?.scores||[])if(validId(id)&&validScore(score)&&!checkpoint.scores[id])checkpoint.scores[id]={score,platform:'legacy',source:'legacy-encrypted-snapshot',checkedAt:'2026-12-20T00:00:00.000Z'};
 const stats=await refreshScores(checkpoint,games,catalog);
 if(!previous||before!==JSON.stringify(checkpoint)){
  const payload=JSON.stringify(await encryptVault(checkpoint,target,2));
  const blob=git(['hash-object','-w','--stdin'],{input:payload});
  const tree=git(['mktree'],{input:'100644 blob '+blob+'\tmetascore-vault.json\n'});
  const env={...process.env,GIT_AUTHOR_NAME:'github-actions[bot]',GIT_AUTHOR_EMAIL:'41898282+github-actions[bot]@users.noreply.github.com',GIT_COMMITTER_NAME:'github-actions[bot]',GIT_COMMITTER_EMAIL:'41898282+github-actions[bot]@users.noreply.github.com'};
  const commit=git(['commit-tree',tree,...(priorCommit?['-p',priorCommit]:[]),'-m','Refresh encrypted Metacritic metadata'],{env});
  git(['push','origin',commit+':'+branch]);
  await writeFile(dest+'.tmp',payload);await rename(dest+'.tmp',dest);
 }
 console.log('METASCORE_REFRESH '+JSON.stringify({...stats,covered:games.filter(g=>validScore(checkpoint.scores[g.id]?.score)).length}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Metadata refresh unavailable; previous verified scores preserved.');process.exitCode=1;});

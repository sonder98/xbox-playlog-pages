import {decryptVault} from '../src/crypto.ts'
import snapshot from '../src/score-preview-data.ts'
import {officialGameVisible} from '../src/data.ts'
import {addMissingPublicReviews} from '../src/score-reference.ts'
import {scoreTitle,uniqueScoreMatch} from '../src/score-title.ts'
import {setTimeout as wait} from 'node:timers/promises'
const key=process.env.RAWG_API_KEY?.trim(), pass=process.env.APP_PASSWORD
let stage='config', calls=0, last=0
const net={redirects:0,retries:0,fetchErrors:0}
async function raw(params,id=''){
 const url=new URL('https://api.rawg.io/api/games'+id)
 url.search=new URLSearchParams({...params,key})
 for(let i=0;i<=2;i++){
  if(i){net.retries++;await wait(1000*i)}
  await wait(Math.max(0,last+510-Date.now()))
  last=Date.now()
  calls++
  const r=await fetch(url,{redirect:'follow',signal:AbortSignal.timeout(12000)}).catch(()=>null)
  if(!r){net.fetchErrors++;if(i<2)continue;throw 'FETCH_ERROR'}
  net[r.status]=(net[r.status]||0)+1
  if(r.redirected)net.redirects++
  if(r.status===200)return r.json().catch(()=>{throw 'INVALID_JSON'})
  if((r.status===429||r.status>=500)&&i<2)continue
  throw 'HTTP_NON_200_'+r.status
 }
}
async function vault(prefix){
 stage=prefix+'vault'
 const r=await fetch('https://sonder98.github.io/xbox-playlog-pages/'+prefix+'vault.json')
 if(!r.ok){stage+=' '+r.status;throw Error()}
 return decryptVault(await r.json(),pass)
}
const valid=x=>Number.isInteger(x)&&x>0&&x<=100
async function run(){
 if(!key||!pass)throw Error()
 const x=(await vault('')).records[0]
 const xbox=x.games.filter(g=>officialGameVisible(g,x.source))
 const ps=(await vault('playstation-')).games.map(g=>({id:g.gameId,name:g.title,devices:g.platforms}))
 const ns=(await vault('nintendo-')).games.map(g=>({id:g.gameId,name:g.titleName}))
 stage='baseline'
 const old=addMissingPublicReviews(new Map((await decryptVault(snapshot,pass)).scores),xbox)
 for(const [platform,list] of Object.entries({Switch:ns,PS:ps,Xbox:xbox})){
  const stats={total:list.length,old:list.filter(g=>old.has(g.id)).length}
  const add=k=>stats[k]=(stats[k]||0)+1
  console.log('BEGIN',platform,stats)
  let i=0
  for(const g of list.sort((a,b)=>Number(old.has(a.id))-Number(old.has(b.id)))){
   stage=platform+' search'
   const title=g.name.replace(/[™®©]/g,'').replace(/\s*[-–—:]?\s*Nintendo Switch 2 Edition$/i,'').trim()
   const query=scoreTitle(title)
   try{
    if(!query){add('EMPTY_QUERY');continue}
    const hits=(await raw({search:query,page_size:25})).results
    if(!hits.length){add('NO_SEARCH_HIT');continue}
    const hit=uniqueScoreMatch(title,hits,h=>h.name)
    if(!hit){add(hits.filter(h=>scoreTitle(h.name)===query).length>1?'AMBIGUOUS':'NO_TITLE_MATCH');continue}
    const d=await raw({},'/'+Number(hit.id))
    if(d.id!==hit.id){add('ID_MISMATCH');continue}
    if(valid(hit.metacritic)||valid(d.metacritic)||d.metacritic_platforms?.some(p=>valid(p.metascore)))add('RATED')
    else if(hit.metacritic===null&&d.metacritic===null&&d.metacritic_platforms?.length===0)add('RAWG_SCORE_NULL')
    else add('OTHER_FIELDS')
   }catch(e){if(typeof e!=='string')throw e;add(e)}
  }
  console.log('RESULT',platform,JSON.stringify(stats))
 }
 console.log('NETWORK',calls,JSON.stringify(net))
}
run().catch(()=>{console.error('Stopped',stage,calls);process.exitCode=1})

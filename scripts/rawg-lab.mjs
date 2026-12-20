import {decryptVault} from '../src/crypto.ts'
import snapshot from '../src/score-preview-data.ts'
import {officialGameVisible} from '../src/data.ts'
import {addMissingPublicReviews} from '../src/score-reference.ts'
import {scoreTitle,uniqueScoreMatch} from '../src/score-title.ts'
import {setTimeout as wait} from 'node:timers/promises'
const key=process.env.RAWG_API_KEY?.trim(), pass=process.env.APP_PASSWORD
let stage='config', calls=0, last=0
async function raw(params,id=''){
 const url=new URL('https://api.rawg.io/api/games'+id)
 url.search=new URLSearchParams({...params,key})
 for(let i=0;i<3;i++){
  await wait(Math.max(0,last+510-Date.now()))
  last=Date.now()
  if(++calls>1200)throw Error()
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(12000)}).catch(()=>null)
  if(r?.ok)return r.json()
  const code=r?.status||0
  if([401,403,402].includes(code)){stage='auth '+code;throw Error()}
  if(code===404)return null
  if(i===2){stage='http '+code;throw Error()}
  await wait(code===429?10000:1500)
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
 stage='probe'
 const probe=await raw({search:'Forza Horizon 5',page_size:5})
 if(!probe.results.length)throw Error()
 for(const slug of ['forza-horizon-5','baldurs-gate-3','the-witcher-3-wild-hunt','alan-wake-2']){
 const d=await raw({},'/'+slug)
 console.log('CONTROL',slug,JSON.stringify([d?.metacritic,d?.metacritic_platforms?.[0],Object.keys(d||{}).filter(k=>k.includes('meta'))]))
 }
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
   if(!query){add('empty');continue}
   const hits=(await raw({search:query,page_size:25})).results
   const hit=uniqueScoreMatch(title,hits,h=>h.name)
   if(!hit){add(hits.filter(h=>scoreTitle(h.name)===query).length>1?'ambiguous':'unmatched');continue}
   add('matched')
   let score=hit.metacritic
   const target=platform==='Switch'?/nintendo-switch/:platform==='PS'?/playstation[45]/:/windows|\(pc\)/i.test(g.name)?/^pc$/:/^xbox/
   const ids=hit.platforms?.map(p=>p.platform.slug)||[]
   if(!ids.some(p=>target.test(p)))add('platformUnverified')
   {
    stage=platform+' detail'
    const d=await raw({},'/'+Number(hit.id))
    const kind=v=>v===null?'null':v===undefined?'absent':valid(v)?'valid':v===0?'zero':typeof v
    add('search_'+kind(score))
    add('detail_'+kind(d?.metacritic))
    if(!d||d.id!==hit.id)add('badID')
    const rows=d?.metacritic_platforms
    add('rows_'+(Array.isArray(rows)?rows.length?'present':'empty':kind(rows)))
    if(!valid(d?.metacritic)){
     if(old.has(g.id))add('oldRated')
     if(d?.metacritic_url)add('url')
     if(rows?.some(p=>valid(Number(p.metascore))))add('platformOnly')
     if(rows?.length)add('rowsWithoutMain')
     if(hit.slug&&(!stats.slugTest||stats.slugTest<6)){
      add('slugTest')
      const alt=await raw({},'/'+encodeURIComponent(hit.slug))
      add('slug_'+kind(alt?.metacritic))
      if(alt?.id===hit.id)add('sameSlugID')
      const filtered=await raw({search:hit.name,metacritic:'1,100',page_size:25})
      if(filtered.results.some(h=>h.id===hit.id))add('filterFound')
      if(filtered.results.some(h=>h.id!==hit.id&&scoreTitle(h.name)===scoreTitle(title)&&valid(h.metacritic)))add('otherRated')
     }
    }
    const same=d?.metacritic_platforms?.filter(p=>target.test(p.platform?.slug)&&valid(p.metascore))||[]
    if(same.length)add('family')
    else if(valid(d?.metacritic??score))add('fallback')
    score=same[0]?.metascore??d?.metacritic??score
    if(valid(score)){
     add('rated')
     const prev=old.get(g.id)
     if(!prev){
       add(same.length?'newFamily':'newFallback')
       if(ids.some(p=>target.test(p)))add('newListed')
       if(g.name===hit.name)add('newExact')
       if(/Switch 2 Edition/i.test(g.name))add('newSwitch2')
       if(same.some(p=>g.devices?.some(dev=>p.platform.slug===dev.toLowerCase().replace('ps','playstation'))))add('newDevice')
     }
     else if(prev===score)add('equal')
     else {add('diff');if(Math.abs(prev-score)>=5)add('diff5')}
    }
   }
   if(++i%50===0)console.log('progress',platform,i,calls)
  }
  console.log('SUPPLEMENT',platform,JSON.stringify(stats),calls)
 }
}
run().catch(()=>{console.error('Stopped',stage,calls);process.exitCode=1})

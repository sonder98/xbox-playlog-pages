const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const number=x=>typeof x==='string'&&/^\d+$/.test(x)?Number(x):x;
const yes=x=>x===true||x===1||x==='1';
function entities(s){
 return s.replace(/&(?:quot|apos|amp|lt|gt|#\d+|#x[0-9a-f]+);/gi,m=>{
  const k=m.slice(1,-1).toLowerCase();
  const named={quot:'"',apos:"'",amp:'&',lt:'<',gt:'>'};
  if(k in named)return named[k];
  const n=k.startsWith('#x')?parseInt(k.slice(2),16):Number(k.slice(1));
  return Number.isInteger(n)&&n>0&&n<=0x10ffff?String.fromCodePoint(n):m;
 });
}
function balancedArray(s,start){
 let depth=0,quote=false,escaped=false;
 for(let i=start;i<s.length;i++){
  const c=s[i];
  if(quote){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quote=false;continue;}
  if(c==='"')quote=true;
  else if(c==='[')depth++;
  else if(c===']'&&--depth===0){try{return JSON.parse(s.slice(start,i+1));}catch{return null;}}
 }
 return null;
}
export function normalizeCommunityGroups(raw,expectedIds=null){
 const unverified={status:'unverified',source:'Steam Community achievements',groups:[],membership:{}};
 if(!Array.isArray(raw)||raw.length===0||raw.length>40)return unverified;
 const membership=Object.create(null),groups=[],seen=new Set();
 for(const x of raw){
  const gid=number(x?.id),dlc=number(x?.dlcappid??0);
  if(!obj(x)||!Number.isSafeInteger(gid)||gid<0||seen.has(gid)||!Number.isSafeInteger(dlc)||dlc<0||gid===0&&dlc>0||!Array.isArray(x.achievements))return unverified;
  seen.add(gid);
  const group={id:String(gid),kind:gid===0?'base':dlc>0?'dlc':'other',name:typeof x.name==='string'&&x.name?x.name:gid===0?'本体':'成就组 '+gid,dlcAppId:dlc||null,archived:yes(x.archived),achievementIds:[]};
  for(const a of x.achievements){
   const k=a?.api_name;
   if(typeof k!=='string'||!k||Object.hasOwn(membership,k))return unverified;
   membership[k]={groupId:group.id,archived:yes(a.archived)};
   group.achievementIds.push(k);
  }
  if(group.achievementIds.length)groups.push(group);
 }
 const ids=Object.keys(membership);
 if(!ids.length)return unverified;
 if(expectedIds!==null&&(!Array.isArray(expectedIds)||new Set(expectedIds).size!==expectedIds.length||expectedIds.length!==ids.length||expectedIds.some(k=>!Object.hasOwn(membership,k))))return {...unverified,reason:'membership-mismatch',publicCount:ids.length};
 return {status:expectedIds===null?'public-membership':'explicit-membership',source:'Steam Community achievements',groups,membership};
}
export function parseCommunityGroups(html,expectedIds=null){
 const unknown={status:'unverified',source:'Steam Community achievements',groups:[],membership:{}};
 if(typeof html!=='string'||html.length>10_000_000)return unknown;
 const decoded=entities(html),candidates=[];
 // The current Community page embeds dehydrated query state as a JSON string
 // inside valve-ssr-data. Parse each JSON layer rather than replacing escaped quotes.
 const inspect=(root)=>{
  const stack=[[root,0]];let visited=0;
  while(stack.length&&visited++<50000&&candidates.length<50){
   const [value,depth]=stack.pop();
   if(depth>18)continue;
   if(typeof value==='string'){
    const trimmed=value.trim();
    if(trimmed.length<=10_000_000&&/^[\[{]/.test(trimmed)){
     try{stack.push([JSON.parse(trimmed),depth+1]);}catch{}
    }
   }else if(value&&typeof value==='object'){
    if(Array.isArray(value.groups)){
     const g=normalizeCommunityGroups(value.groups,expectedIds);
     if(g.status!=='unverified')candidates.push(g);
    }
    for(const child of Object.values(value))if(child&&typeof child==='object'||typeof child==='string'&&child.length>10)stack.push([child,depth+1]);
   }
  }
 };
 const ssr=/<script\b[^>]*\bid=["']valve-ssr-data["'][^>]*>([\s\S]*?)<\/script\s*>/gi;
 for(const m of html.matchAll(ssr)){
  try{inspect(JSON.parse(m[1]));}catch{try{inspect(JSON.parse(entities(m[1])));}catch{}}
 }
 for(const source of [html,decoded]){
  const pattern=/"groups"\s*:\s*\[/g;
  for(let m;(m=pattern.exec(source))&&candidates.length<50;){
   const raw=balancedArray(source,m.index+m[0].length-1);
   const g=normalizeCommunityGroups(raw,expectedIds);
   if(g.status!=='unverified')candidates.push(g);
  }
 }
 if(!candidates.length)return unknown;
 // Identical data can be present in both HTML and its entity-decoded representation.
 const signature=g=>JSON.stringify(g.groups.map(x=>[x.id,x.kind,x.dlcAppId,[...x.achievementIds].sort()]).sort((a,b)=>a[0].localeCompare(b[0])));
 return new Set(candidates.map(signature)).size===1?candidates[0]:{...unknown,reason:'conflicting-membership'};
}
export async function fetchCommunityGroups(appid,expectedIds=null,fetcher=fetch){
 const unknown={status:'unverified',source:'Steam Community achievements',groups:[],membership:{}};
 if(!Number.isSafeInteger(appid)||appid<=0)return unknown;
 try{
  const r=await fetcher('https://steamcommunity.com/achievements/'+appid+'?l=english',{signal:AbortSignal.timeout(15000),redirect:'error',headers:{accept:'text/html'}});
  if(!r.ok)return {...unknown,http:r.status};
  if(!r.body||Number(r.headers.get('content-length'))>10_000_000)return unknown;
  const reader=r.body.getReader(),decoder=new TextDecoder();let text='',size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>10_000_000){await reader.cancel();return unknown;}text+=decoder.decode(value,{stream:true});}}finally{reader.releaseLock();}
  return {...parseCommunityGroups(text+decoder.decode(),expectedIds),http:r.status};
 }catch{return unknown;}
}

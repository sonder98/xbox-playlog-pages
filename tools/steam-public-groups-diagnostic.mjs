import {parseCommunityGroups} from './steam-community-sets.mjs';
const id=427520;
for(const url of ['https://steamcommunity.com/achievements/'+id+'?l=english','https://steamcommunity.com/stats/'+id+'/achievements/?l=english']){
 try{
 const r=await fetch(url,{redirect:'follow',signal:AbortSignal.timeout(15000)}),s=await r.text();
 const decode=s=>s.replaceAll('&quot;','"').replaceAll('&#34;','"').replaceAll('&#x22;','"').replaceAll('&amp;','&');
 const d=decode(s);
 const patterns=[/groups/gi,/dlcappid/gi,/api_name/gi,/achievementsets/gi,/achievement_sets/gi,/data-[\w-]+=/gi,/application\/json/gi];
 const found=patterns.map(p=>({pattern:p.source,count:[...d.matchAll(p)].length,examples:[...d.matchAll(p)].slice(0,4).map(m=>d.slice(Math.max(0,m.index-65),m.index+100).replace(/\s+/g,' '))}));
 const parsed=parseCommunityGroups(s);
 console.log('STEAM_PUBLIC_HTML_DIAG '+JSON.stringify({url,status:r.status,bytes:s.length,finalUrl:r.url,found,parsed:parsed.status,groups:parsed.groups.map(x=>({id:x.id,kind:x.kind,n:x.achievementIds.length}))}));
 }catch(e){console.log('STEAM_PUBLIC_HTML_DIAG '+JSON.stringify({url,status:'network'}));}
}

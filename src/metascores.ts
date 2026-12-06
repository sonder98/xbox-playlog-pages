export type PcMetascore={score:number;platform:'PC';checkedAt:string;note?:string};
export type PcMetascores=Record<string,PcMetascore>;
export function validPcScore(score:unknown):score is number{
 return typeof score==='number'&&Number.isInteger(score)&&score>=0&&score<=100;
}
export function validatedPcMetascores(input:unknown):PcMetascores{
 const out:PcMetascores={};
 if(!input||typeof input!=='object'||Array.isArray(input))return out;
 for(const [id,raw]of Object.entries(input)){
  const value=raw as Partial<PcMetascore>;
  if(!/^[0-9]+$/.test(id)||id.length>20||!value||value.platform!=='PC'||!validPcScore(value.score)||typeof value.checkedAt!=='string')continue;
  out[id]={score:value.score,platform:'PC',checkedAt:value.checkedAt,...(typeof value.note==='string'&&value.note.length<=200?{note:value.note}:{})};
 }
 return out;
}

/** Public PC review metadata, independent of player identity or Xbox title IDs.
 * Encrypted, ID-specific ratings always take precedence over this offline catalog.
 * No runtime third-party requests; these are dated source snapshots, not live scores. */
const publicPcCatalog=new Map<string,PcMetascore>([
 ['dispatch',{score:87,platform:'PC',checkedAt:'2026-12-06',note:'Metacritic PC / Steam https://store.steampowered.com/app/2592160/Dispatch/'}],
 ['well dweller',{score:89,platform:'PC',checkedAt:'2026-12-06',note:'Steam Metacritic PC https://store.steampowered.com/app/3699590/'}],
 ['metro last light redux',{score:76,platform:'PC',checkedAt:'2026-12-06',note:'Metacritic PC / Steam https://store.steampowered.com/app/287390/Metro_Last_Light_Redux/'}],
 ['final fantasy resonance',{score:85,platform:'PC',checkedAt:'2026-12-06',note:'PCGamingWiki / Gamerch 转录的 PC Metascore；官方直读暂不可用，来源间存在差异'}]
]);
export function publicPcMetascore(title:string):PcMetascore|null{
 const key=title.normalize('NFKC').toLowerCase().replace(/[:：]/g,' ').trim().replace(/\s+/g,' ');
 return publicPcCatalog.get(key)??null;
}

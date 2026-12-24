export type SteamSyncMechanism='manual'|'schedule'|'code-update'|'unknown';
export type SteamSyncEntry={at:string;mechanism:SteamSyncMechanism;games:number;requestId?:string};
type Checkpoint={checkedAt?:unknown;complete?:unknown;games?:unknown;history?:unknown};
const validDate=(value:unknown):value is string=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const mechanisms=new Set(['manual','schedule','code-update','unknown']);
const validId=(id:unknown):id is string=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(id);
export function steamSyncHistory(archive:Checkpoint|null|undefined):SteamSyncEntry[]{
 if(!archive||archive.complete!==true||!validDate(archive.checkedAt)||!Array.isArray(archive.games))return [];
 const entries=new Map<string,SteamSyncEntry>();
 if(Array.isArray(archive.history))for(const raw of archive.history){
  if(!raw||!validDate(raw.at)||Date.parse(raw.at)>Date.parse(archive.checkedAt)||!Number.isSafeInteger(raw.games)||raw.games<0||!mechanisms.has(raw.mechanism))continue;
  const at=new Date(raw.at).toISOString();
  entries.set(at,{at,mechanism:raw.mechanism,games:raw.games,...(validId(raw.requestId)?{requestId:raw.requestId}:{})});
 }
 const at=new Date(archive.checkedAt).toISOString();
 if(!entries.has(at))entries.set(at,{at,mechanism:'unknown',games:archive.games.length});
 return [...entries.values()].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,720);
}
export function appendSteamSync(previous:Checkpoint|null,current:Checkpoint,mechanism:unknown,requestId:unknown):SteamSyncEntry[]{
 const history=steamSyncHistory(previous);
 if(current.complete!==true||!validDate(current.checkedAt)||!Array.isArray(current.games))return history;
 const at=new Date(current.checkedAt).toISOString();
 const entry:SteamSyncEntry={at,mechanism:typeof mechanism==='string'&&mechanisms.has(mechanism)?mechanism as SteamSyncMechanism:'unknown',games:current.games.length,...(validId(requestId)?{requestId}:{})};
 return [entry,...history.filter(item=>item.at!==at)].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,720);
}

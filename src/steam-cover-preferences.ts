import {decryptVault,encryptVault} from './crypto.ts';

export type SteamCoverPreference={gridId:number|null;updatedAt:number};
export type SteamCoverPreferences=Record<string,SteamCoverPreference>;
export type SteamCoverStore=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const CACHE_PREFIX='playlog-steam-cover-preferences-v1:';
const LEGACY_KEY='steam-cover-overrides-v1';
const validAppId=(value:string)=>/^[1-9]\\d{0,11}$/.test(value)&&Number.isSafeInteger(Number(value));
const validGridId=(value:unknown):value is number=>Number.isSafeInteger(value)&&Number(value)>0&&Number(value)<=2147483647;
const validPreference=(value:unknown):value is SteamCoverPreference=>!!value&&typeof value==='object'&&((value as SteamCoverPreference).gridId===null||validGridId((value as SteamCoverPreference).gridId))&&Number.isSafeInteger((value as SteamCoverPreference).updatedAt)&&(value as SteamCoverPreference).updatedAt>=0;

export function normalizeSteamCoverPreferences(input:unknown):SteamCoverPreferences{
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Steam 封面偏好格式无效。');
 const entries=Object.entries(input);
 if(entries.length>5000)throw Error('Steam 封面偏好数量超出限制。');
 const result:SteamCoverPreferences={};
 for(const [appid,value] of entries){
  if(!validAppId(appid)||!validPreference(value))throw Error('Steam 封面偏好格式无效。');
  result[appid]={gridId:value.gridId,updatedAt:value.updatedAt};
 }
 return result;
}

export function mergeSteamCoverPreferences(local:SteamCoverPreferences,remote:SteamCoverPreferences):SteamCoverPreferences{
 let result=local;
 for(const [appid,value] of Object.entries(remote)){
  const current=result[appid];
  if(!current||value.updatedAt>=current.updatedAt){
   if(result===local)result={...local};
   result[appid]=value;
  }
 }
 return result;
}

export function steamCoverChoices(preferences:SteamCoverPreferences):Record<string,number>{
 return Object.fromEntries(Object.entries(preferences).filter(([,value])=>value.gridId!==null).map(([appid,value])=>[appid,value.gridId!]));
}

function readLegacy(store:Pick<Storage,'getItem'>):SteamCoverPreferences{
 try{
  const value=JSON.parse(store.getItem(LEGACY_KEY)||'{}');
  if(!value||typeof value!=='object'||Array.isArray(value))return {};
  const result:SteamCoverPreferences={};
  for(const [appid,gridId] of Object.entries(value))if(validAppId(appid)&&validGridId(gridId))result[appid]={gridId,updatedAt:0};
  return result;
 }catch{return {};}
}

const cacheKey=(scope:string)=>CACHE_PREFIX+scope;
export async function readSteamCoverPreferences(scope:string,password:string,store:Pick<Storage,'getItem'>):Promise<SteamCoverPreferences>{
 const raw=store.getItem(cacheKey(scope));
 const cached=raw?normalizeSteamCoverPreferences(await decryptVault(JSON.parse(raw),password)):{};
 return mergeSteamCoverPreferences(cached,readLegacy(store));
}
export async function saveSteamCoverPreferences(scope:string,password:string,value:SteamCoverPreferences,store:Pick<Storage,'setItem'>):Promise<void>{
 store.setItem(cacheKey(scope),JSON.stringify(await encryptVault(normalizeSteamCoverPreferences(value),password)));
}
export function clearLegacySteamCoverChoices(store:Pick<Storage,'removeItem'>){store.removeItem(LEGACY_KEY);}

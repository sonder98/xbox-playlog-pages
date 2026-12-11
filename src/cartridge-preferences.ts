import {decryptVault,encryptVault} from './crypto.ts';
export const CARTRIDGE_KINDS=['unknown','physical1','physical2','digital1','digital2'] as const;
export type CartridgeKind=typeof CARTRIDGE_KINDS[number];
export type CartridgeChoice={kind:CartridgeKind;updatedAt:number};
export type CartridgePreferences=Record<string,CartridgeChoice>;
export const cartridgeLabels:Record<CartridgeKind,string>={unknown:'未确认',physical1:'NS1 实体卡',physical2:'NS2 实体卡',digital1:'NS1 数字版',digital2:'NS2 数字版'};
export const isCartridgeId=(id:unknown):id is string=>typeof id==='string'&&/^nintendo:(?:title|game):[A-Za-z0-9_-]{1,100}$/.test(id);
/** Unconfirmed ownership gets a visual-only physical shell. Never persist this guess. */
export function resolveCartridgeDisplayKind(game:{id:string;sourceSystemCodes?:readonly string[]},preferences:CartridgePreferences):Exclude<CartridgeKind,'unknown'>{
 const manual=preferences[game.id]?.kind;
 if(manual&&manual!=='unknown')return manual;
 const codes=game.sourceSystemCodes||[];
 return codes.includes('BEE')&&!codes.includes('HAC')?'physical2':'physical1';
}
export const isCartridgeKind=(v:unknown):v is CartridgeKind=>CARTRIDGE_KINDS.includes(v as CartridgeKind);
export function normalizeCartridgePreferences(input:unknown):CartridgePreferences{
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('卡带版本数据格式无效。');
 const result:CartridgePreferences={};const entries=Object.entries(input);
 if(entries.length>5000)throw Error('卡带版本数据过多。');
 for(const [id,v] of entries){if(!isCartridgeId(id)||!v||!isCartridgeKind(v.kind)||!Number.isSafeInteger(v.updatedAt)||v.updatedAt<0)throw Error('卡带版本数据格式无效。');result[id]={kind:v.kind,updatedAt:v.updatedAt};}
 return result;
}
export function mergeCartridgePreferences(a:CartridgePreferences,b:CartridgePreferences):CartridgePreferences{let result=a;for(const [id,v] of Object.entries(b)){const old=result[id];if(!old||v.updatedAt>old.updatedAt||v.updatedAt===old.updatedAt&&v.kind!==old.kind){if(result===a)result={...a};result[id]=v;}}return result;}
const key=(scope:string)=>'playlog-cartridge-editions-v1:'+scope;
export async function readCartridgePreferences(scope:string,password:string,storage:Pick<Storage,'getItem'>):Promise<CartridgePreferences>{const data=storage.getItem(key(scope));return data?normalizeCartridgePreferences(await decryptVault(JSON.parse(data),password)):{};}
export async function saveCartridgePreferences(scope:string,password:string,value:CartridgePreferences,storage:Pick<Storage,'setItem'>){storage.setItem(key(scope),JSON.stringify(await encryptVault(normalizeCartridgePreferences(value),password)));}

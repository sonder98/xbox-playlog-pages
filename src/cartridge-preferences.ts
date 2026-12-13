import {decryptVault,encryptVault} from './crypto.ts';
export const CARTRIDGE_KINDS=['unknown','physical1','physical2','digital1','digital2'] as const;
export type CartridgeKind=typeof CARTRIDGE_KINDS[number];
export const CARTRIDGE_REGIONS=['JPN','CHT','USA','EUR','KOR','ASI','AUS'] as const;
export type CartridgeRegion=typeof CARTRIDGE_REGIONS[number];
export const cartridgeRegionLabels:Record<CartridgeRegion,string>={JPN:'日版',CHT:'港 / 台版',USA:'美版',EUR:'欧版',KOR:'韩版',ASI:'亚洲版',AUS:'澳版'};
export const isCartridgeRegion=(v:unknown):v is CartridgeRegion=>CARTRIDGE_REGIONS.includes(v as CartridgeRegion);
export const isCartridgeCode=(v:unknown):v is string=>typeof v==='string'&&/^(?:LA-H-[A-Z0-9]{5}-[A-Z]{3}[0-9]?|L[BNP]-[A-Z0-9]{5}-(?:[A-Z]{3}|[A-Z]{2}[0-9])-[0-9])$/.test(v)&&!/(?:XXXXX|XXX)/.test(v);
export type CartridgeSelection={region?:CartridgeRegion|null;code?:string|null};
export type CartridgeChoice={kind:CartridgeKind;updatedAt:number;region?:CartridgeRegion;code?:string};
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
 for(const [id,v] of entries){if(!isCartridgeId(id)||!v||!isCartridgeKind(v.kind)||!Number.isSafeInteger(v.updatedAt)||v.updatedAt<0)throw Error('卡带版本数据格式无效。');if(v.region!=null&&!isCartridgeRegion(v.region)||v.code!=null&&(!isCartridgeCode(v.code)||!v.region)||(!v.kind.startsWith('physical')&&(v.region!=null||v.code!=null)))throw Error('卡带地区数据格式无效。');result[id]={kind:v.kind,updatedAt:v.updatedAt,...(v.region?{region:v.region}:{}),...(v.code?{code:v.code}:{})};}
 return result;
}
export function mergeCartridgePreferences(a:CartridgePreferences,b:CartridgePreferences):CartridgePreferences{let result=a;for(const [id,v] of Object.entries(b)){const old=result[id];if(!old||v.updatedAt>old.updatedAt||v.updatedAt===old.updatedAt&&(v.kind!==old.kind||v.region!==old.region||v.code!==old.code)){if(result===a)result={...a};result[id]=v;}}return result;}
const key=(scope:string)=>'playlog-cartridge-editions-v1:'+scope;
export async function readCartridgePreferences(scope:string,password:string,storage:Pick<Storage,'getItem'>):Promise<CartridgePreferences>{const data=storage.getItem(key(scope));return data?normalizeCartridgePreferences(await decryptVault(JSON.parse(data),password)):{};}
export async function saveCartridgePreferences(scope:string,password:string,value:CartridgePreferences,storage:Pick<Storage,'setItem'>){storage.setItem(key(scope),JSON.stringify(await encryptVault(normalizeCartridgePreferences(value),password)));}

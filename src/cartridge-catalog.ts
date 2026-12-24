import {CARTRIDGE_REGIONS,isCartridgeCode,type CartridgeChoice,type CartridgeKind,type CartridgeRegion} from './cartridge-preferences.ts';
export type CatalogEdition={regions:Record<string,string[]>;art?:string;regionArt?:Record<string,string>};
export type CatalogGame={id:string;names:string[];editions:Record<string,CatalogEdition>};
export type CartridgeCatalog={version:1;games:CatalogGame[];ids:Record<string,string>};
export type CatalogIndex={names:Map<string,Set<string>>;games:Map<string,CatalogGame>;ids:Record<string,string>};
export const normalizeCatalogName=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[™®©]/g,'').replace(/[’‘]/g,"'").replace(/[‐‑‒–—−]/g,'-').replace(/\s+/g,' ').trim();
const baseName=(s:string)=>s.replace(/\s*[-:]?\s*nintendo switch 2 edition$/i,'').trim();
export function indexCartridgeCatalog(c:CartridgeCatalog):CatalogIndex{
 const names=new Map<string,Set<string>>(),games=new Map<string,CatalogGame>();
 for(const g of c.games){games.set(g.id,g);for(const n of g.names){const name=normalizeCatalogName(n);if(!name)continue;const set=names.get(name)??new Set<string>();set.add(g.id);names.set(name,set);}}
 return {names,games,ids:c.ids};
}
export function matchCartridgeCatalog(index:CatalogIndex|undefined,game:{id:string;name:string;originalTitleName?:string;titleIds?:string[]}):CatalogGame|undefined{
 if(!index)return;
 const names=[game.name,game.originalTitleName].filter((v):v is string=>!!v).map(normalizeCatalogName);
 if(names.some(n=>/\b(?:demo|trial)\b|体験版|体验版|試玩版|试用版/.test(n)))return;
 const exact=new Set(names.flatMap(n=>[...(index.names.get(n)||[])]));
 const idMatches=new Set([...game.titleIds||[],game.id.replace(/^nintendo:title:/,'')].map(id=>index.ids[id.toLowerCase()]).filter(Boolean));
 if(idMatches.size>1||exact.size>1)return;
 if(idMatches.size===1&&exact.size===1&&[...idMatches][0]!==[...exact][0])return;
 const id=[...idMatches][0]||[...exact][0];
 if(id)return index.games.get(id);
 const stripped=new Set(names.filter(n=>baseName(n)!==n).flatMap(n=>[...(index.names.get(baseName(n))||[])].filter(id=>!!index.games.get(id)?.editions['2'])));
 return stripped.size===1?index.games.get([...stripped][0]):undefined;
}
/** The verified Japanese Ocarina cartridge may use its existing official game cover until the regional cache is populated. */
export function cartridgeCoverAvailable(match:CatalogGame|undefined,game:{regionalArtwork?:Partial<Record<CartridgeRegion,{square?:string;large?:string}>>;cachedImage?:string;image?:string},region:CartridgeRegion){
 const art=game.regionalArtwork?.[region];
 return Boolean(art?.square&&art?.large||match?.id==='g-98adc4ecc3a9d06b'&&region==='JPN'&&(game.cachedImage||game.image));
}
export const editionFor=(match:CatalogGame|undefined,kind:CartridgeKind)=>kind.startsWith('physical')?match?.editions[kind.endsWith('2')?'2':'1']:undefined;
export function regionCodes(edition:CatalogEdition|undefined,region:CartridgeRegion|undefined){return region?[...new Set((edition?.regions[region]||[]).filter(isCartridgeCode))]:[];}
/** Only offer regions whose complete catalogue entry contains real cartridge codes. */
export function availableCartridgeRegions(edition:CatalogEdition|undefined,hasCover:(region:CartridgeRegion)=>boolean=()=>true):CartridgeRegion[]{
 if(!edition)return [];
 return CARTRIDGE_REGIONS.filter(region=>{const raw=edition.regions[region]||[];return hasCover(region)&&raw.length>0&&raw.every(isCartridgeCode)&&regionCodes(edition,region).length>0;});
}
/** Physical choices exist only when at least one fully verified regional code exists. Digital choices remain available independently. */
export function availableCartridgeKinds(match:CatalogGame|undefined,hasCover:(region:CartridgeRegion)=>boolean=()=>true):Exclude<CartridgeKind,'unknown'>[]{
 const kinds:Exclude<CartridgeKind,'unknown'>[]=[];
 if(availableCartridgeRegions(match?.editions['1'],hasCover).length)kinds.push('physical1');
 if(availableCartridgeRegions(match?.editions['2'],hasCover).length)kinds.push('physical2');
 kinds.push('digital1','digital2');
 return kinds;
}
export function resolveCatalogCode(match:CatalogGame|undefined,choice:CartridgeChoice|undefined){
 if(!choice?.kind.startsWith('physical'))return '';
 const codes=regionCodes(editionFor(match,choice.kind),choice.region);
 if(choice.code)return codes.includes(choice.code)?choice.code:'';
 const raw=choice.region?editionFor(match,choice.kind)?.regions[choice.region]||[]:[];
 return codes.length===1&&raw.every(isCartridgeCode)?codes[0]:'';
}
type CatalogCache={pending:Promise<CatalogIndex|undefined>;index?:CatalogIndex};
const catalogs=new Map<string,CatalogCache>();
export function peekCartridgeCatalog(base:string){return catalogs.get(base)?.index;}
export function loadCartridgeCatalog(base:string){
 const existing=catalogs.get(base);if(existing)return existing.pending;
 const entry:CatalogCache={pending:fetch(base+'cartridge-catalog.json').then(async r=>{
  if(!r.ok)throw Error('catalog unavailable');const c=await r.json() as CartridgeCatalog;
  if(c.version!==1||!Array.isArray(c.games)||!c.ids)throw Error('invalid catalog');
  return entry.index=indexCartridgeCatalog(c);
 }).catch(()=>{if(catalogs.get(base)===entry)catalogs.delete(base);return undefined;})};
 catalogs.set(base,entry);return entry.pending;
}

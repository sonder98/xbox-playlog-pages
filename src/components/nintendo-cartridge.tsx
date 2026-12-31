import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Check,ChevronDown} from 'lucide-react';
import {loadCartridgeCatalog,peekCartridgeCatalog,matchCartridgeCatalog,editionFor,regionCodes,availableCartridgeKinds,availableCartridgeRegions,resolveCatalogCode,type CatalogIndex} from '../cartridge-catalog';
import {nintendoRegionalArtwork,withNintendoArtworkChoice,type NintendoGame} from '../nintendo';
import {cartridgeLabels,cartridgeRegionLabels,resolveCartridgeDisplayKind,type CartridgeKind,type CartridgePreferences,type CartridgeRegion,type CartridgeSelection} from '../cartridge-preferences';
import {GameCover,Modal} from './game';
import {HiddenGameMark} from './hidden-game-mark';
import {mountCartridgeShelf,type ShelfRow} from '../cartridge/shelf.js';
import {groupNintendoCartridges} from '../nintendo-game-detail';
import '../cartridge/cartridge.css';

type CatalogState={status:'loading'|'ready'|'unavailable';catalog?:CatalogIndex};
function useCatalog(){
 const [state,setState]=useState<CatalogState>(()=>{const catalog=peekCartridgeCatalog(import.meta.env.BASE_URL);return catalog?{status:'ready',catalog}:{status:'loading'};});
 useEffect(()=>{let live=true;void loadCartridgeCatalog(import.meta.env.BASE_URL).then(c=>{if(live)setState(previous=>c?(previous.catalog===c?previous:{status:'ready',catalog:c}):{status:'unavailable'});});return()=>{live=false;};},[]);
 return state;
}
type ChoiceOption={value:string;label:string};
function ThemedChoice({label,value,options,disabled,onChange,displayValue}:{label:string;value:string;options:ChoiceOption[];disabled?:boolean;onChange:(value:string)=>void;displayValue?:string}){
 const [open,setOpen]=useState(false),[up,setUp]=useState(false),[active,setActive]=useState(0),[maxHeight,setMaxHeight]=useState(240);
 const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null),id=useId();
 useEffect(()=>{if(!open)return;const close=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};document.addEventListener('pointerdown',close,true);return()=>document.removeEventListener('pointerdown',close,true);},[open]);
 useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
 // Mobile Safari may blur the focused button with relatedTarget=null BEFORE
 // delivering an option click. Keep the list mounted until an actual outside
 // pointer, keyboard dismissal, or completed selection; do not focus options.
 useLayoutEffect(()=>{if(!open)return;const list=menu.current,item=list?.children[active] as HTMLElement|undefined;if(!list||!item)return;
  if(item.offsetTop<list.scrollTop)list.scrollTop=item.offsetTop;else if(item.offsetTop+item.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=item.offsetTop+item.offsetHeight-list.clientHeight;
 },[open,active]);
 function show(){if(disabled)return;const r=trigger.current?.getBoundingClientRect(),body=root.current?.closest('.dialog-body')?.getBoundingClientRect();const above=r&&body?Math.max(0,r.top-body.top-8):240,below=r&&body?Math.max(0,body.bottom-r.bottom-8):240;const height=Math.min(options.length*44+10,240),opensUp=below<height&&above>below;setUp(opensUp);setMaxHeight(Math.max(44,Math.min(240,opensUp?above:below)));setActive(Math.max(0,options.findIndex(o=>o.value===value)));setOpen(true);}
 function choose(v:string){setOpen(false);if(v!==value)onChange(v);}
 return <div className="cartridge-choice" ref={root}>
 <button ref={trigger} type="button" role="combobox" aria-label={label} aria-expanded={open} aria-haspopup="listbox" aria-controls={open?id:undefined} aria-activedescendant={open?id+'-'+active:undefined} data-value={value} disabled={disabled} className="cartridge-choice-trigger" onClick={()=>open?setOpen(false):show()} onKeyDown={e=>{
  if(!open){if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();show();}return;}
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setOpen(false);}
  else if(e.key==='Tab'){setOpen(false);}
  else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();setActive(i=>e.key==='Home'?0:e.key==='End'?options.length-1:(i+(e.key==='ArrowDown'?1:-1)+options.length)%options.length);}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();if(options[active])choose(options[active].value);}
 }}><span>{options.find(o=>o.value===value)?.label||displayValue||value}</span><ChevronDown size={15} aria-hidden="true"/></button>
 {open&&<div ref={menu} id={id} role="listbox" aria-label={label} style={{maxHeight}} className={'cartridge-choice-menu'+(up?' opens-up':'')}>{options.map((o,i)=><button key={o.value} id={id+'-'+i} tabIndex={-1} type="button" role="option" aria-selected={value===o.value} data-active={i===active} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(o.value)}><span>{o.label}</span>{value===o.value&&<Check size={15} aria-hidden="true"/>}</button>)}</div>}
 </div>;
}
export function NintendoCartridgeShelf({game,games,preferences,onSelect}:{game:NintendoGame;games:readonly NintendoGame[];preferences:CartridgePreferences;onSelect?:(id:string)=>void}){
 const host=useRef<HTMLDivElement>(null),engine=useRef<ReturnType<typeof import('../cartridge/shelf.js')['mountCartridgeShelf']>|null>(null),callback=useRef(onSelect);callback.current=onSelect;
 const {catalog}=useCatalog();
 const rows=useMemo<ShelfRow[]>(()=>games.map(g=>{const choice=preferences[g.id],kind=resolveCartridgeDisplayKind(g,preferences),match=matchCartridgeCatalog(catalog,g),code=resolveCatalogCode(match,choice),art=nintendoRegionalArtwork(g,choice);return {id:g.id,name:g.name,kind,code,region:choice?.region,quickArtwork:[...new Set([art?.square,art?.large,g.cachedImage,g.cachedImageLarge,g.image].filter((u):u is string=>!!u))],artwork:[...new Set([art?.large,art?.square,g.cachedImageLarge,g.cachedImage,g.image].filter((u):u is string=>!!u))]};}),[games,preferences,catalog]);
 const latest=useRef({rows,id:game.id});latest.current={rows,id:game.id};const [failed,setFailed]=useState(false);
 useLayoutEffect(()=>{try{if(host.current)engine.current=mountCartridgeShelf(host.current,latest.current.rows,latest.current.id,id=>callback.current?.(id),import.meta.env.BASE_URL+'cartridge-models/');}catch{setFailed(true);}return()=>{engine.current?.destroy();engine.current=null;};},[]);
 useLayoutEffect(()=>{engine.current?.update(rows,game.id);},[rows,game.id]);
 if(failed)return <GameCover game={game} wide/>;
 return <div ref={host} className="detail-cover cartridge-gallery" data-testid="nintendo-cartridge-gallery" aria-label="Switch 卡带陈列架"/>;
}
export function CartridgeManager({actionRef,games,hiddenIds,preferences,onSave,onClose,loading,syncError}:{actionRef?:(node:HTMLDivElement|null)=>void;games:readonly NintendoGame[];hiddenIds:readonly string[];preferences:CartridgePreferences;onSave:(id:string,kind:CartridgeKind,selection?:CartridgeSelection)=>Promise<void>;onClose:()=>void;loading:boolean;syncError:string}){
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[saving,setSaving]=useState(''),[error,setError]=useState('');
 const {catalog,status:catalogStatus}=useCatalog();
 const confirmed=games.filter(g=>(preferences[g.id]?.kind??'unknown')!=='unknown').length;
 const visible=games.filter(g=>g.name.toLowerCase().includes(query.trim().toLowerCase())&&(filter==='all'||(filter==='unknown'?(preferences[g.id]?.kind??'unknown')==='unknown':(preferences[g.id]?.kind??'unknown')!=='unknown')));
 async function save(id:string,kind:CartridgeKind,selection:CartridgeSelection={}){setSaving(id);setError('');try{await onSave(id,kind,selection);}catch(e){setError((e as Error).message);}finally{setSaving('');}}
 return <Modal title="卡带版本管理" onClose={onClose} className="mobile-sheet cartridge-manager"><h2 className="mobile-sheet-body-title">卡带版本管理</h2><div className="platform-sub-actions" ref={actionRef}/>
 <div className="cartridge-manager-summary"><span>{confirmed} / {games.length} 已确认</span><span role="status">{loading?'正在读取…':saving?'保存中…':''}</span></div>
 <div className="cartridge-manager-tools"><input type="search" placeholder="搜索游戏" aria-label="搜索 Switch 游戏" value={query} onChange={e=>setQuery(e.target.value)}/><ThemedChoice label="版本确认状态" value={filter} onChange={setFilter} options={[{value:'all',label:'全部'},{value:'unknown',label:'待确认'},{value:'confirmed',label:'已确认'}]}/></div>
 {(error||syncError)&&<p className="inline-error" role="alert">{error||syncError}</p>}
 {catalogStatus==='unavailable'&&<p className="inline-error" role="status">编号数据库暂不可用，目前只提供数字版选项，实体卡选项将在数据库恢复后开放。</p>}
 {groupNintendoCartridges(visible,hiddenIds).filter(group=>group.games.length>0).map(group=><section className="cartridge-manager-group" data-visibility={group.id} key={group.id} aria-label={group.label}><h3>{group.label}<span>{group.games.length}</span></h3>{group.games.map(g=>{const choice=preferences[g.id],kind=choice?.kind??'unknown',match=matchCartridgeCatalog(catalog,g),kindOptions=availableCartridgeKinds(catalog?match:undefined),physical=kind.startsWith('physical'),physicalAvailable=physical&&kindOptions.includes(kind as Exclude<CartridgeKind,'unknown'>),edition=physicalAvailable?editionFor(match,kind):undefined,regions=availableCartridgeRegions(edition),selectedRegion=choice?.region&&regions.includes(choice.region)?choice.region:undefined,codes=regionCodes(edition,selectedRegion),code=resolveCatalogCode(match,choice?{...choice,region:selectedRegion}:undefined);
 const codeHint=physical?(catalogStatus==='loading'?'编号库加载中…':catalogStatus==='unavailable'?'编号库不可用，暂时无法确认实体卡编号':!match?'数据库暂未匹配到该游戏':!editionFor(match,kind)&&kind==='physical2'&&match?.editions['1']?'该游戏仅收录 NS1 实体卡':!editionFor(match,kind)?'该游戏没有已收录的该世代实体卡':!physicalAvailable?'暂无已验证卡号的实体版本':choice?.region&&!selectedRegion?'该地区暂无可用卡号':selectedRegion&&codes.length>1&&!choice?.code?'该地区有多个编号，请选择具体编号':''):'';
 const kindDisplay=kind==='unknown'?'待确认':physical&&!physicalAvailable?(catalogStatus==='loading'?'正在读取编号库…':catalogStatus==='unavailable'?cartridgeLabels[kind]+'（编号库不可用）':cartridgeLabels[kind]+'（暂无可用版本）'):cartridgeLabels[kind];
 return <div className="cartridge-manager-row" key={g.id}><span className="cartridge-manage-art"><GameCover game={withNintendoArtworkChoice(g,choice)}/></span><div className="cartridge-manager-name">{g.name}{group.id==='hidden'&&<> <HiddenGameMark/></>}{physical&&code&&<small className="cartridge-resolved-code">{code}</small>}{codeHint&&<small className="cartridge-code-hint">{codeHint}</small>}</div><div className="cartridge-manager-choices"><ThemedChoice label={g.name+' 版本'} value={kind} displayValue={kindDisplay} disabled={loading||!!saving||catalogStatus==='loading'} onChange={v=>{const next=v as CartridgeKind,available=availableCartridgeRegions(editionFor(match,next));void save(g.id,next,{region:available.length===1?available[0]:null,code:null});}} options={kindOptions.map(k=>({value:k,label:cartridgeLabels[k]}))}/>
 {physicalAvailable&&<ThemedChoice label={g.name+' 发行地区'} value={selectedRegion||''} disabled={loading||!!saving} onChange={v=>void save(g.id,kind,{region:v as CartridgeRegion||null,code:null})} displayValue="选择地区" options={regions.map(r=>({value:r,label:cartridgeRegionLabels[r]}))}/>}
 {physicalAvailable&&selectedRegion&&codes.length>1&&<ThemedChoice label={g.name+' 卡带编号'} value={choice?.code&&codes.includes(choice.code)?choice.code:''} disabled={loading||!!saving} onChange={v=>void save(g.id,kind,{region:selectedRegion,code:v||null})} displayValue="选择编号" options={codes.map(c=>({value:c,label:c}))}/>}</div></div>;})}</section>)}
 {!visible.length&&<p className="small-empty">没有匹配的游戏</p>}</Modal>;
}

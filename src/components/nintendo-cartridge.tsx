import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {NintendoGame} from '../nintendo';
import {CARTRIDGE_KINDS,cartridgeLabels,resolveCartridgeDisplayKind,type CartridgeKind,type CartridgePreferences} from '../cartridge-preferences';
import {GameCover,Modal} from './game';
import type {ShelfRow} from '../cartridge/shelf.js';
import '../cartridge/cartridge.css';

export function NintendoCartridgeShelf({game,games,preferences,onSelect}:{game:NintendoGame;games:readonly NintendoGame[];preferences:CartridgePreferences;onSelect?:(id:string)=>void}){
 const host=useRef<HTMLDivElement>(null),engine=useRef<ReturnType<typeof import('../cartridge/shelf.js')['mountCartridgeShelf']>|null>(null),callback=useRef(onSelect);callback.current=onSelect;
 const rows=useMemo<ShelfRow[]>(()=>games.map(g=>({id:g.id,name:g.name,kind:resolveCartridgeDisplayKind(g,preferences),artwork:[...new Set([g.cachedImageLarge,g.cachedImage,g.image,g.cachedDetailImage,g.detailImage].filter((u):u is string=>!!u))]})),[games,preferences]);
 const latest=useRef({rows,id:game.id});latest.current={rows,id:game.id};const [failed,setFailed]=useState(false);
 useEffect(()=>{let alive=true;void import('../cartridge/shelf.js').then(({mountCartridgeShelf})=>{if(!alive||!host.current)return;engine.current=mountCartridgeShelf(host.current,latest.current.rows,latest.current.id,id=>callback.current?.(id),import.meta.env.BASE_URL+'cartridge-models/');}).catch(()=>{if(alive)setFailed(true);});return()=>{alive=false;engine.current?.destroy();engine.current=null;};},[]);
 useLayoutEffect(()=>{engine.current?.update(rows,game.id);},[rows,game.id]);
 if(failed)return <GameCover game={game} wide/>;
 return <div ref={host} className="detail-cover cartridge-gallery" data-testid="nintendo-cartridge-gallery" aria-label="Switch 卡带陈列架"/>;
}
export function CartridgeManager({games,preferences,onSave,onClose,loading,syncError}:{games:readonly NintendoGame[];preferences:CartridgePreferences;onSave:(id:string,kind:CartridgeKind)=>Promise<void>;onClose:()=>void;loading:boolean;syncError:string}){
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[saving,setSaving]=useState(''),[error,setError]=useState('');
 const confirmed=games.filter(g=>(preferences[g.id]?.kind??'unknown')!=='unknown').length;
 const visible=games.filter(g=>g.name.toLowerCase().includes(query.trim().toLowerCase())&&(filter==='all'||(filter==='unknown'?(preferences[g.id]?.kind??'unknown')==='unknown':(preferences[g.id]?.kind??'unknown')!=='unknown')));
 async function save(id:string,kind:CartridgeKind){setSaving(id);setError('');try{await onSave(id,kind);}catch(e){setError((e as Error).message);}finally{setSaving('');}}
 return <Modal title="卡带版本管理" onClose={onClose} className="cartridge-manager"><h2>卡带版本管理</h2>
 <div className="cartridge-manager-summary"><span>{confirmed} / {games.length} 已确认</span><span role="status">{loading?'正在读取…':saving?'保存中…':''}</span></div>
 <div className="cartridge-manager-tools"><input type="search" placeholder="搜索游戏" aria-label="搜索 Switch 游戏" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="版本确认状态" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">全部</option><option value="unknown">待确认</option><option value="confirmed">已确认</option></select></div>
 {(error||syncError)&&<p className="inline-error" role="alert">{error||syncError}</p>}
 {visible.map((g,i)=><div className="cartridge-manager-row" key={g.id}><span className="cartridge-manage-art"><GameCover game={g}/></span><label htmlFor={'cartridge-choice-'+i}>{g.name}</label><select id={'cartridge-choice-'+i} aria-label={g.name+' 版本'} value={preferences[g.id]?.kind??'unknown'} disabled={loading||!!saving} onChange={e=>void save(g.id,e.target.value as CartridgeKind)}>{CARTRIDGE_KINDS.map(k=><option value={k} key={k}>{cartridgeLabels[k]}</option>)}</select></div>)}
 {!visible.length&&<p className="small-empty">没有匹配的游戏</p>}</Modal>;
}

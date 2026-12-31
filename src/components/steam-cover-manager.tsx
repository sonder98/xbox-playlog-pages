import './steam-visibility.css';
import {useMemo,useState} from 'react';
import {Gamepad2} from 'lucide-react';
import {Modal} from './game';
import {HiddenGameMark} from './hidden-game-mark';
import type {SteamArchiveGame,SteamCoverChoices,SteamLibrary} from '../steam';
import {steamArtSource,steamCoverCandidates,steamSelectedCover} from '../steam';
import type {SteamCoverSyncStatus} from '../use-steam-cover-preferences.ts';

function CoverManagementRow({row,choices,hidden,onChoose}:{row:SteamArchiveGame;choices:SteamCoverChoices;hidden:boolean;onChoose:(id:number|null)=>void}){
 const candidates=steamCoverCandidates(row),selected=steamSelectedCover(row,choices);
 const selectedId=selected?.gridId,own=row.composed??[],total=candidates.length+own.length;
 return <article className="steam-cover-management-row" data-managed-game-id={row.appid}>
  <div className="steam-cover-management-game">
   {selected?<img className="steam-cover-current" src={steamArtSource(selected,import.meta.env.BASE_URL)} alt="" loading="lazy" decoding="async"/>:<span className="steam-cover-current steam-cover-empty"><Gamepad2 size={22}/></span>}
   <div><h3>{row.name}{hidden&&<> <HiddenGameMark/></>}</h3></div>
  </div>
  {total>0?<div style={{minWidth:0}}>
  {candidates.length>0&&<><div className="steam-cover-management-options" role="group" aria-label={row.name+' 封面候选'}>
   {candidates.map((candidate,index)=><button type="button" key={candidate.gridId} className="steam-cover-management-option" aria-label={'TOP '+(index+1)} aria-pressed={selectedId===candidate.gridId} onClick={()=>onChoose(candidate.gridId!)}><img src={steamArtSource(candidate,import.meta.env.BASE_URL)} alt="" loading="lazy" decoding="async"/><span>{index+1}</span></button>)}
  </div></>}
  {own.length>0&&<>
  <div className="steam-cover-management-options" role="group" aria-label={row.name+' 自动合成'}>
   {own.map(item=><button type="button" key={item.gridId} className="steam-cover-management-option" aria-label={'自动合成 '+item.tier} aria-pressed={selectedId===item.gridId} onClick={()=>onChoose(item.gridId!)}>
    <img src={steamArtSource(item,import.meta.env.BASE_URL)} alt="" loading="lazy" decoding="async"/><span>{item.tier}</span>
   </button>)}
  </div></>}
  </div>:<span className="steam-cover-fallback-note">暂无候选</span>}
  {choices[String(row.appid)]!=null&&choices[String(row.appid)]!==candidates[0]?.gridId&&<button type="button" className="steam-cover-reset" onClick={()=>onChoose(null)}>恢复默认</button>}
 </article>;
}
export function SteamCoverManager({actionRef,library,choices,hiddenIds,syncStatus,syncError,onChoose,onClose}:{actionRef?:(node:HTMLDivElement|null)=>void;library:SteamLibrary;choices:SteamCoverChoices;hiddenIds:ReadonlySet<string>;syncStatus:SteamCoverSyncStatus;syncError:string;onChoose:(appid:number,gridId:number|null)=>void;onClose:()=>void}){
 const [query,setQuery]=useState('');
 const [filter,setFilter]=useState('全部');
 const games=useMemo(()=>{const needle=query.trim().toLowerCase();return library.archive.games.filter(game=>(filter==='全部'||hiddenIds.has('steam:'+game.appid)===(filter==='已隐藏'))&&(!needle||game.name.toLowerCase().includes(needle))).sort((a,b)=>a.name.localeCompare(b.name));},[library,query,hiddenIds,filter]);
 return <Modal title="Steam 封面管理" className="mobile-sheet steam-cover-manager" onClose={onClose}>
  <div className="steam-management-heading"><div><h2 className="mobile-sheet-body-title">游戏封面管理</h2><div className="platform-sub-actions" ref={actionRef}/>{syncStatus==='offline'&&<p role="alert" title={syncError} className="steam-cover-sync-status is-error">同步失败，已保留在本机</p>}{syncStatus==='local'&&<p>仅本机保存</p>}</div><label className="steam-management-search"><input aria-label="搜索游戏" type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="搜索游戏"/></label></div>
  <div className="steam-visibility" role="group" aria-label="游戏可见性">
   {['全部','未隐藏','已隐藏'].map(value=><button type="button" key={value} aria-pressed={filter===value} onClick={()=>setFilter(value)}>{value}</button>)}
   <span role="status">{games.length?games.length+' 款':'暂无游戏'}</span>
  </div>
  <div className="steam-cover-management-list">{games.map(row=><CoverManagementRow key={row.appid} row={row} choices={choices} hidden={hiddenIds.has('steam:'+row.appid)} onChoose={id=>onChoose(row.appid,id)}/>)}</div>
 </Modal>;
}

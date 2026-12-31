import {useMemo,useState} from 'react';
import {Gamepad2} from 'lucide-react';
import {Modal} from './game';
import {HiddenGameMark} from './hidden-game-mark';
import type {SteamArchiveGame,SteamCoverChoices,SteamLibrary} from '../steam';
import {steamArtSource,steamCoverCandidates,steamCoverSourceLabel,steamSelectedCover} from '../steam';
import type {SteamCoverSyncStatus} from '../use-steam-cover-preferences.ts';

function CoverManagementRow({row,choices,hidden,onChoose}:{row:SteamArchiveGame;choices:SteamCoverChoices;hidden:boolean;onChoose:(id:number|null)=>void}){
 const candidates=steamCoverCandidates(row),selected=steamSelectedCover(row,choices);
 const selectedId=selected?.gridId,own=row.composed??[],total=candidates.length+own.length;
 return <article className="steam-cover-management-row" data-managed-game-id={row.appid}>
  <div className="steam-cover-management-game">
   {selected?<img className="steam-cover-current" src={steamArtSource(selected,import.meta.env.BASE_URL)} alt="" loading="lazy" decoding="async"/>:<span className="steam-cover-current steam-cover-empty"><Gamepad2 size={22}/></span>}
   <div><h3>{row.name}{hidden&&<> <HiddenGameMark/></>}</h3><p>{steamCoverSourceLabel(row,choices)}{total?' · '+total+' 张候选':''}</p></div>
  </div>
  {total>0?<div style={{minWidth:0}}>
  {candidates.length>0&&<><div className="cover-source-title">SteamGridDB</div><div className="steam-cover-management-options" role="group" aria-label={row.name+' 封面候选'}>
   {candidates.map((candidate,index)=><button type="button" key={candidate.gridId} className="steam-cover-management-option" aria-label={'TOP '+(index+1)} aria-pressed={selectedId===candidate.gridId} onClick={()=>onChoose(candidate.gridId!)}><img src={steamArtSource(candidate,import.meta.env.BASE_URL)} alt="" loading="lazy" decoding="async"/><span>TOP {index+1}</span></button>)}
  </div></>}
  {own.length>0&&<><div className="cover-source-title">自动合成</div>
  <div className="steam-cover-management-options" role="group" aria-label={row.name+' 自动合成'}>
   {own.map(item=><button type="button" key={item.gridId} className="steam-cover-management-option" aria-label={'自动合成 '+item.tier} aria-pressed={selectedId===item.gridId} onClick={()=>onChoose(item.gridId!)}>
    <img src={steamArtSource(item,import.meta.env.BASE_URL)} alt="" loading="lazy" decoding="async"/><span>{item.tier}</span>
   </button>)}
  </div></>}
  </div>:<span className="steam-cover-fallback-note">暂无候选封面</span>}
  {choices[String(row.appid)]!=null&&choices[String(row.appid)]!==candidates[0]?.gridId&&<button type="button" className="steam-cover-reset" onClick={()=>onChoose(null)}>恢复推荐</button>}
 </article>;
}
export function SteamCoverManager({library,choices,hiddenIds,syncStatus,syncError,onChoose,onClose}:{library:SteamLibrary;choices:SteamCoverChoices;hiddenIds:ReadonlySet<string>;syncStatus:SteamCoverSyncStatus;syncError:string;onChoose:(appid:number,gridId:number|null)=>void;onClose:()=>void}){
 const [query,setQuery]=useState('');
 const games=useMemo(()=>{const needle=query.trim().toLowerCase();return library.archive.games.filter(game=>!needle||game.name.toLowerCase().includes(needle)).sort((a,b)=>a.name.localeCompare(b.name));},[library,query]);
 const available=library.archive.games.filter(game=>steamCoverCandidates(game).length>0||game.composed?.length).length;
 return <Modal title="Steam 封面管理" className="mobile-sheet steam-cover-manager" onClose={onClose}>
  <div className="steam-management-heading"><div><h2 className="mobile-sheet-body-title">游戏封面管理</h2><p className="steam-cover-description-desktop">点击即可更换游戏库封面。</p><p className="steam-cover-description-mobile">点击即可更换封面（自动云端同步）</p>{syncStatus!=='idle'&&<p className={'steam-cover-sync-status'+(syncStatus==='offline'?' is-error':'')} role={syncStatus==='offline'?'alert':'status'}>{syncStatus==='loading'?'正在读取其他设备的封面选择…':syncStatus==='saving'?'正在同步封面选择…':syncStatus==='synced'?'已保存到云端，其他设备打开后会自动读取。':syncStatus==='local'?'当前环境仅保存本地设置。':syncError||'云端同步暂不可用，本机选择已保留。'}</p>}</div><label className="steam-management-search"><span>搜索游戏</span><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="输入游戏名称"/></label></div>
  <div className="steam-management-count" role="status">显示 {games.length} / {library.archive.games.length} 款游戏 · {available} 款可更换</div>
  <div className="steam-cover-management-list">{games.map(row=><CoverManagementRow key={row.appid} row={row} choices={choices} hidden={hiddenIds.has('steam:'+row.appid)} onChoose={id=>onChoose(row.appid,id)}/>)}</div>
 </Modal>;
}

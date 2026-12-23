import {useMemo,useState} from 'react';
import {ChevronRight,Gamepad2,Images} from 'lucide-react';
import {Modal} from './game';
import type {SteamArchiveGame,SteamCoverChoices,SteamLibrary} from '../steam';
import {steamArtSource,steamCoverCandidates,steamCoverSourceLabel,steamSelectedCover} from '../steam';

function CoverManagementRow({row,library,choices,onChoose}:{row:SteamArchiveGame;library:SteamLibrary;choices:SteamCoverChoices;onChoose:(id:number|null)=>void}){
 const candidates=steamCoverCandidates(row),selected=steamSelectedCover(row,choices);
 const selectedId=candidates.find(candidate=>candidate.gridId===choices[String(row.appid)])?.gridId??candidates[0]?.gridId;
 return <article className="steam-cover-management-row" data-managed-game-id={row.appid}>
  <div className="steam-cover-management-game">
   {selected?<img className="steam-cover-current" src={steamArtSource(selected,import.meta.env.BASE_URL)} alt="" loading="lazy" decoding="async"/>:<span className="steam-cover-current steam-cover-empty"><Gamepad2 size={22}/></span>}
   <div><h3>{row.name}</h3><p>{steamCoverSourceLabel(row,choices)}{candidates.length?' · '+candidates.length+' 张候选':''}</p></div>
  </div>
  {candidates.length>0?<div className="steam-cover-management-options" role="group" aria-label={row.name+' 封面候选'}>
   {candidates.map((candidate,index)=><button type="button" key={candidate.gridId} className="steam-cover-management-option" aria-label={'TOP '+(index+1)} aria-pressed={selectedId===candidate.gridId} onClick={()=>onChoose(candidate.gridId!)}><img src={steamArtSource(candidate,import.meta.env.BASE_URL)} alt="" loading="lazy" decoding="async"/><span>TOP {index+1}</span></button>)}
  </div>:<span className="steam-cover-fallback-note">当前已按官方素材顺序自动兜底，无可选的 SteamGridDB 封面。</span>}
  {candidates.length>0&&selectedId!==candidates[0]?.gridId&&<button type="button" className="steam-cover-reset" onClick={()=>onChoose(null)}>恢复推荐</button>}
 </article>;
}
export function SteamCoverManager({library,choices,onChoose,onClose}:{library:SteamLibrary;choices:SteamCoverChoices;onChoose:(appid:number,gridId:number|null)=>void;onClose:()=>void}){
 const [query,setQuery]=useState('');
 const games=useMemo(()=>{const needle=query.trim().toLowerCase();return library.archive.games.filter(game=>!needle||game.name.toLowerCase().includes(needle)).sort((a,b)=>a.name.localeCompare(b.name));},[library,query]);
 const available=library.archive.games.filter(game=>steamCoverCandidates(game).length>0).length;
 return <Modal title="Steam 封面管理" className="steam-cover-manager" onClose={onClose}>
  <div className="steam-management-heading"><div><h2>游戏封面管理</h2><p>每款游戏最多保留 5 张候选，点击即可更换游戏库与详情页封面。</p></div><label className="steam-management-search"><span>搜索游戏</span><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="输入游戏名称"/></label></div>
  <div className="steam-management-count" role="status">显示 {games.length} / {library.archive.games.length} 款游戏 · {available} 款可更换</div>
  <div className="steam-cover-management-list">{games.map(row=><CoverManagementRow key={row.appid} row={row} library={library} choices={choices} onChoose={id=>onChoose(row.appid,id)}/>)}</div>
 </Modal>;
}

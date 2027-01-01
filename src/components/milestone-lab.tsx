import {useMemo,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,ArrowUpRight,Sparkle} from 'lucide-react';
import type {Game} from '../data';
import type {OverviewPlatform} from '../platform-overview';
import {milestones,day,platformOf,type Milestone} from '../milestones';
import {coverArtwork} from '../cover-artwork';
import './milestone-lab.css';

const names={all:'全部',xbox:'Xbox',nintendo:'Switch',playstation:'PS',steam:'Steam'};
type Scope=OverviewPlatform|'all';
function Art({game}:{game:Game}){
 const [idx,set]=useState(0);
 const src=coverArtwork(game,false,import.meta.env.BASE_URL).candidates[idx];
 return src?<img src={src} alt="" loading="lazy" onError={()=>set(idx+1)}/>:<Sparkle/>;
}
export default function MilestoneLab({games,focus,onGame}:{games:Game[];focus:OverviewPlatform|null;onGame:(id:string)=>void}){
 const dialog=useRef<HTMLDialogElement>(null),rail=useRef<HTMLDivElement>(null),body=useRef<HTMLDivElement>(null);
 const [scope,setScope]=useState<Scope>(focus||'all'),[index,setIndex]=useState(0);
 const cards=useMemo(()=>milestones(games,focus),[games,focus]);
 const list=useMemo(()=>scope===(focus||'all')?cards:milestones(games,scope==='all'?null:scope),[cards,games,scope,focus]);
 const current=Math.min(index,Math.max(cards.length-1,0));
 function shift(delta:number){
  const r=rail.current;if(r)r.scrollTo({left:(current+delta)*r.clientWidth,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 }
 function open(selected=0){setScope(focus||'all');dialog.current?.showModal();requestAnimationFrame(()=>{if(selected)body.current?.querySelectorAll("button")[selected]?.scrollIntoView({block:"center"});else body.current?.scrollTo(0,0);});}
 const key=(m:Milestone)=>m.game.id+m.title+m.at;
 return <div className="ml" onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
  <div className="ml-head">
   <button onClick={()=>open()}><Sparkle size={15} fill="currentColor"/>生涯里程碑 <ArrowUpRight size={15}/></button>
   {cards.length>1&&<div><button aria-label="上一条" disabled={!current} onClick={()=>shift(-1)}><ChevronLeft size={14}/></button>{current+1} / {cards.length}<button aria-label="下一条" disabled={current>=cards.length-1} onClick={()=>shift(1)}><ChevronRight size={14}/></button></div>}
  </div>
  <div className="ml-rail" ref={rail} onScroll={e=>{const r=e.currentTarget;if(r.clientWidth)setIndex(Math.max(0,Math.round(r.scrollLeft/r.clientWidth)));}}>
   {cards.map((m,i)=><button className="ml-row" key={key(m)} tabIndex={current===i?0:-1} onClick={()=>open(i)}>
    <Art game={m.game}/><span><b>{m.title}</b><small>{m.game.name}</small></span><time>{day(m.at)}</time>
   </button>)}
  </div>
  {!cards.length&&<small>暂无可确认日期的里程碑</small>}
  <dialog ref={dialog} className="ml-dialog" aria-label="生涯里程碑">
   <header><button aria-label="返回星盘" onClick={()=>dialog.current?.close()}><ChevronLeft/></button><strong>生涯里程碑</strong></header>
   <nav>{(Object.keys(names) as Scope[]).map(s=><button key={s} aria-pressed={s===scope} onClick={()=>{setScope(s);body.current?.scrollTo(0,0);}}>{names[s]}</button>)}</nav>
   <div className="ml-body" ref={body}>
    {list.map((m,i)=>{const date=day(m.at);return <div key={key(m)}>
     {(!i||day(list[i-1].at).slice(0,4)!==date.slice(0,4))&&<h3>{date.slice(0,4)}</h3>}
     <button className="ml-row" onClick={()=>{dialog.current?.close();onGame(m.game.id);}}>
      <Art game={m.game}/><span><time>{date.slice(5)}　·　{names[platformOf(m.game)]}</time><b>{m.title}</b><small>{m.game.name}</small>{m.detail!==names[platformOf(m.game)]&&<small>{m.detail}</small>}</span><ChevronRight size={16}/>
     </button></div>})}
    {!list.length&&<p>暂无可确认日期的里程碑</p>}
    <p>仅统计当前展示且日期明确的记录，隐藏游戏或切换平台会改变累计节点。</p>
   </div>
  </dialog>
 </div>;
}

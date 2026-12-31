import {useEffect,useState} from 'react';
import {Modal} from './game';
import type {SteamLibrary} from '../steam';
import {loadFrameLab} from '../vault';
import './cover-lab.css';
import './frame-lab.css';

type Pair={before:string;hash:string;lang:string;pos:string;dimming:number};
const order=[1329410,1257290,1332010,4115450,2379780];
const rank=(id:number)=>order.includes(id)?order.indexOf(id):order.length;
const label=(p:Pair)=>(p.lang==='english'?'英':'中')+' · '+({bottom:'居下',left:'左上',right:'右上',top:'居上'} as Record<string,string>)[p.pos];

function Comparison({name,pairs,zoom}:{name:string;pairs:Pair[];zoom:(url:string)=>void}){
 const [index,select]=useState(0);
 const item=pairs[index];
 return <article>
  <h3>{name}</h3>
  <div className="frame-pair">
   {[item.before,item.hash].map((hash,i)=>{
    const url=import.meta.env.BASE_URL+(i?'frame-lab/':'composed/')+hash+'.webp';
    return <button key={i} type="button" onClick={()=>zoom(url)}><img src={url} alt={name} loading="lazy" decoding="async"/>
     {i?'新版 · '+(item.dimming?'局部 '+item.dimming+'%':'无遮罩'):'现版 · 渐变 64%'}
    </button>;
   })}
  </div>
  <div className="frame-positions" role="group" aria-label={name+' 标题位置'}>
   {pairs.map((pair,i)=><button type="button" key={pair.lang+pair.pos} aria-pressed={i===index} onClick={()=>select(i)}>{label(pair)}</button>)}
  </div>
 </article>;
}
export default function FrameLab({library,onClose}:{library:SteamLibrary;onClose:()=>void}){
 const [rows,setRows]=useState<Record<string,Pair[]>>({});
 const [keyword,search]=useState('');
 const [zoom,show]=useState('');
 const [status,setStatus]=useState('正在读取对比图…');
 useEffect(()=>{
  let active=true;
  loadFrameLab().then(data=>{if(active){setRows(data.rows);setStatus('')}}).catch(()=>{if(active)setStatus('对比图加载失败，请刷新重试')});
  return ()=>{active=false};
 },[]);
 const games=library.archive.games.filter(g=>rows[g.appid]?.length&&
  (g.name+(g.appid===1329410?'雀魂':g.appid===1257290?'莱莎':g.appid===4115450?'影之刃零':'')).toLowerCase().includes(keyword.trim().toLowerCase()))
  .sort((a,b)=>rank(a.appid)-rank(b.appid)||a.name.localeCompare(b.name));
 return <Modal title="Steam 封面实验室" className="mobile-sheet steam-cover-manager" onClose={zoom?()=>show(''):onClose}>
  <div className="cover-study frame-study">
   <h2>封面取景对比</h2>
   <p>{status||games.length+' 款游戏 · 仅预览，不更改当前封面'}</p>
   <input type="search" aria-label="搜索游戏" placeholder="搜索游戏" value={keyword} onChange={e=>search(e.target.value)}/>
   {games.map(g=><Comparison key={g.appid} name={g.name} pairs={rows[g.appid]} zoom={show}/>)}
   {zoom&&<button type="button" className="study-zoom" aria-label="关闭大图" onClick={()=>show('')}><img src={zoom} alt="封面大图"/></button>}
  </div>
 </Modal>
}

import {useState,useEffect} from 'react';
import './cover-lab.css';
import {Modal} from './game';
import {steamArtSource,steamCoverCandidates,type SteamLibrary} from '../steam';
import {loadSteamPreview} from '../vault';
type Pick={hash:string;lang:string;pos:string};
export default function CoverLab({library,onClose}:{library:SteamLibrary;onClose:()=>void}){
 const [rows,setRows]=useState<Record<string,Pick[]>>({});
 const [status,setStatus]=useState('正在读取合成预览…');
 const [keyword,search]=useState('');
 const [zoom,show]=useState('');
 useEffect(()=>{let active=true;loadSteamPreview().then(data=>{if(active){setRows(data.rows);setStatus('')}}).catch(()=>{if(active)setStatus('预览加载失败，请刷新重试')});return ()=>{active=false}},[]);
 const games=library.archive.games.map(g=>({g,grid:steamCoverCandidates(g),own:rows[g.appid]||[]}));
 const rank=(x:typeof games[number])=>x.g.appid===4115450?-1:x.own.length?(x.grid.length?1:0):2;
 return <Modal title="Steam 封面实验室" className="mobile-sheet steam-cover-manager" onClose={zoom?()=>show(''):onClose}>
 <div className="cover-study">
 <h2>Steam 封面实验室</h2>
 <p>{status||('共 '+games.length+' 款 · 自动合成 '+games.filter(x=>x.own.length).length+' 款 · 仅预览')}</p>
 <input type="search" aria-label="搜索游戏" placeholder="搜索游戏" value={keyword} onChange={e=>search(e.target.value)}/>
 {games.filter(({g})=>g.name.toLowerCase().includes(keyword.trim().toLowerCase())).sort((a,b)=>rank(a)-rank(b)).map(({g,grid,own})=>
 <article key={g.appid}><h3>{g.name}</h3>
 {[{label:'SteamGridDB',list:grid.map((x,i)=>({url:steamArtSource(x,import.meta.env.BASE_URL),title:'TOP '+(i+1)}))},
 {label:'自动合成',list:own.map(x=>({url:import.meta.env.BASE_URL+'composed/'+x.hash+'.webp',title:(x.lang==='english'?'英':'中')+' · '+(x.pos==='bottom'?'居下':x.pos==='top'?'居上':x.pos==='left'?'左上':'右上')}))}].map(({label,list})=>
 <div key={label}><p>{label}{!list.length&&'　—　暂无候选'}</p><div className="study-grid">{list.map(({url,title},i)=><button type="button" key={i} onClick={()=>show(url)}><img src={url} alt="" loading="lazy" decoding="async"/>{title}</button>)}</div></div>)}
 </article>)}
 {zoom&&<button className="study-zoom" aria-label="关闭大图" onClick={()=>show('')}><img src={zoom} alt="方形封面预览"/></button>}
 </div></Modal>
}
import {useEffect,useMemo,useState} from 'react';
import type {Game,Achievement} from '../data';
import {Modal} from './game';
import {achievementWallTileStyle} from '../achievement-wall';
import {constrainedWallLayout} from '../wall-size-lab';
import {achievementRarityTier} from '../rare-achievements';
import './crop-v4.css';

const base=import.meta.env.BASE_URL;
const url=(key:string)=>base+'assets/crop-v4/'+key+'.webp';
const focus=[/stardew|星露谷/i,/octopath.*(ii|2)|歧路旅人.*2/i,/assassin.*odyssey|刺客信条.*奥德赛/i,/assassin.*mirage|刺客信条.*幻景/i,/richman\s*11|大富翁\s*11/i,/hades\s*(ii|2)|哈迪斯\s*2/i];
const rank=(g:Game)=>focus.findIndex(re=>re.test(g.name))<0?6:focus.findIndex(re=>re.test(g.name));
type Box={left:number;top:number;side:number;ring:number;heat:string;files:Record<string,string>};
type View={box?:Box;keys:Map<string,string>};
async function id(value:string){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return Array.from(new Uint8Array(digest,0,16),x=>x.toString(16).padStart(2,'0')).join('');
}
let catalog:Promise<Record<string,Box>>|undefined;
async function load(game:Game){
 const data=await(catalog??=fetch(base+'crop-v4.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error();return r.json()}));
 const keys=new Map<string,string>();
 await Promise.all((game.achievements||[]).map(async a=>{if(a.image)keys.set(a.id,await id(new URL(a.image).href))}));
 return {box:data[await id(game.id)],keys};
}
export default function AutoCrop({games,onClose}:{games:Game[];onClose:()=>void}){
 const list=useMemo(()=>games.filter(g=>g.achievements?.length).sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name)),[games]);
 const [pick,set]=useState('');
 const game=list.find(g=>g.id===pick)||list[0];
 return <Modal title="Xbox 自动裁剪实验室" className="auto-crop" onClose={onClose} toolbarContent={<strong>Xbox · 自动裁剪 V4</strong>}>
 {game?<><select aria-label="选择游戏" value={game.id} onChange={e=>set(e.target.value)}>{list.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select>
 <Preview game={game} key={game.id}/></>:'暂无成就'}</Modal>;
}
function Preview({game}:{game:Game}){
 const items=game.achievements!;
 const [view,set]=useState<View|null>(),[chosen,inspect]=useState(items[0]),[current,toggle]=useState(false);
 const layout=useMemo(()=>constrainedWallLayout(items,game.id+':all',items),[game.id,items]);
 useEffect(()=>{let live=true;load(game).then(v=>{if(live)set(v)}).catch(()=>{if(live)set(null)});return ()=>{live=false}},[game]);
 if(!view)return <p>{view===null?'预览加载失败，请稍后刷新':'正在读取全幅识别结果…'}</p>;
 const box=view.box;
 function art(a:Achievement,v4:boolean){
  const key=view?.keys.get(a.id);
  if(!key)return a.cachedImage||a.image;
  return v4&&box?.files[key]?url(box.files[key]):base+'assets/xbox-wall-v1/'+key+'.webp';
 }
 const changed=art(chosen,true)!==art(chosen,false);
 return <>
 <p>{!box?'未发现需要调整的区域，保留正式版':changed?'自动定位 · '+(box.ring?'检测到环形边缘':'集中变化区域')+' · '+(94/box.side).toFixed(2)+'×':'该图保留正式版'}</p>
 <div className="v4-pair">{[false,true].map(next=><figure key={String(next)}><img src={art(chosen,next)} alt={next?'自动裁剪':'正式版'}/><figcaption>{next?'V4 自动':'当前正式版'}</figcaption></figure>)}</div>
 <strong>{chosen.name}</strong>
 <details><summary>查看横图与识别范围</summary><div className="v4-pair">
 <figure><img src={chosen.cachedImage||chosen.image} alt="完整横图"/>{box&&<i style={{left:box.left/168*100+'%',top:box.top/94*100+'%',width:box.side/168*100+'%',height:box.side/94*100+'%'}}/>}</figure>
 {box&&<figure><img src={url(box.heat)} alt="差分热力图"/></figure>}</div></details>
 <nav>{[false,true].map(now=><button key={String(now)} aria-pressed={now===current} onClick={()=>toggle(now)}>{now?'正式版':'V4 自动'}</button>)}</nav>
 <div className="achievement-wall is-continuous" data-platform="xbox" style={{aspectRatio:layout.cols+' / '+layout.rows}}>
 {layout.tiles.map(tile=>{
  const a=tile.achievement;
  return <button key={a.id} aria-label={a.name} aria-pressed={a.id===chosen.id} className={'achievement-wall-tile'+(!a.unlocked?' is-locked':achievementRarityTier(a.rarity)!=='common'?' is-rare':'')} style={achievementWallTileStyle(tile,layout)} onClick={()=>inspect(a)}>
   <span className="achievement-wall-art"><img alt="" src={art(a,!current)} decoding="async" loading="lazy"/></span>
  </button>;
 })}
 </div></>;
}

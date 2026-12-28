import {useRef,useEffect,useMemo,useState} from 'react';
import type {Game,Achievement} from '../data';
import {Modal} from './game';
import {achievementWallTileStyle} from '../achievement-wall';
import {achievementRarityTier} from '../rare-achievements';
import {constrainedWallLayout} from '../wall-size-lab';
import {analyzeGroup,readArt,template,zoom} from '../crop-lab';
import './crop-lab.css';

const favorites=[/fantasy life|幻想生活/i,/final fantasy resonance|最终幻想/i,/monster hunter rise|怪物猎人崛起/i,/monster hunter stories 3|怪物猎人物语3/i,/ace combat 8|皇牌空战8/i,/baldur|博德之门/i,/onimusha|鬼武者/i];
function rank(g:Game){return favorites.findIndex(re=>re.test(g.name))<0?9:favorites.findIndex(re=>re.test(g.name))}
type Result={src:string;size:number|null;pixels?:Uint8ClampedArray};
function Heat({data}:{data:Uint8Array}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const ctx=ref.current?.getContext('2d');
  if(!ctx)return;
  const image=ctx.createImageData(96,96);
  data.forEach((v,i)=>{
   image.data.set([Math.min(255,v*3),Math.min(245,24+v),Math.max(24,68-v),255],i*4);
  });
  ctx.putImageData(image,0,0);
 },[data]);
 return <canvas ref={ref} width={96} height={96} aria-label="同组像素差分热力图"/>;
}
async function analyze(a:Achievement):Promise<Result>{
 const urls=[...new Set([a.cachedImage,a.image].filter((x):x is string=>!!x))];
 for(const src of urls){
  const img=new Image();
  if(/^https?:/i.test(src))img.crossOrigin='anonymous';
  img.src=src;
  try{await img.decode();const art=readArt(img);if(art)return {src,...art}}catch{continue}
 }
 return {src:urls.at(-1)||'',size:null};
}
const modes=['A 原版','B 80%','C 88%','手动'];
export default function CropLab({games,onClose}:{games:Game[];onClose:()=>void}){
 const list=useMemo(()=>games.filter(g=>g.achievements?.length).sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name)),[games]);
 const [id,choose]=useState('');
 const game=list.find(g=>g.id===id)||list[0];
 return <Modal title="Xbox 成就裁剪实验室" className="crop-lab" toolbarContent={<strong>Xbox · 成就裁剪实验室 V2</strong>} onClose={onClose}>
 {game?<><select aria-label="选择 Xbox 游戏" value={game.id} onChange={e=>choose(e.target.value)}>{list.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select>
 <Preview key={game.id} game={game}/></>:'暂无 Xbox 成就图片'}
 </Modal>
}
function Preview({game}:{game:Game}){
 const items=game.achievements!;
 const layout=useMemo(()=>constrainedWallLayout(items,game.id+':all',items),[items,game.id]);
 const [results,set]=useState(new Map<string,Result>());
 const [mode,pick]=useState(2),[manual,adjust]=useState(1.6),[color,toggle]=useState(false);
 const [selected,inspect]=useState(items[0]);
 useEffect(()=>{
  let active=true;
  const data=new Map<string,Result>();
  async function run(){
   for(let i=0;i<items.length&&active;i+=5){
    await Promise.all(items.slice(i,i+5).map(async a=>data.set(a.id,await analyze(a))));
    if(active)set(new Map(data));
    await new Promise(resolve=>setTimeout(resolve,12));
   }
  }
  void run();
  return ()=>{active=false};
 },[items]);
 const [debug,show]=useState(false);
 const values=items.map(a=>results.get(a.id)?.size??null);
 const ready=results.size===items.length;
 const group=ready?template(values):null;
 const detected=useMemo(()=>{
  const images=new Map<string,Uint8ClampedArray>();
  if(ready)results.forEach((v,id)=>{if(v.pixels)images.set(id,v.pixels)});
  return analyzeGroup(images);
 },[results,ready]);
 const finding=detected.get(selected.id);
 const target=mode===1 ? .80 : .88;
 const scale=(a:Achievement)=>mode===0?1:mode===3?manual:group?zoom(results.get(a.id)?.size??null,group,target):zoom(detected.get(a.id)?.size??null,detected.get(a.id)?.size??null,target);
 const source=(a:Achievement)=>results.get(a.id)?.src||a.cachedImage||a.image;
 const size=group?results.get(selected.id)?.size:finding?.size;
 const method=group&&size&&size<1?'纯色背景':group?'保留原图':finding?.method||'保留原图';
 const adjusted=items.filter(a=>scale(a)>1).length;
 const count=values.filter(x=>x===null).length;
 return <>
 <div className="crop-controls">
 <div className="crop-tabs">{modes.map((m,i)=><button key={m} aria-pressed={mode===i} onClick={()=>pick(i)}>{m}</button>)}</div>
 {mode===3&&<label>整组 {manual.toFixed(2)}× <input aria-label="手动放大倍率" type="range" min="1" max="2.5" step=".01" value={manual} onChange={e=>adjust(+e.target.value)}/></label>}
 <div>{!ready?'分析中 '+results.size+' / '+items.length:'已放大 '+adjusted+' / '+items.length+' · '+(group?'纯色背景':'多图分析')}{ready&&count>0?' · '+count+' 张无法读取':''}</div>
 <label><input type="checkbox" checked={debug} onChange={e=>show(e.target.checked)}/> 显示识别框与差分热力图</label>
 <label><input type="checkbox" checked={color} onChange={e=>toggle(e.target.checked)}/> 未解锁图标显示原色</label>
 </div>
 <div className="crop-compare">{[1,scale(selected)].map((v,i)=><div key={i}>{source(selected)&&<img alt="" src={source(selected)} style={{transform:'scale('+v+')'}}/>}{debug&&i===0&&size&&size<1?<i style={{inset:((1-size)*50)+'%'}}/>:null}</div>)}
 <section><b>{selected.name}</b><div>原版 → {scale(selected).toFixed(2)}×</div>{!ready?'分析中':!results.get(selected.id)?.pixels?'无法读取':method}{!!size&&size<1&&<div>主体约 {Math.round(size*100)}% · 单侧余量 {Math.round((1-size)*50)}%</div>}</section></div>
 {debug&&<div className="crop-debug">{finding?.heat?<><Heat data={finding.heat}/><span>同组 {finding.unique} 张不同样本<br/>亮色表示变化大，暗色表示背景相似。绿色框为估计主体范围。</span></>:<span>同组不同样本不足，无法生成差分图。</span>}</div>}
 <small>点选图标查看对比 · 仅本页预览</small>
 <div className="achievement-wall is-continuous" data-platform="xbox" style={{aspectRatio:layout.cols+' / '+layout.rows}}>
 {layout.tiles.map(tile=>{
  const a=tile.achievement;
  return <button key={a.id} aria-label={a.name} aria-pressed={a.id===selected.id} className={'achievement-wall-tile'+(!a.unlocked&&!color?' is-locked':'')+(a.unlocked&&achievementRarityTier(a.rarity)!=='common'?' is-rare':'')} style={achievementWallTileStyle(tile,layout)} onClick={()=>inspect(a)}>
   <span className="achievement-wall-art">{source(a)?<img alt="" src={source(a)} loading="lazy" style={{transform:'scale('+scale(a)+')'}}/>:'—'}</span>
  </button>
 })}
 </div></>
}

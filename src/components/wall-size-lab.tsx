import {useEffect,useMemo,useState} from 'react';
import type {Game,Achievement} from '../data.ts';
import {achievementWallTileStyle,createAchievementWallLayout,type AchievementWallLayout} from '../achievement-wall.ts';
import {constrainedWallLayout,wallReadability} from '../wall-size-lab.ts';
import {Modal} from './game';
import './stardew-wall-lab.css';

type Mode='current'|'bounded';
const preferred=/richman\s*11|大富翁\s*11|pragmata|虚实万象|resident evil requiem|生化危机.*安魂曲|stardew valley|星露谷|astro bot|death stranding|死亡搁浅|forza horizon [45]|地平线[45]/i;
const percent=(n:number)=>(n*100).toFixed(1)+'%';
function Art({a}:{a:Achievement}){
 const [attempt,setAttempt]=useState(0);
 const urls=[...new Set([a.cachedImage,a.image].filter((x):x is string=>!!x))];
 return urls[attempt]?<img src={urls[attempt]} alt="" loading="lazy" decoding="async" onError={()=>setAttempt(i=>i+1)}/>:<span>—</span>;
}
function measure(awards:Achievement[],id:string,mode:Mode){
 const start=performance.now();
 const layout=mode==='bounded'?constrainedWallLayout(awards,id):createAchievementWallLayout(awards,1,id,awards);
 const ms=performance.now()-start;
 return {layout,ms,metrics:wallReadability(layout)};
}
type Audit={id:string;name:string;count:number;ms:number;metrics:ReturnType<typeof wallReadability>};
function issue(a:Audit){
 const m=a.metrics;
 return !m.valid||!m.readable||Math.abs(m.fill-1)>1e-6||m.inverted>0||a.ms>250||
  (m.pairs>0&&m.merged===m.pairs&&a.count>=8);
}
export default function WallSizeLab({games,onClose}:{games:Game[];onClose:()=>void}){
 const available=useMemo(()=>games.filter(g=>g.achievements?.length).sort((a,b)=>Number(preferred.test(b.name))-Number(preferred.test(a.name))||a.name.localeCompare(b.name)),[games]);
 const [selected,setSelected]=useState('');
 const game=available.find(g=>g.id===selected)||available.find(g=>/richman\s*11|大富翁\s*11/i.test(g.name))||available[0];
 const [mode,setMode]=useState<Mode>('bounded'),[labels,setLabels]=useState(false),[tileId,setTileId]=useState<string|null>(null);
 const [audit,setAudit]=useState<Audit[]>([]);
 useEffect(()=>{
  setAudit([]);
  let index=0,timer=0,cancelled=false;
  const results:Audit[]=[];
  function step(){
   if(cancelled||index>=available.length)return;
   const g=available[index++],awards=g.achievements||[];
   const result=measure(awards,g.id+':all','bounded');
   results.push({id:g.id,name:g.name,count:awards.length,ms:result.ms,metrics:result.metrics});
   if(index%5===0||index===available.length)setAudit([...results]);
   timer=window.setTimeout(step,0);
  }
  timer=window.setTimeout(step,0);
  return ()=>{cancelled=true;window.clearTimeout(timer);};
 },[available]);
 const comparison=useMemo(()=>{
  const awards=game?.achievements||[],id=(game?.id||'empty')+':all';
  return {current:measure(awards,id,'current'),bounded:measure(awards,id,'bounded')};
 },[game]);
 const {layout,metrics}=comparison[mode],selectedTile=layout.tiles.find(t=>t.achievement.id===tileId);
 const failures=audit.filter(issue);
 function wall(l:AchievementWallLayout){
  return <div className="achievement-wall stardew-lab-wall is-continuous" data-mode={mode} style={{aspectRatio:l.cols+' / '+l.rows}}>
   {l.tiles.map(t=>{const a=t.achievement;return <button type="button" key={a.id} className={'achievement-wall-tile'+(!a.unlocked?' is-locked':'')+(a.rarity!==null&&a.rarity<10?' is-rare':'')} style={achievementWallTileStyle(t,l)} onClick={()=>setTileId(a.id)} aria-label={a.name+' '+(a.rarity??'未知')+'%'}><span className="achievement-wall-art"><Art a={a}/></span>{labels&&<span className="lab-rarity">{a.rarity??'—'}%</span>}</button>})}
  </div>;
 }
 return <Modal title="成就墙尺寸实验室" onClose={onClose} className="stardew-lab" toolbarContent={<strong>WALL SIZE LAB</strong>}>
  <h2>成就墙 · 尺寸与排布实验室</h2>
  <p className="muted">只读当前解锁的游戏档案 · 实验算法不改变正式成就墙</p>
  <label className="stardew-lab-controls">游戏 <select value={game?.id||''} onChange={e=>{setSelected(e.target.value);setTileId(null);}}>{available.map(g=><option key={g.id} value={g.id}>{g.name} · {g.achievements?.length} 项</option>)}</select></label>
  <div className="stardew-lab-summary" style={{gridTemplateColumns:'repeat(2,minmax(0,1fr))'}}>
   {(['current','bounded'] as const).map(m=>{const v=comparison[m],s=v.metrics;return <button key={m} type="button" className={mode===m?'active':''} aria-pressed={mode===m} onClick={()=>{setMode(m);setTileId(null);}}>
    <strong>{m==='current'?'A · 当前正式算法':'D · 可读尺寸约束'}</strong>
    <span>最小 / 最大宽度 {percent(s.min)} / {percent(s.max)}</span>
    <span>填充 {percent(s.fill)} · 反序 {s.inverted} 对</span>
    <span>明显差距未充分区分 {s.merged}/{s.pairs} 对</span>
    <span>混排截面 {s.mixed}/4 · 密度偏差 {percent(s.densityError)}</span>
    <span>计算 {v.ms.toFixed(1)} ms</span>
   </button>})}
  </div>
  <p className="stardew-lab-desc">D：先限制真实图块宽度，再联合选择稀有度分界和可完整填充的 1×1、2×2、3×3 组合。至少 8 项时，最小宽度不低于墙宽 1/12，最大不超过 40%。近似同稀有度优先使用均匀多列排布。</p>
  <div className="stardew-lab-controls"><label><input type="checkbox" checked={labels} onChange={e=>setLabels(e.target.checked)}/> 显示稀有度</label></div>
  {game&&wall(layout)}
  {selectedTile&&<p className="stardew-lab-selection"><strong>{selectedTile.achievement.name}</strong> · {selectedTile.achievement.rarity??'未知'}% · 墙宽 {percent((selectedTile.span??selectedTile.size)/layout.cols)}</p>}
  <p className="muted">350px 墙宽示例：图块约 {(metrics.min*350).toFixed(0)}–{(metrics.max*350).toFixed(0)}px，实际随屏幕变化。</p>
  <details open><summary>本机全库自动测试 · {audit.length}/{available.length} · {failures.length} 项待复核</summary>
   <p className="stardew-lab-desc">仅在此页运行 D；检查覆盖率、重叠、真实尺寸边界、明显稀有度倒序、完全未区分和计算超过 250ms。档案和结果均不上传。</p>
   <div className="stardew-lab-table"><table><thead><tr><th>游戏</th><th>最小/最大</th><th>填充</th><th>耗时</th><th>状态</th></tr></thead><tbody>{[...audit].sort((a,b)=>Number(issue(b))-Number(issue(a))||Number(preferred.test(b.name))-Number(preferred.test(a.name))).map(a=><tr key={a.id}><td><button type="button" onClick={()=>{setSelected(a.id);setTileId(null);}}>{a.name} · {a.count}</button></td><td>{percent(a.metrics.min)}/{percent(a.metrics.max)}</td><td>{percent(a.metrics.fill)}</td><td>{a.ms.toFixed(0)}ms</td><td>{issue(a)?'复核':'通过'}</td></tr>)}</tbody></table></div>
  </details>
 </Modal>;
}

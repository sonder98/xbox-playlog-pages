import {useMemo,useState} from 'react';
import type {Game,Achievement} from '../data.ts';
import {rankWallAchievements,achievementWallTileStyle} from '../achievement-wall.ts';
import {labMetrics,stardewLabLayout,type LabMode} from '../stardew-wall-lab.ts';
import {Modal} from './game';
import './stardew-wall-lab.css';

const modes:LabMode[]=['current','bands','adaptive'];
const titles={current:'A · 当前正式算法',bands:'B · 固定稀有度分档',adaptive:'C · 方案C动态分档'};
const descriptions={current:'正式算法：正方形网格与自适应收尾，统一展示密度并填满墙面，按全游戏稀有度分布动态优化 1×1 至 5×5 尺寸；解锁状态不参与面积计算。',bands:'固定分档：≤1% 使用 3×3，1%–15%（不含15%）使用 2×2，其余 1×1。',adaptive:'与正式算法共用方案C尺寸分档；实验室保留独立装箱器，用于对照尺寸分布与稀有度关系，不设15%硬上限。'};
const format=(a:Achievement)=>a.rarity===null?'未知':a.rarity+'%';
function Art({a}:{a:Achievement}){
 const [attempt,setAttempt]=useState(0);
 const urls=[...new Set([a.cachedImage,a.image].filter((x):x is string=>!!x))];
 return urls[attempt]?<img src={urls[attempt]} alt="" decoding="async" onError={()=>setAttempt(n=>n+1)}/>:<span>—</span>;
}
export default function StardewWallLab({game,at,onClose}:{game:Game|undefined;at:string;onClose:()=>void}){
 const awards=game?.achievements||[];
 const [mode,setMode]=useState<LabMode>('adaptive');
 const [labels,setLabels]=useState(false);
 const [focus,setFocus]=useState(true);
 const [selected,setSelected]=useState<string|null>(null);
 const layouts=useMemo(()=>Object.fromEntries(modes.map(m=>[m,stardewLabLayout(awards,m,(game?.id||'stardew')+':all')])) as Record<LabMode,ReturnType<typeof stardewLabLayout>>,[game]);
 const ranked=useMemo(()=>rankWallAchievements(awards),[game]);
 const sizes=Object.fromEntries(modes.map(m=>[m,new Map(layouts[m].tiles.map(t=>[t.achievement.id,t.size]))])) as Record<LabMode,Map<string,number>>;
 const pair=ranked.filter(a=>a.name==='星之果实的神秘'||a.name==='渔夫'||/^mystery of the stardrops$|^fisherman$/i.test(a.name));
 const selectedAward=ranked.find(a=>a.id===selected);
 const l=layouts[mode],metrics=labMetrics(l);
 return <Modal title="星露谷成就墙实验室" onClose={onClose} className="stardew-lab" toolbarContent={<strong>ACHIEVEMENT WALL LAB</strong>}>
  <h2>星露谷物语 · 成就墙实验室</h2>
  <p className="muted">只读真实 Xbox 档案 · 不修改正式成就墙</p>
  {!game||!awards.length?<p>当前档案未找到星露谷物语的成就数据。</p>:<>
   <p className="stardew-lab-source">{game.name} · {awards.length}/{game.total} 项成就 · {awards.filter(a=>a.unlocked).length} 已解锁<br/>数据时间：{new Date(at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</p>
   <div className="stardew-lab-summary">
    {modes.map(m=>{const stat=labMetrics(layouts[m]);return <button type="button" key={m} className={mode===m?'active':''} aria-pressed={mode===m} onClick={()=>setMode(m)}>
     <strong>{titles[m]}</strong><span>尺寸 {stat.counts.filter(Boolean).length} 档 · 倒序 {stat.inversions} 对</span><span>明显差距同档 {stat.merged}/{stat.pairs} 对</span><span>总格数 {stat.area} · 空格 {stat.empty}</span>
    </button>})}
   </div>
   <p className="stardew-lab-desc">{descriptions[mode]}</p>
   <div className="stardew-lab-pairs">{pair.map(a=><div key={a.id}><strong>{a.name} · {format(a)}</strong><span>全游戏排名 {ranked.indexOf(a)+1}/{awards.length}</span><span>{modes.map((m,i)=>'ABC'[i]+' '+sizes[m].get(a.id)+'×'+sizes[m].get(a.id)).join('  /  ')}</span></div>)}</div>
   <div className="stardew-lab-controls"><label><input type="checkbox" checked={focus} onChange={e=>setFocus(e.target.checked)}/> 标记两个成就</label><label><input type="checkbox" checked={labels} onChange={e=>setLabels(e.target.checked)}/> 显示稀有度</label></div>
   <div className={'achievement-wall stardew-lab-wall'+(mode==='current'?' is-continuous':'')} data-mode={mode} style={{gridTemplateColumns:'repeat('+l.cols+',minmax(0,1fr))',gridTemplateRows:'repeat('+l.rows+',minmax(0,1fr))',aspectRatio:l.cols+' / '+l.rows}}>
    {l.tiles.map(t=>{const a=t.achievement;return <button type="button" key={a.id} className={'achievement-wall-tile'+(!a.unlocked?' is-locked':'')+(a.rarity!==null&&a.rarity<10?' is-rare':'')+(focus&&pair.includes(a)?' lab-target':'')} data-size={t.size} data-rarity={a.rarity??''} aria-label={a.name+' '+format(a)+' '+t.size+'×'+t.size} style={mode==='current'?achievementWallTileStyle(t,l):{gridColumn:(t.x+1)+' / span '+t.size,gridRow:(t.y+1)+' / span '+t.size}} onClick={()=>setSelected(a.id)}><span className="achievement-wall-art"><Art a={a}/></span>{labels&&<span className="lab-rarity">{format(a)}</span>}</button>})}
   </div>
   {selectedAward&&<div className="stardew-lab-selection"><strong>{selectedAward.name}</strong> · {format(selectedAward)} · {sizes[mode].get(selectedAward.id)}×{sizes[mode].get(selectedAward.id)}<button onClick={()=>setSelected(null)} aria-label="取消选择">×</button></div>}
   <p className="muted">当前尺寸数量：{metrics.counts.map((n,i)=>n?(i+1)+'×'+(i+1)+'：'+n+' 项':'').filter(Boolean).join(' · ')}</p>
   <details open><summary>全部成就 · 稀有度排序 / 三方案尺寸</summary><div className="stardew-lab-table"><table><thead><tr><th>排名 / 成就</th><th>稀有度</th><th>A</th><th>B</th><th>C</th></tr></thead><tbody>{ranked.map((a,i)=><tr key={a.id} className={pair.includes(a)?'lab-target-row':''}><td>{i+1}. {a.name}</td><td>{format(a)}</td>{modes.map(m=><td key={m}>{sizes[m].get(a.id)}×{sizes[m].get(a.id)}</td>)}</tr>)}</tbody></table></div></details>
   <p className="muted">明显差距：相差至少 15 个百分点，或相差至少 0.5 个百分点且稀有度比例达到 5 倍。相邻差距小于 0.3 个百分点不强行拆档；尺寸等级有限，无法保证所有明显差距都不同档。正式算法优先无空白填充；末行允许微调正方形尺寸。实验对照 B/C 保留独立装箱器。</p>
  </>}
 </Modal>;
}

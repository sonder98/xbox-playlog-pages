import {useEffect,useMemo,useRef,useState} from 'react';
import {Modal} from './game';
import type {NintendoGame} from '../nintendo';
import {resolveCartridgeDisplayKind,type CartridgePreferences} from '../cartridge-preferences';
import {loadCartridgeCatalog,peekCartridgeCatalog,matchCartridgeCatalog,editionFor,resolveCatalogCode,type CatalogIndex} from '../cartridge-catalog';
import {mountLightLab,type LightLabVariant,type LightLabPose,type LightLabRow} from '../cartridge/light-lab.js';
import './cartridge-light-lab.css';

export default function CartridgeLightLab({games,preferences,onClose}:{games:readonly NintendoGame[];preferences:CartridgePreferences;onClose:()=>void}){
 const physical=games.filter(g=>resolveCartridgeDisplayKind(g,preferences).startsWith('physical'));
 const choices=physical.length?physical:games;
 const [id,setId]=useState(()=>choices.find(g=>/stardew valley/i.test(g.name))?.id||choices[0]?.id||'');
 const selected=choices.find(g=>g.id===id)||choices[0];
 const [catalog,setCatalog]=useState<CatalogIndex|undefined>(()=>peekCartridgeCatalog(import.meta.env.BASE_URL));
 const [variant,setVariant]=useState<LightLabVariant>('B'),[generation,setGeneration]=useState<1|2|undefined>(undefined);
 const [pose,setPose]=useState<LightLabPose>({yaw:0,pitch:0}),[busy,setBusy]=useState(true),[error,setError]=useState('');
 const host=useRef<HTMLDivElement>(null),engine=useRef<ReturnType<typeof mountLightLab>|null>(null);
 useEffect(()=>{let live=true;void loadCartridgeCatalog(import.meta.env.BASE_URL).then(c=>{if(live)setCatalog(c);});return()=>{live=false;};},[]);
 const row=useMemo<LightLabRow|undefined>(()=>{
  if(!selected)return;
  const choice=preferences[selected.id],kind=resolveCartridgeDisplayKind(selected,preferences);
  const gen=generation??(kind==='physical2'||(!kind.startsWith('physical')&&selected.sourceSystemCodes?.includes('BEE')&&!selected.sourceSystemCodes?.includes('HAC'))?2:1);
  const match=matchCartridgeCatalog(catalog,selected);
  const edition=editionFor(match,gen===2?'physical2':'physical1');
  const matching=choice?.kind==='physical'+gen;
  return {id:selected.id,name:selected.name,generation:gen,code:matching?resolveCatalogCode(match,choice):'',region:matching?choice?.region:undefined,artwork:[...new Set([matching&&choice?.region?edition?.regionArt?.[choice.region]:undefined,edition?.art,selected.cachedImageLarge,selected.cachedImage,selected.image,selected.cachedDetailImage,selected.detailImage].filter((u):u is string=>!!u))]};
 },[selected,preferences,catalog,generation]);
 useEffect(()=>{
  if(!host.current)return;
  try{engine.current=mountLightLab(host.current,setPose,import.meta.env.BASE_URL+'cartridge-models/');}
  catch{setError('当前设备无法初始化 3D 模型。');setBusy(false);}
  return()=>{engine.current?.destroy();engine.current=null;};
 },[]);
 useEffect(()=>{
  if(!row||!engine.current){setBusy(false);return;}
  let live=true;setBusy(true);setError('');
  void engine.current.show(row).then(ok=>{if(live){setBusy(false);if(!ok)setError('封面未完整加载，请切换游戏后重试。');}},()=>{if(live){setBusy(false);setError('模型加载失败，请切换游戏后重试。');}});
  return()=>{live=false;};
 },[row]);
 useEffect(()=>{engine.current?.setVariant(variant);},[variant]);
 const move=(yaw:number,pitch:number)=>engine.current?.setPose(yaw,pitch);
 return <Modal title="卡带光泽实验室" className="cartridge-light-lab" onClose={onClose}>
  <div className="light-lab-header"><h2>卡带光泽实验室</h2><span>独立实验 · 不影响正式详情</span></div>
  <div className="light-lab-selects">
   <label>游戏<select aria-label="实验游戏" value={selected?.id||''} disabled={busy||!choices.length} onChange={e=>{setId(e.target.value);setGeneration(undefined);}}>{choices.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
   <label>实验模型<select aria-label="实验模型" disabled={busy||!row} value={row?.generation||1} onChange={e=>setGeneration(e.target.value==='2'?2:1)}><option value={1}>NS1</option><option value={2}>NS2</option></select></label>
  </div>
  <div className="light-lab-stage" data-variant={variant}><div id="viewer" ref={host} tabIndex={0} aria-label="旋转实验卡带"/>{busy&&<div className="light-lab-status" role="status">正在加载模型…</div>}{!choices.length&&<div className="light-lab-status">游戏库暂无 Switch 游戏</div>}</div>
  {error&&<p role="alert" className="light-lab-error">{error}</p>}
  <div className="light-lab-variants" role="group" aria-label="光泽方案">{([['A','现网'],['B','柔和连续'],['C','高光增强']] as const).map(([key,label])=><button type="button" key={key} aria-pressed={variant===key} onClick={()=>setVariant(key)}><b>{key}</b><span>{label}</span></button>)}</div>
  <div className="light-lab-angles">
   <label>左右旋转 <output>{pose.yaw}°</output><input aria-label="左右旋转" type="range" min={-180} max={180} step={1} value={pose.yaw} disabled={busy} onChange={e=>move(Number(e.target.value),pose.pitch)}/></label>
   <label>上下旋转 <output>{pose.pitch}°</output><input aria-label="上下旋转" type="range" min={-75} max={75} step={1} value={pose.pitch} disabled={busy} onChange={e=>move(pose.yaw,Number(e.target.value))}/></label>
  </div>
  <div className="light-lab-presets" role="group" aria-label="固定对比角度">{([['左斜',-35,0],['正面',0,0],['右斜',35,0],['俯视',18,25],['反面',180,0]] as const).map(([label,y,p])=><button key={label} type="button" disabled={busy} onClick={()=>move(y,p)}>{label}</button>)}</div>
  <p className="light-lab-note">拖动卡带自由旋转；切换 A/B/C 时保持同一角度。B、C 仅改变正面贴纸的双层光带，背面与外壳使用现网材质。双击恢复正面。</p>
 </Modal>;
}

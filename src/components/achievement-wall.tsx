import {type ReactNode,useEffect,useMemo,useRef,useState} from 'react';
import {Trophy,X} from 'lucide-react';
import type {Achievement,Game} from '../data.ts';
import {isPlayStationGame} from '../playstation.ts';
import {achievementRarityTier} from '../rare-achievements.ts';
import {achievementWallHonor,achievementWallTileStyle,type AchievementWallLayout,type AchievementWallTile} from '../achievement-wall.ts';

import {constrainedWallLayout} from '../wall-size-lab.ts';

type Category='all'|'base'|'dlc';

function WallTile({tile,layout,selected,onSelect,xbox}:{xbox:boolean;tile:AchievementWallTile;layout:AchievementWallLayout;selected:boolean;onSelect:()=>void}){
 const a=tile.achievement;
 const [attempt,setAttempt]=useState(0);
 const original=xbox&&/^https:\/\//.test(a.image)?a.image:'';
 const [asset,setAsset]=useState<{url:string;src:string}>();
 useEffect(()=>{
  setAttempt(0);
  if(!original)return;
  let active=true;
  async function resolve(){
   let src='';
   try{
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(new URL(original).href));
    const key=Array.from(new Uint8Array(hash,0,16),v=>v.toString(16).padStart(2,'0')).join('');
    src=import.meta.env.BASE_URL+'assets/xbox-wall-v4/'+key+'.webp';
   }catch{}
   if(active)setAsset({url:original,src});
  }
  void resolve();
  return ()=>{active=false};
 },[original,a.cachedImage]);
 const pending=original&&asset?.url!==original;
 const candidates=[original&&asset?.src,a.cachedImage,a.image]
  .filter((url,index,all):url is string=>!!url&&all.indexOf(url)===index);
 const image=candidates[attempt];
 const rare=achievementRarityTier(a.rarity)!=='common';
 return <button type="button" className={'achievement-wall-tile'+(!a.unlocked?' is-locked':'')+(rare?' is-rare':'')+(selected?' is-selected':'')}
  data-achievement-id={a.id} data-size={tile.size} data-span={tile.span??tile.size} data-rarity={a.rarity??''} aria-pressed={selected}
  aria-label={a.name+'，'+(a.rarity===null?'稀有度未知':a.rarity+'%')+'，'+(a.unlocked?'已解锁':'未解锁')}
  style={achievementWallTileStyle(tile,layout)}
  onClick={onSelect}>
  <span className="achievement-wall-art">
   {pending?null:image?<img src={image} alt="" loading={tile.y/layout.cols<.42?'eager':'lazy'} decoding="async" onError={()=>setAttempt(value=>value+1)}/>:<Trophy size={22} aria-hidden="true"/>}
  </span>
 </button>;
}

function AchievementWallInspect({children,ps,steam,onClose}:{children:ReactNode;ps:boolean;steam:boolean;onClose:()=>void}){
 const panelRef=useRef<HTMLElement>(null);
 const closeRef=useRef(onClose);
 closeRef.current=onClose;

 useEffect(()=>{
  const dismiss=(event:MouseEvent)=>{
   if(!(event.target instanceof Element)||panelRef.current?.contains(event.target)||event.target.closest('.achievement-wall-tile'))return;
   closeRef.current();
  };
  document.addEventListener('click',dismiss);
  return ()=>document.removeEventListener('click',dismiss);
 },[]);
 return <aside ref={panelRef} className={'achievement-wall-inspect'+(ps?' is-playstation':steam?' is-steam':'')} aria-label="成就详情" aria-live="polite">
  {children}
  <button type="button" className="achievement-wall-inspect-close" aria-label="关闭成就详情" onClick={onClose}><X size={19}/></button>
 </aside>;
}

export function AchievementWall({game,achievements,category,renderItem}:{renderItem:(achievement:Achievement)=>ReactNode;game:Game;achievements:Achievement[];category:Category}){
 const ps=isPlayStationGame(game),steam=game.platform==='steam'||game.id.startsWith('steam:');
 const ratio=1;
 const layout=useMemo(()=>constrainedWallLayout(achievements,game.id+':'+category,game.achievements||achievements),[achievements,ratio,game.id,game.achievements,category]);
 const honor=useMemo(()=>achievementWallHonor(game),[game]);
 const [selected,setSelected]=useState<Achievement|null>(null);
 const incomplete=honor.state==='incomplete';
 const platinum=honor.state==='platinum';
 const highlighted=incomplete?honor.achievement:null;
 const rarityLabel=highlighted&&typeof highlighted.rarity==='number'&&Number.isFinite(highlighted.rarity)
  ?highlighted.rarity.toLocaleString('zh-CN',{maximumFractionDigits:2})+'%':null;
 const signatureLabel=incomplete
  ?highlighted?'最稀有 '+(rarityLabel||'—')+' · '+highlighted.name:(ps?'暂无已点亮奖杯':'暂无已点亮成就')
  :platinum
   ?'白金已达成'+(honor.spanDays!==null?' · 跨越 '+honor.spanDays+' 天':'')
   :steam
    ?(honor.state==='complete'?honor.label:'Steam 成就收集')+(honor.spanDays!==null?' · 跨越 '+honor.spanDays+' 天':'')
    :ps
     ?'全奖杯已达成'+(honor.spanDays!==null?' · 跨越 '+honor.spanDays+' 天':'')
     :'Mythic · 全成就达成';
 const signatureDate=honor.date||(incomplete?(highlighted?'已点亮':'未点亮'):'已达成');
 return <div className="achievement-wall-view" data-category={category}>
  <div className="achievement-wall-frame" data-platform={steam?'steam':ps?'playstation':'xbox'} data-state={honor.state}>
   <div className="achievement-wall-signature" aria-label="成就达成状态">
    <span className="achievement-wall-signature-copy">
     <span className="achievement-wall-signature-dot" aria-hidden="true"/>
     <span className="achievement-wall-signature-label">{signatureLabel}</span>
    </span>
    <time className="achievement-wall-signature-date">{signatureDate}</time>
   </div>
   <div className="achievement-wall is-continuous" role="group" aria-label="成就墙" data-platform={ps?'playstation':'xbox'} data-art-ratio={ratio} data-cols={layout.cols} data-rows={layout.rows}
    style={{aspectRatio:(layout.cols*ratio)+' / '+layout.rows}}>
    {layout.tiles.map(tile=><WallTile xbox={!ps&&!steam} key={tile.achievement.id} tile={tile} layout={layout} selected={selected?.id===tile.achievement.id} onSelect={()=>setSelected(tile.achievement)}/>)}
   </div>
  </div>
  {selected&&<AchievementWallInspect ps={ps} steam={steam} onClose={()=>setSelected(null)}>{renderItem(selected)}</AchievementWallInspect>}
 </div>;
}

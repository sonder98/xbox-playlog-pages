import {useEffect,useMemo,useState} from 'react';
import {Check,Lock,Trophy,X} from 'lucide-react';
import type {Achievement,Game} from '../data.ts';
import {isPlayStationGame} from '../playstation.ts';
import {achievementRarityTier} from '../rare-achievements.ts';
import {AchievementRarityIcon} from './achievement-rarity-icon.ts';
import {GamerscoreIcon} from './gamerscore-icon.tsx';
import {MythicBadgeArt} from './mythic-badge.tsx';
import {PlayStationTrophy} from './playstation-art.tsx';
import {achievementWallHonor,createAchievementWallLayout,type AchievementWallTile} from '../achievement-wall.ts';

type Category='all'|'base'|'dlc';

function WallTile({tile,selected,onSelect}:{tile:AchievementWallTile;selected:boolean;onSelect:()=>void}){
 const a=tile.achievement;
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>setAttempt(0),[a.id,a.image,a.cachedImage,tile.size]);
 const candidates=(tile.size>1?[a.image,a.cachedImage]:[a.cachedImage,a.image])
  .filter((url,index,all):url is string=>!!url&&all.indexOf(url)===index);
 const image=candidates[attempt];
 const rare=achievementRarityTier(a.rarity)!=='common';
 return <button type="button" className={'achievement-wall-tile'+(!a.unlocked?' is-locked':'')+(rare?' is-rare':'')+(selected?' is-selected':'')}
  data-achievement-id={a.id} data-size={tile.size} data-rarity={a.rarity??''} aria-pressed={selected}
  aria-label={a.name+'，'+(a.rarity===null?'稀有度未知':a.rarity+'%')+'，'+(a.unlocked?'已解锁':'未解锁')}
  style={{gridColumn:(tile.x+1)+' / span '+tile.size,gridRow:(tile.y+1)+' / span '+tile.size}}
  onClick={onSelect}>
  <span className="achievement-wall-art">
   {image?<img src={image} alt="" loading="lazy" decoding="async" onError={()=>setAttempt(value=>value+1)}/>:<Trophy size={22} aria-hidden="true"/>}
  </span>
 </button>;
}

function inspectTime(value:string|null):string{
 if(!value||!Number.isFinite(Date.parse(value)))return '时间暂缺';
 return new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
}

function AchievementWallInspect({achievement,ps,onClose}:{achievement:Achievement;ps:boolean;onClose:()=>void}){
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>setAttempt(0),[achievement.id,achievement.image,achievement.cachedImage]);
 const images=[achievement.image,achievement.cachedImage]
  .filter((url,index,all):url is string=>!!url&&all.indexOf(url)===index);
 const image=images[attempt];
 const rare=achievement.rarity!==null&&achievement.rarity<10;
 return <aside className={'achievement-wall-inspect'+(ps?' is-playstation':'')} aria-label="成就详情" aria-live="polite">
  <span className="achievement-wall-inspect-art">
   {image?<img src={image} alt="" decoding="async" onError={()=>setAttempt(value=>value+1)}/>:<Trophy size={28} aria-hidden="true"/>}
  </span>
  <div className="achievement-wall-inspect-copy">
   <div className="achievement-wall-inspect-title-row">
    <h3>{achievement.name}</h3>
    {!ps&&(achievement.points??0)>0&&<span className="achievement-wall-inspect-points"><GamerscoreIcon size={14}/>{achievement.points}</span>}
   </div>
   <div className="achievement-wall-inspect-secondary">
    <span className={'achievement-wall-inspect-rarity'+(rare?' is-rare':'')}>
     {ps&&achievement.trophyType?<PlayStationTrophy type={achievement.trophyType}/>:<AchievementRarityIcon rarity={achievement.rarity} size={16} commonSize={15}/>}
     {achievement.rarity===null?'—':achievement.rarity+'%'}
    </span>
    {achievement.description&&<><span className="achievement-wall-inspect-separator">·</span><p>{achievement.description}</p></>}
   </div>
   <div className="achievement-wall-inspect-status-row">
    <span className={'achievement-wall-inspect-status'+(achievement.unlocked?' is-unlocked':'')}>
     {achievement.unlocked?<Check size={14} aria-hidden="true"/>:<Lock size={14} aria-hidden="true"/>}
     {achievement.unlocked?'已解锁 · '+inspectTime(achievement.unlockedAt):'未解锁'}
    </span>
    {!achievement.unlocked&&achievement.progressPercent!==undefined&&<span className="achievement-wall-inspect-progress">{achievement.progressPercent}%</span>}
   </div>
  </div>
  <button type="button" className="achievement-wall-inspect-close" aria-label="关闭成就详情" onClick={onClose}><X size={19}/></button>
 </aside>;
}

export function AchievementWall({game,achievements,category}:{game:Game;achievements:Achievement[];category:Category}){
 const ps=isPlayStationGame(game);
 const ratio=ps?1:16/9;
 const layout=useMemo(()=>createAchievementWallLayout(achievements,ratio,game.id+':'+category),[achievements,ratio,game.id,category]);
 const honor=useMemo(()=>achievementWallHonor(game),[game]);
 const [selected,setSelected]=useState<Achievement|null>(null);
 return <div className="achievement-wall-view" data-category={category}>
  <div className="achievement-wall-honor" data-badge={honor.badge||'none'}>
   <span>{honor.text}</span>
   {honor.badge==='platinum'&&<span className="achievement-wall-honor-badge is-platinum" role="img" aria-label="白金奖杯"><PlayStationTrophy type="platinum"/></span>}
   {(honor.badge==='mythic'||honor.badge==='apex')&&<span className={'achievement-wall-honor-badge'+(honor.badge==='apex'?' is-apex':'')} role="img" aria-label={honor.badge==='apex'?'Mythic 徽章 · 全成就金色版':'Mythic 徽章'}><MythicBadgeArt compact/></span>}
  </div>
  <div className="achievement-wall" role="group" aria-label="成就墙" data-platform={ps?'playstation':'xbox'} data-art-ratio={ratio} data-cols={layout.cols} data-rows={layout.rows}
   style={{gridTemplateColumns:'repeat('+layout.cols+',minmax(0,1fr))',gridTemplateRows:'repeat('+layout.rows+',minmax(0,1fr))',aspectRatio:(layout.cols*ratio)+' / '+layout.rows}}>
   {layout.tiles.map(tile=><WallTile key={tile.achievement.id} tile={tile} selected={selected?.id===tile.achievement.id} onSelect={()=>setSelected(tile.achievement)}/>)}
  </div>
  {selected&&<AchievementWallInspect achievement={selected} ps={ps} onClose={()=>setSelected(null)}/>}
 </div>;
}

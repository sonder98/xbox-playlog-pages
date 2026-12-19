import {navLog} from './nav-diagnostics';
import {useEffect,useRef,useState} from 'react';
import type {PageTab} from './navigation';
import {mobileNavBounceInset} from './mobile-nav-viewport';
const MOBILE_NAV_IDLE_MS=2000;
const MOBILE_NAV_TAP_MS=2500;
/** Gesture visibility stays separate from history and tab navigation. */
export function useMobileNavigationVisibility(tab:PageTab,gameId:string|null,dayId:string|null,showcase:boolean,gapShowcase:boolean){
 const [mobileNavVisible,setMobileNavVisible]=useState(false);
 const [navGeneration,setNavGeneration]=useState(0);
 const mobileNavRef=useRef<HTMLElement|null>(null);
 const mobileNavHideTimer=useRef<number|undefined>(undefined);
 const ignoreMobileScrollUntil=useRef(0);
 const mobileNavKeepUntil=useRef(0);
 useEffect(()=>{
  const media=window.matchMedia('(max-width:700px)'),viewport=window.visualViewport;
  let frame=0,lastInset=-1;
  const sync=()=>{
   frame=0;
   const inset=media.matches?mobileNavBounceInset(window.scrollY,viewport?.offsetTop??0):0;
   if(inset===lastInset)return;
   lastInset=inset;
   const nav=mobileNavRef.current;
   if(inset)nav?.style.setProperty('--mobile-nav-bounce-inset',inset+'px');
   else nav?.style.removeProperty('--mobile-nav-bounce-inset');
  };
  const schedule=()=>{if(!frame)frame=window.requestAnimationFrame(sync);};
  const resume=()=>{
   if(document.hidden||!media.matches)return;
   window.cancelAnimationFrame(frame);
   lastInset=-1;
   frame=window.requestAnimationFrame(sync);
  };
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('playlog-refresh-end',resume);
  const options={passive:true,capture:true};
  window.addEventListener('scroll',schedule,options);
  window.addEventListener('pageshow',resume);
  window.addEventListener('resize',schedule,{passive:true});
  viewport?.addEventListener('scroll',schedule,{passive:true});
  viewport?.addEventListener('resize',schedule,{passive:true});
  schedule();
  return ()=>{
   window.cancelAnimationFrame(frame);
   document.removeEventListener('visibilitychange',resume);
   window.removeEventListener('playlog-refresh-end',resume);
   window.removeEventListener('scroll',schedule,true);
   window.removeEventListener('pageshow',resume);
   window.removeEventListener('resize',schedule);
   viewport?.removeEventListener('scroll',schedule);
   viewport?.removeEventListener('resize',schedule);
   mobileNavRef.current?.style.removeProperty('--mobile-nav-bounce-inset');
  };
 },[navGeneration]);
 const recovering=useRef(0);
 const detailOpen=useRef(!!gameId||!!dayId||showcase||gapShowcase);
 useEffect(()=>{
  const open=!!gameId||!!dayId||showcase||gapShowcase;
  if(detailOpen.current&&!open)recovering.current|=1;
  detailOpen.current=open;
  const rebuild=()=>{
   const el=mobileNavRef.current;
   if(!recovering.current||document.hidden||!el||el.matches('.is-visible,:focus-within')||
      !window.matchMedia('(max-width:700px)').matches||getComputedStyle(el).opacity!=='0')return;
   navLog('render',-4,recovering.current);
   recovering.current=0;
   setNavGeneration(n=>n+1);
  };
  const request=(event:Event)=>{
   if(document.hidden)return;
   recovering.current|=event.type==='playlog-refresh-end'?2:4;
   rebuild();
  };
  const end=(event:TransitionEvent)=>{
   if(event.target===mobileNavRef.current&&event.propertyName==='transform')rebuild();
  };
  rebuild();
  document.addEventListener('transitionend',end);
  document.addEventListener('visibilitychange',request);
  window.addEventListener('pageshow',request);
  window.addEventListener('playlog-refresh-end',request);
  return ()=>{
   document.removeEventListener('transitionend',end);
   document.removeEventListener('visibilitychange',request);
   window.removeEventListener('pageshow',request);
   window.removeEventListener('playlog-refresh-end',request);
  };
 },[gameId,dayId,showcase,gapShowcase,mobileNavVisible]);
 useEffect(()=>{
  let lastScrollY=window.scrollY;
  type Gesture={id:number;x:number;y:number};
  let touch:Gesture|null=null,pointer:Gesture|null=null;
  const showOnMovement=(source:number)=>{
   navLog('show',source,+window.matchMedia('(max-width:700px)').matches);
   if(!window.matchMedia('(max-width:700px)').matches)return;
   setMobileNavVisible(true);
   window.clearTimeout(mobileNavHideTimer.current);
   // Allow time to choose a tab after movement; a recent tab tap can extend the window.
   const remaining=mobileNavKeepUntil.current-performance.now();
   mobileNavHideTimer.current=window.setTimeout(()=>{navLog('hide-timer',1);setMobileNavVisible(false);},Math.max(MOBILE_NAV_IDLE_MS,remaining));
  };
  const onScroll=()=>{
   const y=window.scrollY;
   if(Math.abs(y-lastScrollY)>1){
    lastScrollY=y;
    const allowed=performance.now()>=ignoreMobileScrollUntil.current;
    navLog('scroll',y,+allowed);
    if(allowed)showOnMovement(1);
   }
  };
  const trackMovement=(start:Gesture,x:number,y:number,source:number)=>{
   const dx=x-start.x,dy=y-start.y;
   const accepted=Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx);
   navLog(source===2?'touch-move':'pointer-move',dx,dy,+accepted);
   if(accepted)showOnMovement(source);
  };
  const onTouchStart=(event:TouchEvent)=>{
   navLog('touch-start',event.touches.length,window.scrollY);
   if(event.touches.length!==1){touch=null;pointer=null;return;}
   const t=event.touches[0];
   touch={id:t.identifier,x:t.clientX,y:t.clientY};
  };
  const onTouchMove=(event:TouchEvent)=>{
   if(event.touches.length!==1){touch=null;pointer=null;return;}
   const t=event.touches[0];
   if(!touch||touch.id!==t.identifier){navLog('touch-move',0,0,-1);touch={id:t.identifier,x:t.clientX,y:t.clientY};return;}
   trackMovement(touch,t.clientX,t.clientY,2);
  };
  const resetGesture=(event?:TouchEvent)=>{navLog(event?.type==='touchcancel'?'touch-cancel':'touch-end',+!!touch,+!!pointer);touch=null;pointer=null;};
  const onPointerDown=(event:PointerEvent)=>{
   if(event.pointerType!=='touch')return;
   navLog('pointer-start',+event.isPrimary);
   if(!event.isPrimary){resetGesture();return;}
   pointer={id:event.pointerId,x:event.clientX,y:event.clientY};
  };
  const onPointerMove=(event:PointerEvent)=>{
   if(event.pointerType==='touch'&&event.isPrimary&&!touch&&pointer?.id===event.pointerId)
    trackMovement(pointer,event.clientX,event.clientY,3);
  };
  const onPointerEnd=(event:PointerEvent)=>{
   if(pointer?.id===event.pointerId){navLog('pointer-end',+(event.type==='pointercancel'));pointer=null;}
  };
  const onWheel=(event:WheelEvent)=>{
   if(Math.abs(event.deltaY)>5&&Math.abs(event.deltaY)>Math.abs(event.deltaX)){navLog('wheel',event.deltaY);showOnMovement(4);}
  };
  const capturePassive={passive:true,capture:true};
  window.addEventListener('scroll',onScroll,capturePassive);
  document.addEventListener('scroll',onScroll,capturePassive);
  window.addEventListener('touchstart',onTouchStart,capturePassive);
  window.addEventListener('touchmove',onTouchMove,capturePassive);
  window.addEventListener('touchend',resetGesture,capturePassive);
  window.addEventListener('touchcancel',resetGesture,capturePassive);
  window.addEventListener('pointerdown',onPointerDown,capturePassive);
  window.addEventListener('pointermove',onPointerMove,capturePassive);
  window.addEventListener('pointerup',onPointerEnd,capturePassive);
  window.addEventListener('pointercancel',onPointerEnd,capturePassive);
  window.addEventListener('wheel',onWheel,capturePassive);
  return ()=>{
   window.removeEventListener('scroll',onScroll,true);
   document.removeEventListener('scroll',onScroll,true);
   window.removeEventListener('touchstart',onTouchStart,true);
   window.removeEventListener('touchmove',onTouchMove,true);
   window.removeEventListener('touchend',resetGesture,true);
   window.removeEventListener('touchcancel',resetGesture,true);
   window.removeEventListener('pointerdown',onPointerDown,true);
   window.removeEventListener('pointermove',onPointerMove,true);
   window.removeEventListener('pointerup',onPointerEnd,true);
   window.removeEventListener('pointercancel',onPointerEnd,true);
   window.removeEventListener('wheel',onWheel,true);
   window.clearTimeout(mobileNavHideTimer.current);
  };
 },[]);
 useEffect(()=>{
  navLog('route',['overview','library','achievements','manage'].indexOf(tab),+!!gameId,+!!dayId,+showcase,+gapShowcase);
  // Route restoration uses programmatic scrolling; only user movement should reveal tabs.
  ignoreMobileScrollUntil.current=performance.now()+350;
  // A bottom-tab tap deliberately keeps navigation on screen after the
  // route changes. Other route transitions still hide it immediately.
  if(performance.now()<mobileNavKeepUntil.current)return;
  navLog('route-hide');
  setMobileNavVisible(false);
  window.clearTimeout(mobileNavHideTimer.current);
 },[tab,gameId,dayId,showcase,gapShowcase]);

 useEffect(()=>{
  navLog('commit',+mobileNavVisible);
  if(!mobileNavVisible)return;
  let check=0;
  const verify=()=>{
   window.clearTimeout(check);
   if(document.hidden)return;
   check=window.setTimeout(()=>{
    const nav=mobileNavRef.current;
    if(document.hidden||!nav?.classList.contains('is-visible'))return;
    for(const animation of nav.getAnimations?.()??[]){
     if(!('transitionProperty' in animation)||!['transform','opacity'].includes(String(animation.transitionProperty)))continue;
     if(animation.playState!=='paused'&&!animation.pending)continue;
     animation.finish();
     navLog('render',-3,+(animation.transitionProperty==='transform'));
    }
   },400);
  };
  verify();
  document.addEventListener('visibilitychange',verify);
  window.addEventListener('pageshow',verify);
  window.addEventListener('playlog-refresh-end',verify);
  return ()=>{
   window.clearTimeout(check);
   document.removeEventListener('visibilitychange',verify);
   window.removeEventListener('pageshow',verify);
   window.removeEventListener('playlog-refresh-end',verify);
  };
 },[mobileNavVisible]);
 function keepVisibleAfterTap(){
   navLog('show',5,1);
   ignoreMobileScrollUntil.current=performance.now()+350;
   mobileNavKeepUntil.current=performance.now()+MOBILE_NAV_TAP_MS;
   setMobileNavVisible(true);
   window.clearTimeout(mobileNavHideTimer.current);
   // Each tap restarts the visibility window, even when selecting the
   // already-active tab. This timer is shared with the scroll logic.
   mobileNavHideTimer.current=window.setTimeout(()=>{
    mobileNavKeepUntil.current=0;
    navLog('keep-timer');
    setMobileNavVisible(false);
   },MOBILE_NAV_TAP_MS);
 }
 return {mobileNavVisible,keepVisibleAfterTap,mobileNavRef,navGeneration};
}

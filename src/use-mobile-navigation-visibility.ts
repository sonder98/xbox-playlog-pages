import {useEffect,useRef,useState} from 'react';
import type {PageTab} from './navigation';
const MOBILE_NAV_IDLE_MS=2000;
const MOBILE_NAV_TAP_MS=2500;
/** Gesture visibility stays separate from history and tab navigation. */
export function useMobileNavigationVisibility(tab:PageTab,gameId:string|null,dayId:string|null,showcase:boolean,gapShowcase:boolean){
 const [mobileNavVisible,setMobileNavVisible]=useState(false);
 const mobileNavHideTimer=useRef<number|undefined>(undefined);
 const ignoreMobileScrollUntil=useRef(0);
 const mobileNavKeepUntil=useRef(0);
 useEffect(()=>{
  let lastScrollY=window.scrollY;
  type Gesture={id:number;x:number;y:number};
  let touch:Gesture|null=null,pointer:Gesture|null=null;
  const showOnMovement=()=>{
   if(!window.matchMedia('(max-width:700px)').matches)return;
   setMobileNavVisible(true);
   window.clearTimeout(mobileNavHideTimer.current);
   // Allow time to choose a tab after movement; a recent tab tap can extend the window.
   const remaining=mobileNavKeepUntil.current-performance.now();
   mobileNavHideTimer.current=window.setTimeout(()=>setMobileNavVisible(false),Math.max(MOBILE_NAV_IDLE_MS,remaining));
  };
  const onScroll=()=>{
   const y=window.scrollY;
   if(Math.abs(y-lastScrollY)>1){
    lastScrollY=y;
    if(performance.now()>=ignoreMobileScrollUntil.current)showOnMovement();
   }
  };
  const trackMovement=(start:Gesture,x:number,y:number)=>{
   const dx=x-start.x,dy=y-start.y;
   if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx))showOnMovement();
  };
  const onTouchStart=(event:TouchEvent)=>{
   if(event.touches.length!==1){touch=null;pointer=null;return;}
   const t=event.touches[0];
   touch={id:t.identifier,x:t.clientX,y:t.clientY};
  };
  const onTouchMove=(event:TouchEvent)=>{
   if(event.touches.length!==1){touch=null;pointer=null;return;}
   const t=event.touches[0];
   if(!touch||touch.id!==t.identifier){touch={id:t.identifier,x:t.clientX,y:t.clientY};return;}
   trackMovement(touch,t.clientX,t.clientY);
  };
  const resetGesture=()=>{touch=null;pointer=null;};
  const onPointerDown=(event:PointerEvent)=>{
   if(event.pointerType!=='touch')return;
   if(!event.isPrimary){resetGesture();return;}
   pointer={id:event.pointerId,x:event.clientX,y:event.clientY};
  };
  const onPointerMove=(event:PointerEvent)=>{
   if(event.pointerType==='touch'&&event.isPrimary&&!touch&&pointer?.id===event.pointerId)
    trackMovement(pointer,event.clientX,event.clientY);
  };
  const onPointerEnd=(event:PointerEvent)=>{
   if(pointer?.id===event.pointerId)pointer=null;
  };
  const onWheel=(event:WheelEvent)=>{
   if(Math.abs(event.deltaY)>5&&Math.abs(event.deltaY)>Math.abs(event.deltaX))showOnMovement();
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
  // Route restoration uses programmatic scrolling; only user movement should reveal tabs.
  ignoreMobileScrollUntil.current=performance.now()+350;
  // A bottom-tab tap deliberately keeps navigation on screen after the
  // route changes. Other route transitions still hide it immediately.
  if(performance.now()<mobileNavKeepUntil.current)return;
  setMobileNavVisible(false);
  window.clearTimeout(mobileNavHideTimer.current);
 },[tab,gameId,dayId,showcase,gapShowcase]);

 function keepVisibleAfterTap(){
   ignoreMobileScrollUntil.current=performance.now()+350;
   mobileNavKeepUntil.current=performance.now()+MOBILE_NAV_TAP_MS;
   setMobileNavVisible(true);
   window.clearTimeout(mobileNavHideTimer.current);
   // Each tap restarts the visibility window, even when selecting the
   // already-active tab. This timer is shared with the scroll logic.
   mobileNavHideTimer.current=window.setTimeout(()=>{
    mobileNavKeepUntil.current=0;
    setMobileNavVisible(false);
   },MOBILE_NAV_TAP_MS);
 }
 return {mobileNavVisible,keepVisibleAfterTap};
}

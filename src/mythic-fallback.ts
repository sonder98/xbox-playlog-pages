import {useEffect,useState} from 'react';
import {mythicImageAlreadyDecoded,warmMythicImage} from './mythic-assets';
// Keep the existing first-choice request and visual reveal; advance only
// after an actual decode failure. A changed day/game invalidates old work.
export function useMythicFallback(candidates:string[]){
 const key=JSON.stringify(candidates);
 const [resolved,setResolved]=useState<{key:string;index:number;ready:boolean}>({key,index:0,ready:mythicImageAlreadyDecoded(candidates[0])});
 const current=resolved.key===key?resolved:{key,index:0,ready:mythicImageAlreadyDecoded(candidates[0])};
 useEffect(()=>{
  let active=true;
  const urls=JSON.parse(key) as string[];
  async function load(){
   for(let i=0;i<urls.length;i++){
    if(!active)return;
    if(await warmMythicImage(urls[i])){
     if(active)setResolved({key,index:i,ready:true});return;
    }
   }
   if(active)setResolved({key,index:0,ready:false});
  }
  void load();return()=>{active=false;};
 },[key]);
 return [candidates[current.index],current.ready] as const;
}

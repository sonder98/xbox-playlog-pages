
import {useCallback,useEffect,useRef,useState} from 'react';
import type {NintendoGame} from './nintendo';
import {mergeCartridgePreferences,type CartridgeKind,type CartridgePreferences,type CartridgeSelection} from './cartridge-preferences';
import {loadCartridgePreferences,writeCartridgePreference} from './vault';
export function useCartridgePreferences(scope:string|undefined,games:readonly NintendoGame[]|undefined){
 const [preferences,setPreferences]=useState<CartridgePreferences>({}),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const generation=useRef(0),revision=useRef(0),saving=useRef(false);
 const ids=games?.map(g=>g.id).sort().join('|')||'';
 useEffect(()=>{generation.current++;setPreferences({});setError('');setLoading(true);return()=>{generation.current++;};},[scope]);
 useEffect(()=>{if(!scope||!ids)return;let alive=true,running=false;const token=generation.current;
  async function refresh(){if(!alive||running||saving.current||document.visibilityState==='hidden')return;running=true;const started=revision.current;try{const result=await loadCartridgePreferences(ids.split('|'),cached=>{if(alive&&token===generation.current&&started===revision.current)setPreferences(prev=>mergeCartridgePreferences(prev,cached));});if(alive&&token===generation.current&&started===revision.current){setPreferences(prev=>mergeCartridgePreferences(prev,result.preferences));setError(result.error);}}catch{if(alive&&token===generation.current)setError('卡带版本读取失败。');}finally{running=false;if(alive&&token===generation.current)setLoading(false);}}
  void refresh();const timer=window.setInterval(()=>void refresh(),60000);const resume=()=>void refresh();window.addEventListener('focus',resume);document.addEventListener('visibilitychange',resume);return()=>{alive=false;clearInterval(timer);window.removeEventListener('focus',resume);document.removeEventListener('visibilitychange',resume);};
 },[scope,ids]);
 const save=useCallback(async(id:string,kind:CartridgeKind,selection:CartridgeSelection={})=>{if(saving.current)throw Error('上一项版本正在保存。');const token=generation.current;revision.current++;saving.current=true;try{const choice=await writeCartridgePreference(id,kind,selection);if(token===generation.current){setPreferences(prev=>mergeCartridgePreferences(prev,{[id]:choice}));setError('');}}finally{saving.current=false;revision.current++;}},[]);
 return {preferences,loading,error,save};
}

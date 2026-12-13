export const MYTHIC_FONTS={
 A:{family:'Cinzel',weight:900,label:'Cinzel Black'},
 B:{family:'Playfair Display',weight:900,label:'Playfair Display Black'},
 C:{family:'Libre Baskerville',weight:700,label:'Libre Baskerville Bold'},
 D:{family:'Fraunces',weight:800,label:'Fraunces 800'}
} as const;
export type MythicFont=keyof typeof MYTHIC_FONTS;
const STORAGE_KEY='playlog-mythic-title-font';
export function readMythicFont():MythicFont{
 const value=localStorage.getItem(STORAGE_KEY);
 return value==='A'||value==='C'||value==='D'?value:'B';
}
export function applyMythicFont(id:MythicFont){
 const {family,weight}=MYTHIC_FONTS[id];
 document.documentElement.style.setProperty('--mythic-title-family','"'+family+'"');
 document.documentElement.style.setProperty('--mythic-title-weight',String(weight));
}
export function saveMythicFont(id:MythicFont){
 localStorage.setItem(STORAGE_KEY,id);
 applyMythicFont(id);
}
const pending=new Map<MythicFont,Promise<void>>();
export function loadMythicTitleFont(id:MythicFont):Promise<void>{
 const cached=pending.get(id);
 if(cached)return cached;
 const {family,weight}=MYTHIC_FONTS[id];
 const stylesheet=id==='B'?Promise.resolve():new Promise<void>((resolve,reject)=>{
  const link=document.createElement('link');
  link.rel='stylesheet';
  link.href='https://fonts.googleapis.com/css2?family='+family.replaceAll(' ','+')+':wght@'+weight+'&display=swap';
  link.dataset.mythicTitleFont=id;
  link.onload=()=>resolve();
  link.onerror=()=>{link.remove();reject(new Error('字体加载失败'));};
  document.head.appendChild(link);
 });
 const task=stylesheet.then(()=>document.fonts.load(weight+' 26px "'+family+'"','WUCHANG Fallen Feathers Ghost of Yōtei 0123456789')).then(()=>{}).catch(error=>{
  pending.delete(id);
  throw error;
 });
 pending.set(id,task);
 return task;
}

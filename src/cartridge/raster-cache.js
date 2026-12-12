// Bounded LRU of complete rendered faces; callers own independent copies.
export class RasterCache {
 constructor(limit,size,dispose){this.limit=limit;this.size=size;this.dispose=dispose;this.entries=new Map();this.bytes=0;}
 clear(){for(const entry of this.entries.values())this.dispose(entry.value);this.entries.clear();this.bytes=0;}
 get(key){const entry=this.entries.get(key);if(!entry)return undefined;this.entries.delete(key);this.entries.set(key,entry);return entry.value;}
 set(key,value){
  const bytes=this.size(value);
  const old=this.entries.get(key);
  if(old){this.entries.delete(key);this.bytes-=old.bytes;this.dispose(old.value);}
  if(bytes>this.limit){this.dispose(value);return;}
  while(this.bytes+bytes>this.limit&&this.entries.size){
   const first=this.entries.keys().next().value,entry=this.entries.get(first);
   this.entries.delete(first);this.bytes-=entry.bytes;this.dispose(entry.value);
  }
  this.entries.set(key,{value,bytes});this.bytes+=bytes;
 }
}
export function cartridgeRasterKey(spec,small,width,reflect,theme){
 return JSON.stringify([spec,small,width,reflect,theme]);
}

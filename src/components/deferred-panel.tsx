import {Component,Suspense,useEffect,useState,type ReactNode} from 'react';
type Props={children:ReactNode;onClose?:()=>void};
// A chunk can be unavailable on an offline first visit or across a deploy.
// Isolate failure to the low-frequency panel, not the unlocked game archive.
class PanelBoundary extends Component<Props,{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){
  if(!this.state.failed)return this.props.children;
  return <section className="panel" role="alert" style={{position:"fixed",inset:"auto 5% 20%",zIndex:1000}}><p>此功能暂时无法加载，请检查网络后重新打开网站。</p>
   <button className="secondary" type="button" onClick={()=>window.location.reload()}>重新加载</button>
   {this.props.onClose&&<button className="secondary" type="button" onClick={this.props.onClose}>关闭</button>}
  </section>;
 }
}
function OpeningStatus(){
 const [visible,setVisible]=useState(false);
 useEffect(()=>{
  const timer=window.setTimeout(()=>setVisible(true),300);
  return ()=>window.clearTimeout(timer);
 },[]);
 return visible?<div role="status" style={{position:'fixed',inset:0,zIndex:1000,display:'grid',placeItems:'center',pointerEvents:'none'}}><span className="panel" style={{width:'auto',padding:'10px 16px'}}>正在打开…</span></div>:null;
}
export function DeferredPanel({children,onClose}:Props){
 return <PanelBoundary onClose={onClose}><Suspense fallback={<OpeningStatus/>}>{children}</Suspense></PanelBoundary>;
}

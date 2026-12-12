import {Component,Suspense,type ReactNode} from 'react';
type Props={children:ReactNode;onClose?:()=>void};
// A chunk can be unavailable on an offline first visit or across a deploy.
// Isolate failure to the low-frequency panel, not the unlocked game archive.
class PanelBoundary extends Component<Props,{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){
  if(!this.state.failed)return this.props.children;
  return <section className="panel" role="alert"><p>此功能暂时无法加载，请检查网络后重新打开网站。</p>
   <button className="secondary" type="button" onClick={()=>window.location.reload()}>重新加载</button>
   {this.props.onClose&&<button className="secondary" type="button" onClick={this.props.onClose}>关闭</button>}
  </section>;
 }
}
export function DeferredPanel({children,onClose}:Props){
 return <PanelBoundary onClose={onClose}><Suspense fallback={<section className="panel" role="status">正在打开…</section>}>{children}</Suspense></PanelBoundary>;
}

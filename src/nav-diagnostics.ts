export type NavEvent='boot'|'route'|'scroll'|'touch-start'|'touch-move'|'touch-end'|'touch-cancel'|'pointer-start'|'pointer-move'|'pointer-end'|'wheel'|'show'|'hide-timer'|'keep-timer'|'route-hide'|'commit'|'pull-start'|'pull-take'|'pull-reset'|'pull-end'|'pull-cancel'|'refresh-start'|'refresh-result'|'refresh-end'|'reload'|'native-start'|'native-end'|'native-cancel'|'native-move'|'visibility'|'page-show'|'page-hide'|'render'|'heartbeat'|'upload';
type Sink=(kind:NavEvent,values:number[])=>void;
let sink:Sink|null=null;
export function setNavDiagnosticSink(next:Sink|null){sink=next;}
export function navLog(kind:NavEvent,...values:number[]){try{sink?.(kind,values);}catch{/* Diagnostics must never interrupt navigation or refresh. */}}
export const NAV_DIAGNOSTICS_KEY='playlog-nav-diagnostics-enabled';

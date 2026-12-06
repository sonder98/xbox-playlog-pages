import {ArrowUpRight} from 'lucide-react';
export function OverviewLink({label,onOpen,disabled=false,className=''}:{label:string;onOpen:()=>void;disabled?:boolean;className?:string}){
 return <button type="button" className={'overview-module-link '+className} onClick={onOpen} disabled={disabled} aria-label={label} title={label}><ArrowUpRight size={20} strokeWidth={1.9} aria-hidden="true"/></button>;
}

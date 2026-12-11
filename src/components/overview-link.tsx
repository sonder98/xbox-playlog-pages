import {ArrowUpRight} from 'lucide-react';

export function OverviewLink({label,onOpen,disabled=false,className=''}:{label:string;onOpen:()=>void;disabled?:boolean;className?:string}){
 return <button type="button" className={'overview-module-link '+className} onClick={onOpen} disabled={disabled} aria-label={label} title={label}><ArrowUpRight size={18} strokeWidth={1.9} aria-hidden="true"/></button>;
}

export function OverviewHeading({title,badge,label,onOpen,disabled=false}:{title:string;badge:string|number;label:string;onOpen:()=>void;disabled?:boolean}){
 return <div className="overview-section-heading">
  <div className="overview-section-heading-main">
   <h2>{title}</h2>
   <span className="overview-section-badge">{badge}</span>
  </div>
  <OverviewLink label={label} onOpen={onOpen} disabled={disabled}/>
 </div>;
}

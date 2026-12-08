import {useId} from 'react';

/** Original wine-red shield, champagne-metal star and laurels. */
export function CenturionBadge({compact=false}:{compact?:boolean}){
 const gold=useId(),red=useId();
 return <span className={'centurion-badge'+(compact?' is-compact':'')} role="img" aria-label="Centurion · 百小时纪念" title="Centurion · 累计游玩达到 100 小时">
  <svg viewBox="0 0 48 54" aria-hidden="true" focusable="false">
   <defs>
    <linearGradient id={gold} x1="0" y1="0" x2=".7" y2="1"><stop stopColor="#fff1cd"/><stop offset=".42" stopColor="#e3bc78"/><stop offset=".7" stopColor="#9f703d"/><stop offset="1" stopColor="#f3dba4"/></linearGradient>
    <linearGradient id={red} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#994949"/><stop offset="1" stopColor="#451d28"/></linearGradient>
   </defs>
   <path d="M24 2Q31 8 44 12V27Q44 42 24 51Q4 42 4 27V12Q17 8 24 2Z" fill={`url(#${gold})`} stroke="#805633" strokeWidth=".6"/>
   <path d="M24 6Q31 12 40.5 14.5V27Q40.5 39 24 46.5Q7.5 39 7.5 27V14.5Q17 12 24 6Z" fill={`url(#${red})`} stroke="#fff0c3" strokeWidth=".6"/>
   <g fill={`url(#${gold})`}>
    <path d="M24 15L27 23L35 26L27 29L24 37L21 29L13 26L21 23Z"/>
    <path d="M20 40Q9 35 10 23Q12 30 15 34Q17 38 20 40ZM28 40Q39 35 38 23Q36 30 33 34Q31 38 28 40Z"/>
    <path d="M12 29Q6 26 9 21Q13 24 12 29ZM15 35Q8 35 9 30Q13 31 15 35ZM19 39Q12 41 11 36Q16 35 19 39ZM12 29Q11 22 15 20Q17 26 12 29ZM16 35Q14 29 18 27Q20 32 16 35Z"/>
    <path d="M36 29Q42 26 39 21Q35 24 36 29ZM33 35Q40 35 39 30Q35 31 33 35ZM29 39Q36 41 37 36Q32 35 29 39ZM36 29Q37 22 33 20Q31 26 36 29ZM32 35Q34 29 30 27Q28 32 32 35Z"/>
   </g>
   <path d="M24 15V26H13L21 29L24 37V26H35L27 23Z" fill="#fff1cc" opacity=".8"/>
   <path d="M22 11H26" stroke="#efd09b" strokeWidth="1.2" strokeLinecap="round"/>
  </svg>
  {!compact&&<span className="centurion-badge-copy" aria-hidden="true"><strong>Centurion</strong><small>百小时纪念</small></span>}
 </span>;
}
export function CenturionOrnament(){
 const gold=useId(),red=useId();
 return <svg className="centurion-ornament" viewBox="0 0 140 40" aria-hidden="true" focusable="false">
  <defs><linearGradient id={gold} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff0ca"/><stop offset=".44" stopColor="#e7c387"/><stop offset=".65" stopColor="#a7783e"/><stop offset="1" stopColor="#f7dba4"/></linearGradient><linearGradient id={red} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#944a49"/><stop offset="1" stopColor="#4c202b"/></linearGradient></defs>
  <g fill={`url(#${gold})`} stroke="#b48650" strokeWidth=".35">
   <path d="M62 31Q31 36 5 13Q35 30 62 31ZM78 31Q109 36 135 13Q105 30 78 31Z"/>
   <path d="M28 26Q8 26 5 19Q17 17 28 26ZM39 30Q20 36 16 28Q27 24 39 30ZM51 33Q35 39 29 33Q38 28 51 33ZM25 23Q13 17 14 8Q24 11 25 23ZM37 29Q25 21 28 12Q37 15 37 29ZM49 31Q39 22 43 17Q52 21 49 31Z"/>
   <path d="M112 26Q132 26 135 19Q123 17 112 26ZM101 30Q120 36 124 28Q113 24 101 30ZM89 33Q105 39 111 33Q102 28 89 33ZM115 23Q127 17 126 8Q116 11 115 23ZM103 29Q115 21 112 12Q103 15 103 29ZM91 31Q101 22 97 17Q88 21 91 31Z"/>
   <path d="M70 1L91 20L70 39L49 20Z" strokeWidth="1"/>
  </g>
  <path d="M70 5L86 20L70 35L54 20Z" fill={`url(#${red})`} stroke="#f7dda9" strokeWidth=".7"/>
  <path d="M70 9L73 17L81 20L73 23L70 31L67 23L59 20L67 17Z" fill={`url(#${gold})`}/>
  <path d="M70 9V20H59L67 23L70 31V20H81L73 17Z" fill="#fff0cd"/>
 </svg>;
}

export function ScorePreview({score,detail=false}:{score?:number|null;detail?:boolean}){
 if(!score)return null;
 return detail?<span className="detail-stat lab-score" aria-label={'Metacritic '+score}><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
   <circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" strokeWidth="1.75"/>
   <path fill="currentColor" d="M10.325 19.762l2.046-2.046-3.94-3.94c-.165-.166-.345-.373-.442-.608-.221-.47-.318-1.203.221-1.742.664-.664 1.548-.387 2.406.47l3.788 3.788 2.046-2.046-3.954-3.954a2.48 2.48 0 0 1-.456-.622c-.263-.539-.25-1.216.235-1.7.677-.678 1.562-.429 2.544.553l3.677 3.677 2.046-2.046-3.982-3.982c-2.018-2.018-3.912-1.949-5.212-.65-.498.499-.802 1.024-.954 1.618a4.026 4.026 0 0 0-.055 1.686l-.027.028c-.996-.414-2.13-.166-3 .705-1.162 1.161-1.12 2.392-.982 3.11l-.042.043-1.009-.816-1.77 1.77a64.1 64.1 0 0 1 2.213 2.1z"/>
  </svg>{score}</span>:<span className="dust-score" data-score-tier={score>=75?'positive':score>=50?'mixed':'negative'} aria-label={'Metacritic '+score}><svg className="dust-score-mark" viewBox="0 0 24 24" aria-hidden="true">
   <circle cx="12" cy="12" r="12" fill="#FFD230"/>
   <circle cx="12" cy="12" r="9.4" fill="#111"/>
   <path fill="#fff" d="M10.325 19.762l2.046-2.046-3.94-3.94c-.165-.166-.345-.373-.442-.608-.221-.47-.318-1.203.221-1.742.664-.664 1.548-.387 2.406.47l3.788 3.788 2.046-2.046-3.954-3.954a2.48 2.48 0 0 1-.456-.622c-.263-.539-.25-1.216.235-1.7.677-.678 1.562-.429 2.544.553l3.677 3.677 2.046-2.046-3.982-3.982c-2.018-2.018-3.912-1.949-5.212-.65-.498.499-.802 1.024-.954 1.618a4.026 4.026 0 0 0-.055 1.686l-.027.028c-.996-.414-2.13-.166-3 .705-1.162 1.161-1.12 2.392-.982 3.11l-.042.043-1.009-.816-1.77 1.77a64.1 64.1 0 0 1 2.213 2.1z"/>
  </svg><strong>{score}</strong></span>;
}
import {execFileSync} from 'node:child_process';
import {decryptVault} from '../src/crypto.ts';
const day=t=>new Date(t+28800000).toISOString().slice(0,10);

export async function trackSteamDays(report,previous,password){
 const state=previous?.dailyState??{days:{},accounts:{}};
 let restored=0;
 function sample(snapshot,baseline=false){
  const at=Date.parse(snapshot.checkedAt);
  for(const game of snapshot.games)for(const a of game.accountRecords){
   if(!Number.isSafeInteger(a.minutes)||a.minutes<0)continue;
   const key=game.appid+'-'+a.account,old=state.accounts[key];
   if(old&&old.at>=at)continue;
   const last=Date.parse(a.lastPlayed);
   const delta=a.minutes-(old?.minutes??0);
   const since=old?.at??state.checked;
   if(!baseline&&delta>0&&Number.isFinite(since)&&last>since&&last<=at+60000&&delta<=Math.ceil((at-since)/60000)+10){
    const bucket=state.days[day(last)]??={};
    bucket[game.appid]=(bucket[game.appid]||0)+delta;
   }
   state.accounts[key]={minutes:Math.max(a.minutes,old?.minutes??0),at};
  }
  state.checked=at;
 }
 if(previous&&!previous.dailyState&&process.env.GITHUB_ACTIONS){
  try{
   const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:30000000,stdio:['ignore','pipe','ignore']});
   const commits=git('log','-80','--format=%H','refs/remotes/origin/data/steam-web','--','steam-vault.json').trim().split('\n').reverse();
   for(const id of commits){
    const snap=await decryptVault(JSON.parse(git('show',id+':steam-vault.json')),password);
    if(snap.complete&&Date.parse(snap.checkedAt)<=Date.parse(previous.checkedAt)){sample(snap,restored===0);restored++;}
   }
  }catch{console.warn('Steam daily history migration limited to readable snapshots');}
 }
 if(previous)sample(previous,!state.checked);
 sample(report,!previous);
 report.dailyState=state;
 console.log('Steam daily snapshots restored',restored,'days',Object.keys(state.days).length);
}

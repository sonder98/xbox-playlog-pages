import assert from 'node:assert/strict';
import {fetchCommunityGroups} from './steam-community-sets.mjs';
for(const appid of [427520,227300,292030,413150]){
 const r=await fetchCommunityGroups(appid);
 const groups=r.groups.map(x=>({id:x.id,kind:x.kind,count:x.achievementIds.length,dlcAppId:x.dlcAppId}));
 console.log('STEAM_PUBLIC_SET_RESULT '+JSON.stringify({appid,http:r.http??null,status:r.status,groups}));
 if(appid===427520){
  assert.equal(r.status,'public-membership','Factorio positive control must expose real group membership');
  assert.equal(groups.filter(g=>g.kind==='base').reduce((n,g)=>n+g.count,0),59);
  assert.equal(groups.filter(g=>g.kind==='dlc').reduce((n,g)=>n+g.count,0),29);
 }
}

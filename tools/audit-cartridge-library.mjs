import {readFile} from 'node:fs/promises';
import {decryptVault} from '../src/crypto.ts';
const e=JSON.parse(await readFile(process.argv[2],'utf8'));let state;
for(const p of new Set([process.env.APP_PASSWORD,process.env.NEW_APP_PASSWORD].filter(Boolean)))try{state=await decryptVault(e,p);break}catch{}
if(!state?.games?.length)throw Error('No library checkpoint');
console.log(JSON.stringify(state.games.map(g=>({id:g.gameId,name:g.titleName,originalTitleName:g.originalTitleName,titleIds:g.titleIds}))));

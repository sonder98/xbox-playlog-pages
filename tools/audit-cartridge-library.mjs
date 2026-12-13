import {readFile} from 'node:fs/promises';
import {indexCartridgeCatalog,matchCartridgeCatalog,availableCartridgeRegions} from '../src/cartridge-catalog.ts';
import {decryptVault} from '../src/crypto.ts';
const e=JSON.parse(await readFile(process.argv[2],'utf8'));let state;
for(const p of new Set([process.env.APP_PASSWORD,process.env.NEW_APP_PASSWORD].filter(Boolean)))try{state=await decryptVault(e,p);break}catch{}
if(!state?.games?.length)throw Error('No library checkpoint');
const index=indexCartridgeCatalog(JSON.parse(await readFile('public/cartridge-catalog.json','utf8')));
console.log(JSON.stringify(state.games.map(g=>{const m=matchCartridgeCatalog(index,{id:g.gameId,name:g.titleName,originalTitleName:g.originalTitleName,titleIds:g.titleIds});return {catalogId:m?.id||null,options:Object.entries(m?.editions||{}).flatMap(([gen,e])=>availableCartridgeRegions(e).map(r=>[gen,r]))};})));

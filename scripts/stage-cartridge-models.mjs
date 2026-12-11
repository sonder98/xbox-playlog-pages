import {mkdir,readFile,writeFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
const source='https://raw.githubusercontent.com/GuLu-Mi/NSVault/926a4619c609652d25760079ba692b606cd2dfb9/windows/public/models/';
const files={'ns1.glb':'1b469329219d1f8a0f13862c41f8fc923d8c698d','ns2.glb':'eae8f55112e1ef4f31baa5917df72c4282e94ef9'};
const digest=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
await mkdir('public/cartridge-models',{recursive:true});
for(const [name,sha] of Object.entries(files)){const path='public/cartridge-models/'+name;const cached=await readFile(path).catch(()=>null);if(cached&&digest(cached)===sha)continue;let valid=null;for(let i=0;i<3&&!valid;i++)try{const r=await fetch(source+name,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('HTTP '+r.status);const b=Buffer.from(await r.arrayBuffer());if(b.length>6_000_000||digest(b)!==sha)throw Error('model integrity');valid=b;}catch{}if(!valid)throw Error('Unable to stage verified NSVault model '+name);await writeFile(path,valid);}

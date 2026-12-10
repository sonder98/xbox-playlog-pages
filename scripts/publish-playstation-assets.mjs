import {execFileSync} from 'node:child_process';
import {existsSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
const git=args=>execFileSync('git',args,{maxBuffer:64*1024*1024});
try{
 git(['fetch','--no-tags','--depth=1','origin','refs/heads/data/psn-live']);
 const data=git(['show','FETCH_HEAD:playstation-vault.json']);
 const envelope=JSON.parse(data.toString('utf8'));
 if(![1,2].includes(envelope.version)||envelope.algorithm!=='AES-GCM'||envelope.kdf!=='PBKDF2-SHA256'||typeof envelope.ciphertext!=='string'||!envelope.ciphertext)throw Error('Invalid PlayStation encrypted checkpoint.');
 if(data.byteLength>120*1024*1024)throw Error('PlayStation checkpoint exceeds the public archive limit.');
 mkdirSync('dist',{recursive:true});
 writeFileSync('dist/playstation-vault.json',data);
 if(existsSync('dist/psn-media'))rmSync('dist/psn-media',{recursive:true,force:true});
 const entries=git(['ls-tree','-r','--name-only','FETCH_HEAD','psn-media']).toString('utf8').trim().split('\n').filter(Boolean);
 let copied=0;
 for(const file of entries){if(!/^psn-media\/[a-f0-9]{28}-(?:480|1400|wide)\.webp$/.test(file))continue;mkdirSync('dist/psn-media',{recursive:true});writeFileSync('dist/'+file,git(['show','FETCH_HEAD:'+file]));copied++;}
 console.log('PlayStation checkpoint staged: '+copied+' cached artwork files, sha256='+createHash('sha256').update(data).digest('hex'));
}catch(error){
 if(String(error?.message||'').includes('playstation-vault.json'))console.warn('PlayStation checkpoint has not been created yet; Xbox/Nintendo deployment remains independent.');
 else console.warn('::warning::PlayStation checkpoint or artwork not staged: '+(error instanceof Error?error.message:'unknown error'));
}

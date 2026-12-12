import {execFileSync} from 'node:child_process';
import {existsSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
const git=args=>execFileSync('git',args,{maxBuffer:32*1024*1024});
try{
 git(['fetch','--no-tags','--depth=1','origin','refs/heads/data/playstation-live']);
 const data=git(['show','FETCH_HEAD:playstation-vault.json']);
 const envelope=JSON.parse(data.toString('utf8'));
 if(![1,2].includes(envelope.version)||envelope.algorithm!=='AES-GCM'||typeof envelope.ciphertext!=='string'||!envelope.ciphertext)throw Error('Invalid PlayStation encrypted checkpoint.');
 mkdirSync('dist',{recursive:true});
 writeFileSync('dist/playstation-vault.json',data);
 if(existsSync('dist/playstation-media'))rmSync('dist/playstation-media',{recursive:true,force:true});
 const entries=git(['ls-tree','-r','--name-only','FETCH_HEAD','playstation-media']).toString('utf8').trim().split('\n').filter(Boolean);
 for(const file of entries){if(!/^playstation-media\/[a-f0-9]{32}\.webp$/.test(file))continue;mkdirSync('dist/playstation-media',{recursive:true});writeFileSync('dist/'+file,git(['show','FETCH_HEAD:'+file]));}
 const sha256=createHash('sha256').update(data).digest('hex');
 writeFileSync('dist/playstation-status.json',JSON.stringify({version:1,platform:'playstation',sha256}));
 console.log('PlayStation checkpoint staged: '+entries.length+' artwork files, sha256='+sha256);
}catch{console.warn('::warning::PlayStation checkpoint or artwork not staged; Xbox deployment remains independent.');}

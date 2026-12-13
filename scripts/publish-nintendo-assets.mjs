import {execFileSync} from 'node:child_process';
import {existsSync,writeFileSync,mkdirSync,rmSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const git=args=>execFileSync('git',args,{maxBuffer:32*1024*1024});
try{
 git(['fetch','--no-tags','--depth=1','origin','refs/heads/data/nintendo-live']);
 const data=git(['show','FETCH_HEAD:nintendo-vault.json']);
 const envelope=JSON.parse(data.toString('utf8'));
 if(![1,2].includes(envelope.version)||envelope.algorithm!=='AES-GCM'||typeof envelope.ciphertext!=='string'||!envelope.ciphertext)throw Error('Invalid Nintendo encrypted checkpoint.');
 mkdirSync('dist',{recursive:true});
 writeFileSync('dist/nintendo-vault.json',data);
 if(existsSync('dist/nintendo-media'))rmSync('dist/nintendo-media',{recursive:true,force:true});
 const entries=git(['ls-tree','-r','--name-only','FETCH_HEAD','nintendo-media']).toString('utf8').trim().split('\n').filter(Boolean);
 for(const file of entries){if(!/^nintendo-media\/[a-f0-9]{32}\.webp$/.test(file))continue;mkdirSync('dist/nintendo-media',{recursive:true});writeFileSync('dist/'+file,git(['show','FETCH_HEAD:'+file]));}
 const sha256=createHash('sha256').update(data).digest('hex');
 writeFileSync('dist/nintendo-status.json',JSON.stringify({version:1,platform:'nintendo',sha256}));
 console.log('Nintendo checkpoint staged: '+entries.length+' artwork files, sha256='+sha256);
 const catalogue=git(['ls-tree','--name-only','FETCH_HEAD','cartridge-catalog.json']).toString().trim();
 if(catalogue){const data=git(['show','FETCH_HEAD:cartridge-catalog.json']),c=JSON.parse(data.toString()),base=readFileSync('public/cartridge-catalog.json');if(c.version===1&&Array.isArray(c.games)&&c.games.length>=JSON.parse(base.toString()).games.length&&c.refreshBase===createHash('sha256').update(base).digest('hex')){writeFileSync('dist/cartridge-catalog.json',data);console.log('Refreshed cartridge catalogue staged: '+c.games.length+' games');}}
}catch{console.warn('::warning::Nintendo checkpoint or artwork not staged; Xbox deployment remains independent.');}

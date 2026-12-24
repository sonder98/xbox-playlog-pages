import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {encryptVault,decryptVault} from '../src/crypto.ts';
import {exportSteamWebArchive,restoreSteamWebArchive} from '../tools/steam-web-export.mjs';
import {appendSteamSync,steamSyncHistory} from '../src/steam-history.ts';
import {normalizeSteamLibrary,toSteamGame,steamCoverCandidates} from '../src/steam.ts';
const password='steam-fixture-password';
const image=Buffer.from('small-square-artwork');
const data=image.toString('base64');
const pathFor='assets/steam-media/'+createHash('sha256').update(image).digest('hex')+'.webp';
const date1='2024-01-01T10:00:00.000Z',date2='2024-01-02T11:00:00.000Z';
function fixture(){
 const item={id:'A',name:'Achievement A',description:'',icon:'https://steamstatic.com/a.webp',lockedIcon:'https://steamstatic.com/al.webp',unlocked:true,unlockedAt:date1,rarity:1};
 const progress={total:2,unlocked:2,items:[item,{...item,id:'B',name:'Achievement B',unlockedAt:date2}],groupStatus:'explicit-membership',groups:[{id:'0',kind:'base',name:'本体',achievementIds:['A'],total:1,earned:1},{id:'1',kind:'dlc',name:'DLC',achievementIds:['B'],total:1,earned:1}]};
 return {schemaVersion:1,platform:'Steam',checkedAt:date2,complete:true,accounts:[{account:1,status:'ok'},{account:2,status:'ok'}],games:[{appid:42,name:'Fixture Game',minutes:120,lastPlayed:date2,score:88,header:null,capsule:null,libraryPortrait:null,accounts:[1,2],completionAccount:1,achievements:progress,accountRecords:[{account:1,minutes:60,lastPlayed:date1,achievements:progress},{account:2,minutes:60,lastPlayed:date2,achievements:{...progress,items:progress.items.map(x=>({...x,unlockedAt:date2}))}}],nativeArtwork:{square:null,officialSquare:null,hero:null,portraitCrop:null,sgdb:{candidates:[{gridId:9,type:'image/webp',data,width:512,height:512,tier:'SGDB'}]}}}],artwork:{cache:{[createHash('sha256').update('https://steamstatic.com/a.webp').digest('hex')]:{type:'image/webp',data,size:image.length}}}};
}
test('web export moves every private image blob into immutable content-addressed files',async()=>{
 const root=await mkdtemp(join(tmpdir(),'steam-web-'));
 try{
  const input=join(root,'steam-archive.json'),output=join(root,'out'),archive=fixture();
  await (await import('node:fs/promises')).writeFile(input,JSON.stringify(await encryptVault(archive,password,2)));
  const result=await exportSteamWebArchive(input,output,password);
  assert.equal(result.games,1);assert.equal(result.mediaFiles,1);
  const envelope=JSON.parse(await readFile(join(output,'steam-vault.json'),'utf8'));
  const decoded=await decryptVault(envelope,password);
  const candidate=decoded.games[0].nativeArtwork.sgdb.candidates[0];
  assert.equal(candidate.data,undefined);assert.equal(candidate.path,pathFor);
  assert.equal(decoded.artwork.cache[Object.keys(decoded.artwork.cache)[0]].data,undefined);
  const bytes=await readFile(join(output,candidate.path));
  assert.deepEqual(bytes,image);
  assert.ok((await stat(join(output,'steam-vault.json'))).size<20000);
  const library=await normalizeSteamLibrary(decoded,'/xbox-playlog-pages/');
  const game=toSteamGame(decoded.games[0],library.images,'all',{},'/xbox-playlog-pages/');
  assert.equal(game.image,'/xbox-playlog-pages/'+pathFor);
  assert.deepEqual(game.achievements[0].unlockedDates,[date1,date2]);
  assert.equal(game.minutes,120);assert.equal(game.steamScore,88);
  assert.equal(steamCoverCandidates(decoded.games[0]).length,1);
  const restored=await restoreSteamWebArchive(output,join(root,'restored.json'),password);
  assert.equal(restored.games[0].nativeArtwork.sgdb.candidates[0].data,data);
  assert.equal(restored.artwork.cache[Object.keys(restored.artwork.cache)[0]].data,data);
  assert.equal(restored.games[0].minutes,120);
  assert.equal(restored.checkedAt,archive.checkedAt);
  await (await import('node:fs/promises')).writeFile(join(output,pathFor),Buffer.from('corrupt'));
  await assert.rejects(()=>restoreSteamWebArchive(output,join(root,'bad.json'),password),/integrity mismatch/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('Steam owned but never played games accept zero minutes for every account and aggregate',async()=>{
 const archive=fixture(),game=archive.games[0];
 game.minutes=0;game.lastPlayed=null;
 for(const record of game.accountRecords){record.minutes=0;record.lastPlayed=null;}
 const library=await normalizeSteamLibrary(archive,'/xbox-playlog-pages/');
 assert.equal(toSteamGame(game,library.images,'all').minutes,0);
 assert.equal(toSteamGame(game,library.images,1).minutes,0);
 game.minutes=null;game.accountRecords[0].minutes=null;
 assert.equal(toSteamGame(game,(await normalizeSteamLibrary(archive,'/')).images,'all').minutes,null);
 for(const invalid of [-1,0.5,'0',undefined]){
  game.minutes=invalid;
  await assert.rejects(()=>normalizeSteamLibrary(archive,'/'),/时长或日期无效/);
 }
 game.minutes=0;
 game.accountRecords[0].minutes=-1;
 await assert.rejects(()=>normalizeSteamLibrary(archive,'/'),/账号游戏记录无效/);
});

test('Steam achievement images prefer local cached assets and fall back only to official HTTPS artwork',async()=>{
 const archive=fixture();const row=archive.games[0];const lib=await normalizeSteamLibrary(archive,'/');
 const game=toSteamGame(row,lib.images);
 assert.ok(game.achievements[0].image.startsWith('data:image/'));
 const missing=toSteamGame(row,new Map());assert.equal(missing.achievements[0].image,row.achievements.items[0].icon);
 row.achievements.items[0].icon='https://example.com/a.png';assert.equal(toSteamGame(row,new Map()).achievements[0].image,'');
});


test('Steam game exposes its official 600x900 library portrait as the commemorative poster background',async()=>{
 const archive=fixture(),row=archive.games[0],portrait='https://cdn.cloudflare.steamstatic.com/steam/apps/42/library_600x900.jpg';
 row.libraryPortrait=portrait;
 archive.artwork.cache[createHash('sha256').update(portrait).digest('hex')]={type:'image/webp',data,size:image.length};
 const library=await normalizeSteamLibrary(archive,'/xbox-playlog-pages/');
 const game=toSteamGame(row,library.images,'all',{},'/xbox-playlog-pages/');
 assert.equal(game.posterImage,portrait);
 assert.equal(game.posterImagePurpose,'SteamLibraryPortrait');
 assert.equal(game.cachedPosterImage,'data:image/webp;base64,'+data);
});


test('Steam history preserves a real legacy baseline and only appends complete checkpoints',()=>{
 const previous=fixture(),current={...previous,checkedAt:'2024-01-03T11:00:00.000Z'};
 const history=appendSteamSync(previous,current,'schedule','steam-cloudflare-123-1');
 assert.deepEqual(history.map(({at,mechanism,games})=>({at,mechanism,games})),[{at:current.checkedAt,mechanism:'schedule',games:1},{at:previous.checkedAt,mechanism:'unknown',games:1}]);
 assert.equal(steamSyncHistory({...current,history})[0].requestId,'steam-cloudflare-123-1');
 assert.equal(appendSteamSync(previous,{...current,complete:false},'manual','id').length,1);
 assert.equal(appendSteamSync({...current,history},current,'manual','id').length,2);
});

import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {readFile,writeFile} from 'node:fs/promises';
import {encryptVault,decryptVault} from './src/crypto.ts';
const password=process.env.APP_PASSWORD;
const {games}=await decryptVault(JSON.parse(await readFile('input.json','utf8')),password);
const rows={},stats={games:games.length,grid:0,hero:0,logo:0,generated:0,both:0,variants:0};
async function get(url,json=false){
 for(let i=0;i<2;i++)try{
 const r=await fetch(url,{signal:AbortSignal.timeout(10000),redirect:'error'});
 if(r.ok)return json?await r.json():Buffer.from(await r.arrayBuffer());
 if(r.status===404)return;
 }catch{}
}
async function make(g){
 const id=g.appid,grid=!!g.nativeArtwork?.sgdb?.candidates?.length;
 if(grid)stats.grid++;
 const meta=(await get('https://api.steamcmd.net/v1/info/'+id,true))?.data?.[id]?.common?.library_assets_full;
 const fetchArt=async(kind,lang)=>{
 const item=meta?.['library_'+kind];
 for(const f of [item?.image2x?.[lang],item?.image?.[lang],lang==='english'?(kind==='hero'?'library_hero.jpg':'logo.png'):null]){
 if(!f||!/^[a-zA-Z0-9_./-]+$/.test(f)||f.includes('..'))continue;
 const data=await get('https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/'+id+'/'+f);
 if(data)return data;
 }};
 const file='heroes/'+id+'.png';
 if(process.argv.includes('--prepare')){
 const hero=await fetchArt('hero','english');
 if(!hero)return;
 const bg=await sharp(hero).resize({height:640}).removeAlpha().toColourspace('srgb').png().toBuffer();
 await writeFile(file,bg);
 return;
 }
 const bg=await readFile(file);
 const focus=JSON.parse(await readFile(file+'.json','utf8'));
 stats[focus.label]=(stats[focus.label]||0)+1;
 const {width:w}=await sharp(bg).metadata();if(w<640)return;
 stats.hero++;
 const pixels=await sharp(bg).resize(Math.round(w/10),64,{fit:'fill'}).greyscale().raw().toBuffer();
 const W=Math.round(w/10);
 function energy(x,y,width,height){
 let n=0;
 for(let j=y+1;j<y+height;j++)for(let i=x+1;i<x+width;i++){
 const k=j*W+i;n+=Math.min(70,Math.abs(pixels[k]-pixels[k-1])+Math.abs(pixels[k]-pixels[k-W]));
 }return n/(width*height);
 }
 const boxes=[];
 for(let x=0;x<=W-64;x++)boxes.push({x,score:energy(x,0,64,64)+energy(x+12,6,40,46)*.6-6*Math.abs((x+32)/W-.5)});
 const result=[];
 let offset=focus.x===null?null:Math.min(w-640,Math.max(0,Math.round(focus.x-320)));
 for(const lang of ['schinese','english']){
 const raw=await fetchArt('logo',lang);
 if(!raw||!(await sharp(raw).metadata()).hasAlpha)continue;
 const logo=await sharp(raw).trim({threshold:6}).png().toBuffer();
 const info=await sharp(logo).metadata();
 if(info.width<64||info.height<12)continue;
 const variants=[];
 for(const pos of (lang==='schinese'?['bottom','left','right','top']:['bottom','left','right'])){
 const centered=pos==='bottom'||pos==='top';
 const original=Number(id)===4115450&&lang==='schinese'&&pos==='bottom';
 const width=centered?(info.width/info.height>5?570:456):314;
 const {data,info:dim}=await sharp(logo).resize(width,centered?234:178,{fit:'inside'}).png().toBuffer({resolveWithObject:true});
 const left=centered?Math.round((640-dim.width)/2):pos==='left'?30:610-dim.width;
 const top=pos==='bottom'?(original?609:590)-dim.height:40;
 const ranked=boxes.map(b=>({...b,value:b.score-.45*energy(b.x+Math.floor(left/10),Math.floor(top/10),Math.ceil(dim.width/10),Math.ceil(dim.height/10))})).sort((a,b)=>b.value-a.value);
 offset??=Math.min(w-640,ranked[0].x*10);
 const best=ranked.find(b=>b.x===Math.round(offset/10))??ranked[0];
 const shade=Buffer.from('<svg width="640" height="640"><defs><linearGradient id="a" x2="0" y2="1"><stop offset="0" stop-opacity="0"/><stop offset="1" stop-opacity=".64"/></linearGradient></defs><rect width="640" height="420" y="220" fill="url(#a)" '+(pos==='bottom'?'':'transform="rotate(180 320 320)"')+'/></svg>');
 const out=await sharp(bg).extract({left:offset,top:0,width:640,height:640}).composite([{input:shade},{input:data,left,top}]).webp({quality:84}).toBuffer();
 variants.push({pos,lang,value:best.value+(pos==='bottom'?2:0),src:out.toString('base64')});
 }
 variants.sort((a,b)=>b.value-a.value);
 result.push(variants.find(x=>x.pos==='bottom'),variants.find(x=>x.pos==='left'||x.pos==='right')); if(lang==='schinese')result.push(variants.find(x=>x.pos==='top'));
 }
 if(result.length){rows[id]=result;stats.logo++;stats.generated++;stats.variants+=result.length;if(grid)stats.both++}
}
let cursor=0;
await Promise.all(Array.from({length:4},async()=>{while(cursor<games.length){let g=games[cursor++];try{await make(g)}catch{} }}));
if(process.argv.includes('--prepare'))process.exit(0);
for(const group of Object.values(rows))for(const item of group){
 const buf=Buffer.from(item.src,'base64');
 await sharp(buf).raw().toBuffer();
 item.hash=createHash('sha256').update(buf).digest('hex');
 await writeFile('composed/'+item.hash+'.webp',buf);
 delete item.src;
}
console.log('TEST',JSON.stringify(stats),rows[4115450]?.map(x=>x.lang+x.pos).join(','));
if(stats.generated<82||stats.variants<206||rows[4115450]?.length!==5)throw Error('no output');
await writeFile('steam-compositions.json',JSON.stringify(await encryptVault({rows},password,2)));
console.log('LAB_STATS bytes',(await readFile('steam-compositions.json')).length)
import sharp from 'sharp';
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process'
const stats={};async function get(url,json=false){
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
 const hero=await fetchArt('hero','english');
 if(!hero)return;
 const bg=await sharp(hero).resize({height:640}).removeAlpha().toColourspace('srgb').png().toBuffer();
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
 const best=ranked[0];
 const shade=Buffer.from('<svg width="640" height="640"><defs><linearGradient id="a" x2="0" y2="1"><stop offset="0" stop-opacity="0"/><stop offset="1" stop-opacity=".64"/></linearGradient></defs><rect width="640" height="420" y="220" fill="url(#a)" '+(pos==='bottom'?'':'transform="rotate(180 320 320)"')+'/></svg>');

 if(pos!=='bottom')continue;
 const old=original?Math.round((w-640)*.55):Math.min(w-640,best.x*10);
 await writeFile('hero.png',bg);
 const {x,box,label,opts}=JSON.parse(execFileSync('python',['detect.py'],{encoding:'utf8'}).trim().split('\n').pop());
 const next=x===null?old:Math.min(w-640,Math.max(0,Math.round(x-320)));
 console.log('TEST',id,w,old,next,label,box);
 console.log('TEST detections',JSON.stringify(opts));
 const tiles=[];
 for(const offset of [old,next]){
 const tile=await sharp(bg).extract({left:offset,top:0,width:640,height:640}).composite([{input:shade},{input:data,left,top}]).png().toBuffer();
 const idx=tiles.length;
 console.log("TEST actual match",idx,(await sharp(tile).webp({quality:84}).toBuffer()).equals(await readFile(idx?'new.webp':'old.webp')));
 tiles.push(await sharp(idx?'new.webp':'old.webp').resize(355).png().toBuffer());
 }
 const overlay=Buffer.from(`<svg width="${w}" height="640"><g stroke-width="8" fill="none"><rect x="${next+4}" y="4" width="632" height="632" stroke="#4affbb"/>${box?'<rect x="'+box[0]+'" y="'+box[1]+'" width="'+box[2]+'" height="'+box[3]+'" stroke="#ffcc33"/>':''}</g></svg>`);
 const annotated=await sharp(bg).composite([{input:overlay}]).png().toBuffer();
 const upper=await sharp(annotated).resize(720).png().toBuffer({resolveWithObject:true});
 const y=upper.info.height+10;
 await sharp({create:{width:720,height:y+355,channels:3,background:'#16191e'}}).composite([{input:upper.data,top:0,left:0},{input:tiles[0],top:y,left:0},{input:tiles[1],top:y,left:365}]).jpeg({quality:88}).toFile(id+'.jpg');
 return;
 }}console.log('TEST missing',id)}
for(const appid of [Number(await readFile('id','utf8'))])await make({appid});

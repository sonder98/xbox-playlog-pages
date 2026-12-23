import sharp from 'sharp';
import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const SIZE=448;
const rosette='M207 122 L207 95 Q207 84 218 84 L232 84 Q243 85 243 96 L242 122 Q249 125 255 128 L265 100 Q269 91 280 96 L291 103 Q299 108 295 118 L282 143 Q288 147 294 153 L307 131 Q312 125 320 131 L329 143 Q335 151 327 158 L304 173 Q307 179 309 183 L328 181 Q341 179 341 192 L341 207 Q340 217 331 218 L307 216 Q304 222 301 228 L325 240 Q333 245 327 254 L320 265 Q316 269 307 265 L289 251 Q286 257 281 263 L294 275 Q298 284 290 292 L279 301 Q269 307 262 296 L250 278 Q246 281 242 282 L241 302 Q239 313 229 313 L219 313 Q208 312 207 303 L207 282 Q200 280 196 277 L187 297 Q179 306 168 298 L157 291 Q152 285 157 276 L168 261 Q161 257 157 251 L137 265 Q129 271 122 262 L115 249 Q112 241 121 235 L145 225 Q142 220 141 215 L122 218 Q110 217 110 205 L110 192 Q110 181 121 180 L142 181 Q144 175 147 170 L125 157 Q117 152 123 142 L131 132 Q137 124 145 130 L161 151 Q165 146 170 142 L158 118 Q153 109 161 103 L173 96 Q184 91 189 103 L199 127 Z';
const mask=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="448" height="448" viewBox="0 0 448 448"><path d="M224 8 A216 216 0 1 1 223.99 8 Z M224 38 A186 186 0 1 0 224.01 38 Z" fill="white" fill-rule="evenodd"/><path d="M171 261 Q180 267 193 277 L211 285 L187 366 L164 330 L120 339 L153 267 Z M278 261 Q269 267 256 277 L238 285 L263 366 L284 330 L330 339 L296 267 Z" fill="white"/><path d="M175 250 L273 250 L284 280 L255 290 L194 290 L165 280 Z" fill="white"/><path d="'+rosette+'" fill="white"/></svg>');

export async function renderSteamMedal(source){
 const enhanced=await sharp(source).resize(SIZE,SIZE,{kernel:'lanczos3'}).sharpen({sigma:1.2,m1:.8,m2:1.6}).png().toBuffer();
 return sharp(enhanced).composite([{input:mask,blend:'dest-in'}]).webp({quality:90,alphaQuality:100,effort:6}).toBuffer();
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const source=new URL('../public/steam-perfect-game-medal.webp',import.meta.url);
 const target=new URL('../public/steam-perfect-game-medal-hollow.webp',import.meta.url);
 await writeFile(target,await renderSteamMedal(fileURLToPath(source)));
}

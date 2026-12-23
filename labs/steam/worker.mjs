const origin='https://raw.githubusercontent.com/sonder98/xbox-playlog-pages/refs/heads/data/steam-lab-web/';
const common={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"};
const types={js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',woff:'font/woff',woff2:'font/woff2',webp:'image/webp',png:'image/png',svg:'image/svg+xml',jpg:'image/jpeg',jpeg:'image/jpeg'};
export default {
 async fetch(request){
  const path=new URL(request.url).pathname;
  if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405,headers:{...common,Allow:'GET, HEAD'}});
  const asset=/^\/assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{6,}\.(js|css|woff2?|webp|png|svg|jpe?g)$/.exec(path);
  const file=path==='/'||path==='/index.html'?'index.html':path==='/steam-archive.json'?'steam-archive.json':asset?path.slice(1):null;
  if(!file)return new Response('Not found',{status:404,headers:common});
  try{
   const upstream=await fetch(origin+file,{method:request.method,redirect:'error',headers:{'Cache-Control':'no-cache'},cf:{cacheTtl:0,cacheEverything:false}});
   if(!upstream.ok)return new Response('Steam lab snapshot unavailable',{status:503,headers:common});
   const headers=new Headers(common);
   headers.set('Content-Type',asset?types[asset[1]]:file==='index.html'?'text/html; charset=utf-8':'application/json; charset=utf-8');
   if(asset)headers.set('Cache-Control','public, max-age=86400, immutable');
   return new Response(request.method==='HEAD'?null:upstream.body,{status:200,headers});
  }catch{return new Response('Steam lab snapshot unavailable',{status:503,headers:common});}
 }
};

const origin='https://raw.githubusercontent.com/sonder98/xbox-playlog-pages/refs/heads/data/steam-lab-web/';
const common={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"};
export default {
 async fetch(request){
  const path=new URL(request.url).pathname;
  if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405,headers:{...common,Allow:'GET, HEAD'}});
  const file=path==='/'||path==='/index.html'?'index.html':path==='/steam-archive.json'?'steam-archive.json':null;
  if(!file)return new Response('Not found',{status:404,headers:common});
  try{
   const upstream=await fetch(origin+file,{method:request.method,redirect:'error',headers:{'Cache-Control':'no-cache'},cf:{cacheTtl:0,cacheEverything:false}});
   if(!upstream.ok)return new Response('Steam lab snapshot unavailable',{status:503,headers:common});
   const headers=new Headers(common);
   headers.set('Content-Type',file==='index.html'?'text/html; charset=utf-8':'application/json; charset=utf-8');
   return new Response(request.method==='HEAD'?null:upstream.body,{status:200,headers});
  }catch{return new Response('Steam lab snapshot unavailable',{status:503,headers:common});}
 }
};

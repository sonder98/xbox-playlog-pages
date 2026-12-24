export default {async fetch(request){
 const url=new URL(request.url)
 if(['/api/cartridges/display','/api/cartridges/read','/api/cartridges/write','/api/cartridges/steam-covers/read','/api/cartridges/steam-covers/write'].includes(url.pathname)&&request.method==='POST'){
  const origin=request.headers.get('Origin')
  if(origin!=='https://gametime-sonder98.pages.dev')return new Response(null,{status:403})
  return fetch('https://playlog-cartridge-preferences.sonder98-playlog-3d9eb5.workers.dev'+url.pathname,{
   method:'POST',headers:{Origin:origin,'Content-Type':'text/plain;charset=UTF-8'},body:request.body,redirect:'manual'
  })
 }
 if(url.pathname==='/')return Response.redirect(url.origin+'/xbox-playlog-pages/'+url.search,302)
 if(!url.pathname.startsWith('/xbox-playlog-pages/'))return new Response('Not found',{status:404})
 if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405})
 const upstream=new URL('https://sonder98.github.io')
 upstream.pathname=url.pathname
 upstream.search=url.search
 const headers=new Headers()
 for(const key of ['Range','If-None-Match','If-Modified-Since'])if(request.headers.has(key))headers.set(key,request.headers.get(key))
 const asset=url.pathname.startsWith('/xbox-playlog-pages/assets/')
 const response=await fetch(upstream,{method:request.method,headers,redirect:'manual',...(asset?{}:{cache:'no-store'})})
 const out=new Response(response.body,response)
 out.headers.set('Cache-Control',asset&&response.ok?'public,max-age=86400':'no-cache')
 return out
}}

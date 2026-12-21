export default {async fetch(request){
 const url=new URL(request.url)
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

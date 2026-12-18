const base=self.registration.scope
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url)
  if(url.origin!==location.origin||url.href!==base+'share'||req.method!=='POST')return
  event.respondWith((async()=>{
    const id=crypto.randomUUID()
    const fd=await req.formData()
    if(fd.getAll('files').length){
      const cache=await caches.open('sharp-incoming')
      await cache.put(base+'incoming/'+id,new Response(fd))
    }
    return Response.redirect(base+'?share='+id,303)
  })())
})

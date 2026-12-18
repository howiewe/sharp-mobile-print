import {dpi,target} from './printer.js'
import {W,H,diffusion,raster,encode,form} from './pcl.js'
const $=s=>document.querySelector(s), el=id=>$('#'+id)
const canvas=$('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true})
canvas.width=W;canvas.height=H
const pages=[],input=$('[type=file]'),dialog=$('dialog')
let index=0,busy=false
const status=t=>el('status').textContent=t
for(let n=1;n<=5;n++)el('copies').add(new Option(n+' 份',n))
function sync(){
  const p=pages[index]
  for(const b of document.querySelectorAll('main button,main select'))b.disabled=busy
  el('next').disabled=busy||index>=pages.length-1
  el('prev').disabled=busy||!index
  $('fieldset').disabled=busy||!p
  el('send').disabled=busy||!p
  el('empty').hidden=!!p
  canvas.hidden=!p
  $('output').textContent=(p?index+1:0)+' / '+pages.length
  el('scale').value=p?.scale??100
  el('percent').textContent=el('scale').value+'%'
  el('list').textContent=p?'':'尚未加入文件'
  pages.forEach((item,i)=>{
    const row=document.createElement('div'),name=document.createElement('button'),remove=document.createElement('button')
    row.className='row'
    name.textContent=(i+1)+'. '+item.name
    name.className=i===index?'active':''
    remove.textContent='×'
    remove.className='link'
    remove.setAttribute('aria-label','移除第 '+(i+1)+' 頁')
    name.disabled=remove.disabled=busy
    name.onclick=()=>{index=i;preview()}
    remove.onclick=()=>{
      pages.splice(i,1)
      if(!pages.some(x=>x.source===item.source))item.source.destroy?.()
      index=Math.max(0,Math.min(index-(i<index?1:0),pages.length-1))
      preview()
    }
    row.append(name,remove);el('list').append(row)
  })
}
async function render(p){
  let img,docPage
  const turn=p.angle%180!==0
  const w=turn?H:W,h=turn?W:H
  if(p.pdf){
    docPage=await p.source.getPage(p.num)
    const v=docPage.getViewport({scale:1})
    const viewport=docPage.getViewport({scale:Math.min(w/v.width,h/v.height)})
    img=document.createElement('canvas')
    img.width=Math.ceil(viewport.width);img.height=Math.ceil(viewport.height)
    await docPage.render({canvasContext:img.getContext('2d'),viewport}).promise
  }else{
    img=new Image()
    const url=URL.createObjectURL(p.source)
    try{img.src=url;await img.decode()}finally{URL.revokeObjectURL(url)}
  }
  ctx.fillStyle='white';ctx.fillRect(0,0,W,H)
  ctx.save()
  ctx.translate(W/2,H/2);ctx.rotate(p.angle*Math.PI/180)
  const k=Math.min(w/img.width,h/img.height)*p.scale/100
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(img,-img.width*k/2,-img.height*k/2,img.width*k,img.height*k)
  ctx.restore()
  if(docPage){img.width=0;docPage.cleanup()}
  return raster(ctx)
}
// Render at print resolution in horizontal strips, preserving dither errors across seams.
async function printPage(p,resolution){
  if(resolution===300)return render(p)
  const width=W*2,height=H*2,strip=document.createElement('canvas')
  const g=strip.getContext('2d',{willReadFrequently:true})
  const state=diffusion(width),bits=new Uint8Array(width*height/8)
  const turn=p.angle%180!==0
  const w=turn?height:width,h=turn?width:height
  let pdf,img,viewport
  if(p.pdf){
    pdf=await p.source.getPage(p.num)
    const v=pdf.getViewport({scale:1})
    viewport=pdf.getViewport({scale:Math.min(w/v.width,h/v.height)*p.scale/100})
  }else{
    img=new Image()
    const url=URL.createObjectURL(p.source)
    try{img.src=url;await img.decode()}finally{URL.revokeObjectURL(url)}
  }
  const k=img?Math.min(w/img.width,h/img.height)*p.scale/100:1
  const dw=img?img.width*k:viewport.width,dh=img?img.height*k:viewport.height
  strip.width=width
  try{
    for(let y=0;y<height;y+=1570){
      strip.height=1570
      g.fillStyle='white';g.fillRect(0,0,width,strip.height)
      g.translate(width/2,height/2-y)
      g.rotate(p.angle*Math.PI/180)
      g.translate(-dw/2,-dh/2)
      if(pdf){
        const m=g.getTransform()
        g.resetTransform()
        await pdf.render({canvasContext:g,viewport,transform:[m.a,m.b,m.c,m.d,m.e,m.f]}).promise
      }else{
        g.imageSmoothingQuality='high'
        g.drawImage(img,0,0,dw,dh)
      }
      bits.set(raster(g,state,false),y*width/8)
      await new Promise(resolve=>setTimeout(resolve,0))
    }
    return bits
  }finally{strip.width=0;pdf?.cleanup()}
}
async function run(fn){
  if(busy)return
  busy=true;sync()
  try{await fn()}catch(e){console.error(e);status(e.message||'無法開啟，請檢查檔案。')}
  finally{busy=false;sync()}
}
function preview(){
  return run(async()=>{
    if(pages.length)await render(pages[index])
    status('檔案在本機處理，確認後才送印。')
  })
}
function add(files){
  return run(async()=>{
    const start=pages.length,errors=[]
    for(let source of files){
      try{
        status('正在讀取 '+source.name)
        const name=source.name
        if(source.type==='application/pdf'||/\.pdf$/i.test(name)){
          const pdf=await import('pdfjs-dist')
          pdf.GlobalWorkerOptions.workerSrc=(await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
          const doc=await pdf.getDocument({data:await source.arrayBuffer(),isEvalSupported:false}).promise
          if(pages.length+doc.numPages>20){await doc.destroy();throw Error('頁數超過限制')}
          for(let num=1;num<=doc.numPages;num++)pages.push({name:name+' · '+num,pdf:true,source:doc,num,angle:0,scale:100})
        }else{
          if(pages.length>=20)throw Error('頁數超過限制')
          if(/\.hei[cf]$/i.test(name)||/image\/hei[cf]/.test(source.type)){
            const {heicTo}=await import('heic-to')
            source=await heicTo({blob:source,type:'image/png'})
          }
          if(!/^image\/(jpeg|png|webp|bmp)$/i.test(source.type))throw Error('不支援的格式')
          const page={source,name,angle:0,scale:100}
          await render(page)
          pages.push(page)
        }
      }catch(e){console.warn(e);errors.push(source.name)}
    }
    if(pages.length>start)index=start
    if(pages.length)await render(pages[index])
    status(errors.length?'無法加入 '+errors.join('、')+'。請確認格式、密碼或總頁數（最多 20 頁）。':'已加入文件，尚未送印。')
  })
}
for(const button of document.querySelectorAll('.pick'))button.onclick=()=>input.click()
input.onchange=()=>{add([...input.files]);input.value=''}
el('prev').onclick=()=>{index--;preview()}
el('next').onclick=()=>{index++;preview()}
el('rotate').onclick=()=>{const p=pages[index];p.angle=(p.angle+90)%360;preview()}
el('reset').onclick=()=>{Object.assign(pages[index],{angle:0,scale:100});preview()}
el('scale').oninput=e=>el('percent').textContent=e.target.value+'%'
el('scale').onchange=e=>{pages[index].scale=+e.target.value;preview()}
const copies=()=>Number(el('copies').value)
function output(ip,resolution){
  return run(async()=>{
    const data=[]
    try{
      for(const p of pages){
        status('產生列印資料中 '+(data.length+1)+' / '+pages.length)
        data.push(await printPage(p,resolution))
      }
    }finally{await render(pages[index])}
    const blob=encode(data,copies(),resolution)

      try{
        await fetch('http://'+ip+'/submit_print.html',{method:'POST',mode:'no-cors',credentials:'omit',body:form(blob),signal:AbortSignal.timeout(45000)})
        status('已發出請求，無法確認是否接收。請先查看影印機，避免重複送印。')
      }catch{status('無法確認傳送結果，請先查看影印機和網路，避免重複送印。')}
  })
}
let job
el('send').onclick=()=>{
  if(!target){status('正在尋找印表機，請稍候再試。');return}
  job={host:target,resolution:dpi}
  el('destination').textContent=target+' · '+dpi+' DPI'
  el('summary').textContent=pages.length+' 頁 × '+copies()+' 份，共 '+pages.length*copies()+' 張 A4'
  dialog.showModal()
}
el('cancel').onclick=()=>dialog.close()
el('confirm').onclick=()=>{
  if(!dialog.open)return
  dialog.close()
  output(job.host,job.resolution)
}
sync()
if('serviceWorker' in navigator && import.meta.env.PROD)navigator.serviceWorker.register('./sw.js')
async function shared(){
  const key=new URLSearchParams(location.search).get('share')
  if(!key)return
  history.replaceState(null,'',location.pathname)
  const cache=await caches.open('sharp-incoming')
  const path='./incoming/'+encodeURIComponent(key)
  const response=await cache.match(path)
  if(!response)return status('沒有收到檔案，請從相簿分享原圖。')
  const fd=await response.formData()
  await cache.delete(path)
  await add(fd.getAll('files'))
}
shared().catch(()=>status('讀取分享失敗，請重新選檔。'))

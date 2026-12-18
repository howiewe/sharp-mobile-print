import {area,box,density,invalid,init,ratio,mode,reset,clamp} from './layout.js'
import {dpi,target} from './printer.js'
import {W,H,diffusion,raster,encode,form} from './pcl.js'
const $=s=>document.querySelector(s), el=id=>$('#'+id)
const canvas=$('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true})
canvas.width=W/3;canvas.height=Math.round(H/3)
const pages=[],input=$('[type=file]'),dialog=$('dialog')
let index=0,busy=false
const status=t=>{el('status').textContent=t;el('status').hidden=!t}
for(let n=1;n<=5;n++)el('copies').add(new Option(n+' 份',n))
function sync(){
  const p=pages[index]
  for(const b of document.querySelectorAll('main button,main select'))b.disabled=busy
  el('next').disabled=busy||index>=pages.length-1
  el('prev').disabled=busy||!index
  $('fieldset').disabled=busy||!p
  if(!p)bitmap=null
  el('settings').disabled=busy
  el('send').disabled=busy||!p
  el('empty').hidden=!!p
  canvas.hidden=!p
  $('output').textContent=(p?index+1:0)+' / '+pages.length
  display()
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
let bitmap
const fields=$('fieldset')
const pointers=new Map()
let gesture,lastTap
function display(editing=false){
  const p=pages[index]
  fields.hidden=!p
  const bad=pages.findIndex(invalid)
  el('send').disabled=busy||!p||bad!==-1||!bitmap
  if(!p)return
  const error=invalid(p)
  el('fix').hidden=bad===-1
  el('hint').className=bad!==-1?'warn':''
  el('hint').textContent=bad!==-1?
    '第 '+(bad+1)+' 頁尺寸無效或超出範圍。可印上限 195.07 × 265.85 mm，請調整後再列印。':
    !p.original&&p.mode==='fit'?'無原始尺寸，已符合頁面。':
    p.mode==='original'?'原始尺寸 · 可拖曳移動':
    '拖曳移動 · 雙指縮放 · 雙擊置中'
  for(const [id,key] of [['originalSize','original'],['fit','fit'],['custom','custom']])
    el(id).setAttribute('aria-pressed',p.mode===key)
  el('originalSize').disabled=!p.original
  el('lock').title=p.locked?'解除比例鎖定':'鎖定寬高比例'
  el('lock').setAttribute('aria-pressed',p.locked)
  for(const k of ['w','h'])if(!editing||document.activeElement!==el(k))
    el(k).value=p[k]?Number(p[k].toFixed(2)):''
  if(!bitmap)return
  clamp(p)
  const {cx,cy,dw,dh}=box(p,canvas.width/area[0])
  ctx.clearRect(0,0,canvas.width,canvas.height)
  if(!p.w||!p.h)return
  ctx.save()
  ctx.translate(cx,cy);ctx.rotate(p.angle*Math.PI/180)
  ctx.drawImage(bitmap,-dw/2,-dh/2,dw,dh)
  ctx.restore()
  ctx.strokeStyle=error?'#b53522':'#15857c'
  ctx.lineWidth=3
  const unit=canvas.width/area[0]
  ctx.strokeRect(cx-p.w*unit/2,cy-p.h*unit/2,p.w*unit,p.h*unit)
  if(pointers.size){
    if(!p.x)ctx.fillRect(cx,0,2,canvas.height)
    if(!p.y)ctx.fillRect(0,cy,canvas.width,2)
  }
}
async function decode(source){
  const img=new Image(),url=URL.createObjectURL(source)
  try{img.src=url;await img.decode();return img}finally{URL.revokeObjectURL(url)}
}
async function render(p){
  bitmap=null
  if(p.pdf){
    const pdf=await p.source.getPage(p.num)
    const v=pdf.getViewport({scale:1})
    const viewport=pdf.getViewport({scale:1200/Math.max(v.width,v.height)})
    const c=document.createElement('canvas')
    c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height)
    await pdf.render({canvasContext:c.getContext('2d'),viewport}).promise
    pdf.cleanup()
    bitmap=c
  }else bitmap=await decode(p.source)
}
// Render at print resolution in horizontal strips, preserving dither errors across seams.
async function printPage(p,resolution){
  const width=W*resolution/300,height=H*resolution/300,strip=document.createElement('canvas')
  const g=strip.getContext('2d',{willReadFrequently:true})
  const state=diffusion(width),bits=new Uint8Array(width*height/8)
  const {cx,cy,dw,dh}=box(p,resolution/25.4)
  let pdf,img,viewport
  if(p.pdf){
    pdf=await p.source.getPage(p.num)
    viewport=pdf.getViewport({scale:dw/pdf.getViewport({scale:1}).width})
  }else img=await decode(p.source)
  strip.width=width
  try{
    for(let y=0;y<height;y+=1570){
      strip.height=1570
      g.fillStyle='white';g.fillRect(0,0,width,strip.height)
      g.translate(cx,cy-y)
      g.rotate(p.angle*Math.PI/180)
      g.translate(-dw/2,-dh/2)
      if(pdf){
        g.scale(1,dh/viewport.height)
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
    status('')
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
          const batch=[]
          for(let num=1;num<=doc.numPages;num++){
            const v=(await doc.getPage(num)).getViewport({scale:1})
            batch.push(init({name:name+' · '+num,pdf:true,source:doc,num},v.width,v.height,72))
          }
          pages.push(...batch)
        }else{
          if(pages.length>=20)throw Error('頁數超過限制')
          if(/\.hei[cf]$/i.test(name)||/image\/hei[cf]/.test(source.type)){
            const {heicTo}=await import('heic-to')
            source=await heicTo({blob:source,type:'image/png'})
          }
          if(!/^image\/(jpeg|png|webp|bmp)$/i.test(source.type))throw Error('不支援的格式')
          const img=await decode(source)
          pages.push(init({source,name},img.width,img.height,await density(source)))
        }
      }catch(e){console.warn(e);errors.push(source.name)}
    }
    if(pages.length>start)index=start
    if(pages.length)await render(pages[index])
    if(pages.length>start&&matchMedia('(max-width:760px)').matches)
      requestAnimationFrame(()=>$('section').scrollIntoView({block:'start'}))
    status(errors.length?'無法加入 '+errors.join('、')+'。請確認格式、密碼或總頁數（最多 20 頁）。':'')
  })
}
for(const button of document.querySelectorAll('.pick'))button.onclick=()=>input.click()
input.onchange=()=>{add([...input.files]);input.value=''}
el('prev').onclick=()=>{index--;preview()}
el('next').onclick=()=>{index++;preview()}
for(const [id,key] of [['originalSize','original'],['fit','fit'],['custom','custom']])
  el(id).onclick=()=>{mode(pages[index],key);display()}
el('fix').onclick=()=>{for(const p of pages)if(invalid(p))mode(p,'fit');display()}
el('rotate').onclick=()=>{
  const p=pages[index]
  p.angle=(p.angle+90)%360
  if(p.mode==='fit')mode(p,'fit')
  else [p.w,p.h]=[p.h,p.w]
  display()
}
el('reset').onclick=()=>{reset(pages[index]);display()}
el('center').onclick=()=>{Object.assign(pages[index],{x:0,y:0});display()}
el('lock').onclick=()=>{
  const p=pages[index]
  p.locked=!p.locked
  p.mode='custom'
  if(p.locked)p.h=p.w/ratio(p)
  display()
}
for(const k of ['w','h']){
  el(k).oninput=()=>{
    const p=pages[index]
    p.mode='custom'
    p[k]=Math.max(0,Number(el(k).value)||0)
    if(p.locked){
      if(k==='w')p.h=p.w/ratio(p)
      else p.w=p.h*ratio(p)
    }
    display(true)
  }
}
function point(){
  const [a,b=a]=pointers.values()
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)}
}
function anchor(){
  const p=pages[index]
  gesture={page:p,start:point(),x:p.x,y:p.y,w:p.w,h:p.h,moved:pointers.size>1}
}
canvas.onpointerdown=e=>{
  if(busy||pointers.size>=2||invalid(pages[index]))return
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId,e)
  anchor()
}
canvas.onpointermove=e=>{
  if(!pointers.has(e.pointerId)||busy||gesture.page!==pages[index])return
  pointers.set(e.pointerId,e)
  const {page:p,start,x,y,w,h}=gesture,now=point()
  const u=area[0]/canvas.getBoundingClientRect().width
  if(start.d&&p.mode!=='original'){
    const k=Math.min(area[0]/w,area[1]/h,Math.max(0.1/w,0.1/h,now.d/start.d))
    p.w=w*k;p.h=h*k;p.mode='custom'
  }
  const snap=n=>Math.abs(n)<4*u?0:n
  p.x=snap(x+(now.x-start.x)*u);p.y=snap(y+(now.y-start.y)*u)
  if(Math.hypot(now.x-start.x,now.y-start.y)>4)gesture.moved=true
  display()
}
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
  if(!pointers.delete(e.pointerId))return
  if(pointers.size){anchor();gesture.moved=true;return}
  if(!gesture.moved&&e.type==='pointerup'&&lastTap?.page===pages[index]&&e.timeStamp-lastTap.time<350&&Math.hypot(e.x-lastTap.x,e.y-lastTap.y)<24){
    el('center').click();lastTap=null
  }else lastTap=gesture.moved?null:{time:e.timeStamp,x:e.x,y:e.y,page:pages[index]}
  display()
}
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
        status('已發出請求，請確認出紙，勿重複送印。')
      }catch{status('無法確認傳送結果，請先查看影印機和網路，避免重複送印。')}
  })
}
let job
el('send').onclick=()=>{
  if(pages.some(invalid))return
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

// Never inspect the clipboard on page load. iOS requires a user gesture.
function handoff(){
  if(location.hash!=='#paste')return
  history.replaceState(null,'',location.pathname+location.search)
  el('handoff').hidden=false
  el('manualPaste').hidden=true
  el('pasteNote').textContent='從 iPhone 捷徑加入'
  el('handoff').scrollIntoView()
}
window.addEventListener('hashchange',handoff)
handoff()
async function importClipboard(files){
  if(!files.length||busy)throw Error()
  const before=pages.length
  await add(files)
  if(pages.length===before)throw Error()
  el('handoff').hidden=true
}
el('pasteImage').onclick=async()=>{
  el('pasteImage').disabled=true
  try{
    const items=await navigator.clipboard.read()
    const files=[]
    for(const item of items){
      const type=item.types.find(t=>/^image\/(png|jpeg|webp|heic|heif)$/i.test(t))
      if(type)files.push(new File([await item.getType(type)],'捷徑圖片.'+type.split('/')[1],{type}))
    }
    await importClipboard(files)
  }catch{
    el('pasteNote').textContent='未讀到圖片，請手動貼上或選檔。'
    el('manualPaste').hidden=false
  }finally{el('pasteImage').disabled=false}
}
el('manualPaste').onbeforeinput=e=>e.preventDefault()
el('manualPaste').ondrop=e=>e.preventDefault()
el('manualPaste').onpaste=e=>{
  e.preventDefault()
  importClipboard([...e.clipboardData.files].filter(f=>f.type.startsWith('image/')))
    .catch(()=>{el('pasteNote').textContent='請重新分享圖片或選檔。'})
}

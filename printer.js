const el=id=>document.getElementById(id)
const name='mx-m316n--9501081800.local', fallback='192.168.1.199'
const lamp=el('lamp'),prefs=el('prefs'),clip=el('clip'),panel=el('panel')
function valid(ip){
  const parts=ip.split('.'),[a,b]=parts.map(Number)
  return parts.length===4&&parts.every(v=>/^(0|[1-9][0-9]{0,2})$/.test(v)&&+v<256)&&
    (a===10||a===192&&b===168||a===172&&b>=16&&b<=31)
}
let manual=localStorage.getItem('sharp-printer-ip')||''
if(!valid(manual))manual=''
export let dpi=localStorage.getItem('sharp-dpi')==='300'?300:600
export let target=''
let generation=0
function probe(file,w,h){
  return new Promise(resolve=>{
    const image=new Image()
    const timer=setTimeout(()=>resolve(false),6000)
    image.referrerPolicy='no-referrer'
    image.onload=image.onerror=()=>{
      clearTimeout(timer)
      resolve(image.naturalWidth===w&&image.naturalHeight===h)
    }
    image.src='http://'+name+'/'+file+'?check='+Date.now()
  })
}
function fit(){
  const frame=clip.firstChild
  if(!frame)return
  const scale=clip.clientWidth/352
  clip.style.height=318*scale+'px'
  frame.style.transform='scale('+scale+') translate(-201px,-147px)'
}
new ResizeObserver(fit).observe(clip)
function refresh(){
  clip.replaceChildren()
  clip.style.height='0px'
  el('original').hidden=!target
  if(!panel.open||!target)return
  const url='http://'+target+'/device_status.html'
  el('original').href=url
  const frame=document.createElement('iframe')
  frame.title='SHARP 紙匣、接紙盤與碳粉'
  frame.width=595;frame.height=1000
  frame.setAttribute('sandbox','')
  frame.setAttribute('scrolling','no')
  frame.inert=true;frame.tabIndex=-1
  frame.referrerPolicy='no-referrer'
  frame.src=url
  clip.append(frame)
  fit()
}
async function discover(){
  const seq=++generation
  el('quality').textContent=dpi+' DPI'
  target=''
  lamp.textContent='正在尋找印表機…'
  delete lamp.dataset.state
  refresh()
  const found=!manual&&(await Promise.all([probe('logo.gif',102,15),probe('body.png',128,112)])).every(Boolean)
  if(seq!==generation)return
  target=manual||(found?name:fallback)
  lamp.dataset.state=found?'found':'ip'
  lamp.textContent=found?'自動找到 · 設備有回應':(manual?'手動 IP':'使用預設 IP')+' · '+target
  refresh()
}
panel.ontoggle=refresh
el('refresh').onclick=discover
el('settings').onclick=el('quality').onclick=()=>{
  el('ip').value=manual
  el('dpi').value=dpi
  el('invalid').textContent=''
  prefs.showModal()
}
el('auto').onclick=()=>{el('ip').value='';el('invalid').textContent=''}
el('dismiss').onclick=()=>prefs.close()
el('apply').onclick=()=>{
  const ip=el('ip').value.trim()
  if(ip&&!valid(ip)){
    el('invalid').textContent='請輸入有效的區域網路 IPv4 位址。'
    return
  }
  manual=ip
  dpi=Number(el('dpi').value)
  localStorage.setItem('sharp-printer-ip',manual)
  localStorage.setItem('sharp-dpi',dpi)
  prefs.close()
  discover()
}
discover()

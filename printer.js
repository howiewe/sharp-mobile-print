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
function probe(host,file,w,h){
  return new Promise(resolve=>{
    const image=new Image()
    const timer=setTimeout(()=>resolve(false),6000)
    image.referrerPolicy='no-referrer'
    image.onload=image.onerror=()=>{
      clearTimeout(timer)
      resolve(image.naturalWidth===w&&image.naturalHeight===h)
    }
    image.src='http://'+host+'/'+file+'?check='+Date.now()
  })
}
async function detected(host){
  const results=await Promise.all([probe(host,'logo.gif',102,15),probe(host,'body.png',128,112)])
  return results.every(Boolean)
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
  const hosts=manual?[manual]:[name,fallback]
  // Start both checks together, preserving hostname priority for the destination.
  const checks=hosts.map(detected)
  let found=false
  for(const [i,check] of checks.entries()){
    if(await check){
      if(seq!==generation)return
      target=hosts[i]
      found=true
      break
    }
  }
  if(seq!==generation)return
  if(!found)target=manual||fallback
  lamp.dataset.state=found?'found':'missing'
  lamp.textContent=found?'已偵測到':'未偵測到'
  refresh()
}
const retry=el('retry'),access=el('access'),hint=el('accessHint')
const labels={granted:'已允許',denied:'已封鎖',prompt:'尚未確認',unknown:'無法查詢'}
const iOS=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
let permission
async function checkPermission(){
  for(const name of ['local-network','local-network-access']){
    try{
      if(permission)permission.onchange=null
      permission=await navigator.permissions.query({name})
      permission.onchange=()=>{
        showPermission()
        if(permission.state==='granted'&&!retry.disabled)discover()
      }
      break
    }catch{} // Safari and older Chrome may not expose a permission descriptor.
  }
  showPermission()
}
function showPermission(){
  const state=permission?.state||'unknown'
  if(iOS&&['prompt','unknown'].includes(state)){
    access.textContent='連線檢查'
    hint.textContent='Safari 可能不顯示授權視窗，可直接檢查連線。'
    return
  }
  access.textContent=labels[state]
  hint.textContent=state==='denied'?'請在瀏覽器的網站設定中允許區網存取。':
    state==='unknown'?'此瀏覽器可直接測試連線，可能不會跳出詢問。':''
}
retry.onclick=async()=>{
  retry.disabled=true
  retry.textContent='檢查中…'
  hint.textContent=''
  try{
    // Start the real read-only request in the click handler for user activation.
    await discover()
    await checkPermission()
    const found=lamp.dataset.state==='found'
    if(permission?.state!=='denied'){
      hint.textContent=found?'已偵測到印表機。':'未偵測到，請確認 Wi-Fi 與印表機。'
      if(!iOS&&!found&&permission?.state==='prompt')hint.textContent='未偵測到。若出現權限提示，請選「允許」。'
    }
  }finally{
    retry.disabled=false
    retry.textContent='檢查並請求區網權限'
  }
}
window.addEventListener('pageshow',()=>{if(prefs.open)checkPermission()})
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&prefs.open)checkPermission()
})
panel.ontoggle=refresh
el('refresh').onclick=discover
el('settings').onclick=el('quality').onclick=()=>{
  el('ip').value=manual
  el('dpi').value=dpi
  el('invalid').textContent=''
  el('advanced').open=false
  checkPermission()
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

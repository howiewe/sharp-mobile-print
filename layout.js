import exifr from 'exifr'
import {W,H} from './pcl.js'
export const area=[W*25.4/300,H*25.4/300]
export async function density(file){
  try{
    const tags=await exifr.parse(file,{pick:['XResolution','YResolution','ResolutionUnit'],translateValues:false})
    if(tags?.XResolution===tags?.YResolution&&tags?.XResolution>1&&[2,3].includes(tags.ResolutionUnit))
      return tags.XResolution*(tags.ResolutionUnit===3?2.54:1)
  }catch{}
  const v=new DataView(await file.slice(0,65536).arrayBuffer())
  if(v.byteLength<20)return
  if(v.getUint32(6)===0x4a464946&&v.getUint16(14)===v.getUint16(16)&&[1,2].includes(v.getUint8(13)))
    return v.getUint16(14)*(v.getUint8(13)===2?2.54:1)
  if(v.getUint32(0)===0x89504e47){
    for(let i=8;i+17<=v.byteLength;i+=12+v.getUint32(i)){
      if(v.getUint32(i+4)===0x70485973&&v.getUint8(i+16)===1&&v.getUint32(i+8)===v.getUint32(i+12))
        return v.getUint32(i+8)*0.0254
    }
  }
}
export function init(p,w,h,dpi){
  p.ratio=w/h
  p.original=dpi>1?[w*25.4/dpi,h*25.4/dpi]:null
  reset(p)
  return p
}
export function ratio(p){return p.angle%180?1/p.ratio:p.ratio}
export function reset(p){
  Object.assign(p,{angle:0,locked:true})
  mode(p,p.original?'original':'fit')
}
export function mode(p,value){
  p.mode=value
  if(value==='custom')return
  p.x=p.y=0
  p.locked=true
  if(value==='original'){
    const [w,h]=p.original
    p.w=p.angle%180?h:w;p.h=p.angle%180?w:h
  }else{
    p.w=Math.min(area[0],area[1]*ratio(p))
    p.h=p.w/ratio(p)
  }
}
export function invalid(p){
  return !(p.w>=0.1&&p.h>=0.1&&p.w<=area[0]+1e-7&&p.h<=area[1]+1e-7)
}
export function clamp(p){
  for(const [key,size,max] of [['x',p.w,area[0]],['y',p.h,area[1]]]){
    const limit=Math.max(0,(max-size)/2)
    p[key]=Math.max(-limit,Math.min(limit,p[key]))
  }
}
// Common geometry for screen pixels and both printer resolutions.
export function box(p,px){
  return {cx:(area[0]/2+p.x)*px,cy:(area[1]/2+p.y)*px,
    dw:(p.angle%180?p.h:p.w)*px,dh:(p.angle%180?p.w:p.h)*px}
}

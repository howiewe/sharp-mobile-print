// 300 dpi, A4 portrait. Allow for the PCL logical page's horizontal offset.
export const W=2304,H=3140
const esc='\x1b'
export function diffusion(width){
  return {row:new Float32Array(width+2),next:new Float32Array(width+2)}
}
export function raster(ctx,state=diffusion(ctx.canvas.width),preview=true){
  const {width:W,height:H}=ctx.canvas
  const image=ctx.getImageData(0,0,W,H), d=image.data
  const bits=new Uint8Array(W*H/8)
  // Floyd–Steinberg error diffusion, black pixels use the most significant bit first.
  let {row,next}=state
  for(let y=0;y<H;y++){
    for(let x=0;x<W;x++){
      const p=y*W+x,i=p*4
      const gray=.299*d[i]+.587*d[i+1]+.114*d[i+2]+row[x+1]
      const out=gray<128?0:255
      if(!out)bits[p>>3]|=128>>(p&7)
      d[i]=d[i+1]=d[i+2]=out
      const error=(gray-out)/16
      row[x+2]+=7*error
      next[x]+=3*error
      next[x+1]+=5*error
      next[x+2]+=error
    }
    ;[row,next]=[next,row]
    next.fill(0)
  }
  state.row=row;state.next=next
  if(preview)ctx.putImageData(image,0,0)
  return bits
}
export function encode(pages,copies,dpi=300){
  const W=2304*dpi/300,H=3140*dpi/300
  const parts=[esc+'E'+esc+'&l26A'+esc+'&l0O'+esc+'&l0S'+esc+'&l0E'+esc+'&u300D']
  const command=new TextEncoder().encode(esc+'*b'+W/8+'W')
  for(const page of pages){
    const bytes=new Uint8Array((command.length+W/8)*H)
    for(let y=0;y<H;y++){
      const offset=y*(command.length+W/8)
      bytes.set(command,offset)
      bytes.set(page.subarray(y*W/8,(y+1)*W/8),offset+command.length)
    }
    parts.push(esc+'*p13X'+esc+'*p184Y'+esc+'*t'+dpi+'R'+esc+'*r'+W+'S'+esc+'*r'+H+'T'+esc+'*r1A'+esc+'*b0M',bytes,esc+'*rB\f')
  }
  const set=new Blob(parts.slice(1))
  return new Blob([parts[0],...Array(copies).fill(set),esc+'E'],{type:'application/vnd.hp-pcl'})
}

// Reproduce the MX-M316N form. The PCL stream already contains complete sets.
export function form(blob){
  const fd=new FormData()
  fd.set('submitprintwebchange','')
  fd.set('action','submitprintbtn')
  const values={2:'1',3:'0,0,1,'+'0,'.repeat(10),4:'40,',5:'40,',6:'1',14:'0'}
  for(let i=1;i<=24;i++)fd.set('ggt_hidden('+i+')',values[i]||'')
  for(const [k,v] of Object.entries({'ggt_textbox(2)':1,'ggt_select(3)':23,'ggt_select(4)':1,'ggt_select(5)':1,'ggt_checkbox(6)':1,sumitPrintSetPjl:''}))fd.set(k,v)
  fd.set('SubmitPrintFile',blob,'pages.pcl')
  return fd
}

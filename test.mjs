import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {PDFDocument} from 'pdf-lib'
import {H,W,form} from './pcl.js'
const base=process.env.BASE_PATH||'/'
const server=await preview({base,preview:{host:'127.0.0.1',port:4288,strictPort:true}})
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:375,height:780}})
 const external=[]
 const hostname='mx-m316n--9501081800.local', ip='192.168.1.199'
 let responding=[]
 await page.route('**/*',route=>{
   if(route.request().url().startsWith('http://127.0.0.1:4288/'))return route.continue()
   const url=new URL(route.request().url())
   if(route.request().method()==='GET'&&[hostname,ip,'192.168.0.2'].includes(url.hostname)&&['/logo.gif','/body.png'].includes(url.pathname)){
     const [w,h]=responding.includes(url.hostname)?(url.pathname==='/logo.gif'?[102,15]:[128,112]):[1,1]
     return route.fulfill({contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"/>`})
   }
   external.push(route.request().url());return route.abort()
 })
 page.on('pageerror',console.error)
 page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.text())})
 for(const hosts of [[],[hostname],[ip],[hostname,ip]]){
   responding=hosts
   await page.goto('http://127.0.0.1:4288'+base)
   await page.waitForSelector('#lamp[data-state]')
   assert.equal(await page.getAttribute('#lamp','data-state'),hosts.length?'found':'missing')
   assert.equal(await page.textContent('#lamp'),hosts.length?'已偵測到':'未偵測到')
 }
 assert.equal(await page.textContent('#quality'),'600 DPI')
 await page.click('#settings')
 await page.selectOption('#dpi','300')
 await page.click('#retry')
 await page.waitForSelector('#retry:enabled')
 assert(await page.isVisible('#access'))
 await page.click('#advanced summary')
 await page.fill('#ip','192.168.0.2')
 await page.click('#apply')
 await page.reload()
 await page.waitForSelector('#lamp[data-state=missing]')
 assert.equal(await page.textContent('#quality'),'300 DPI')
 await page.click('#quality')
 await page.selectOption('#dpi','600')
 await page.click('#apply')
 const ready=()=>page.waitForSelector('#send:enabled')
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await page.setInputFiles('input[type=file]','public/icon192.png')
 await ready()
 await page.click('#rotate')
 await ready()
 await page.fill('#w','70')
 assert.equal(await page.inputValue('#h'),'70')
 assert(await page.isVisible('#lock .closed'))
 assert(!await page.isVisible('#lock .open'))
 await page.click('#lock')
 assert(await page.isVisible('#lock .open'))
 assert(!await page.isVisible('#lock .closed'))
 await page.fill('#h','50')
 assert.equal(await page.inputValue('#w'),'70')
 await page.fill('#w','250')
 assert(await page.isDisabled('#send'))
 await page.fill('#w','70')
 const bounds=await page.locator('canvas').boundingBox()
 const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2
 await page.mouse.move(x,y)
 await page.mouse.down()
 await page.mouse.move(x+60,y+40)
 await page.mouse.up()
 await page.click('#center')
 const pdf=await PDFDocument.create()
 for(const t of ['One','Two'])pdf.addPage().drawText(t,{x:80,y:300})
 await page.setInputFiles('input[type=file]',{name:'test.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())})
 await page.waitForSelector('#fix:enabled')
 assert.equal(await page.getAttribute('#originalSize','aria-pressed'),'true')
 assert(await page.isDisabled('#send'))
 await page.click('#fix')
 await ready()
 assert.equal(await page.textContent('output'),'2 / 3')
 await page.selectOption('#copies','2')
 await page.click('#send')
 await page.click('#cancel')
 assert.deepEqual(external,[])
 // Replace fetch before confirmation. The test never contacts a printer.
 await page.evaluate(()=>{
   window.fetch=async(url,opts)=>{
     if(url!=='http://192.168.0.2/submit_print.html')throw Error('unexpected address')
     window.lastSize=opts.body.get('SubmitPrintFile').size
     window.payload=URL.createObjectURL(opts.body.get('SubmitPrintFile'))
     return new Response()
   }
 })
 await page.click('#send')
 await page.click('#confirm')
 await ready()
 const dl=page.waitForEvent('download')
 await page.evaluate(()=>{const a=document.createElement('a');a.href=window.payload;a.download='test.pcl';a.click()})
 const bytes=await fs.readFile(await (await dl).path())
 assert(bytes.includes(Buffer.from('\x1b*t600R')))
 const rows=bytes.toString('latin1').split('\x1b*b'+W/4+'W')
 assert.equal(rows.length,12*H+1)
 assert.equal(rows.filter(r=>r.includes('\x1b*rB\f')).length,6)
 for(let i=0;i<6;i++)assert(rows.slice(i*2*H+1,(i+1)*2*H+1).some(r=>/[^\x00]/.test(r.slice(0,W/4))))
 assert.equal(form(new Blob([bytes])).get('SubmitPrintFile').size,bytes.length)
 await page.click('#settings')
 await page.selectOption('#dpi','300')
 await page.click('#apply')
 await page.selectOption('#copies','1')
 await page.click('#send')
 await page.click('#confirm')
 await ready()
 const size=await page.evaluate(()=>window.lastSize)
 assert(size>3*H*(W/8+7)&&size<3*H*(W/8+7)+500)
 assert.deepEqual(external,[])
 await page.evaluate(async()=>{await navigator.serviceWorker.ready})
 await page.reload()
 await page.evaluate(async()=>{
   const data=new DataTransfer()
   data.items.add(new File([await (await fetch('./icon192.png')).blob()],'shared.png',{type:'image/png'}))
   const f=document.createElement('form'),i=document.createElement('input')
   f.method='post';f.action='./share';f.enctype='multipart/form-data'
   i.type='file';i.name='files';i.files=data.files
   f.append(i);document.body.append(f);f.submit()
 })
 await page.waitForSelector('#list button.active:has-text("shared.png")',{timeout:5000})
 await ready()
 assert.deepEqual(external,[])
 console.log('PASS: simulated share target')
 console.log('PASS: mobile layout, PNG, rotation, scale, PDF, cancel, 6 PCL pages, no external requests')
}finally{await browser.close();server.httpServer.close()}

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
 await page.route('**/*',route=>{
   if(route.request().url().startsWith('http://127.0.0.1:4288/'))return route.continue()
   external.push(route.request().url());return route.abort()
 })
 page.on('pageerror',console.error)
 page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.text())})
 await page.goto('http://127.0.0.1:4288'+base)
 const ready=()=>page.waitForSelector('#send:enabled')
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await page.setInputFiles('input[type=file]','public/icon192.png')
 await ready()
 await page.click('#rotate')
 await ready()
 await page.fill('#scale','70')
 await ready()
 assert.equal(await page.textContent('#percent'),'70%')
 const pdf=await PDFDocument.create()
 for(const t of ['One','Two'])pdf.addPage().drawText(t,{x:80,y:300})
 await page.setInputFiles('input[type=file]',{name:'test.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())})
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
     window.payload=URL.createObjectURL(opts.body.get('SubmitPrintFile'))
     return new Response()
   }
 })
 await page.click('#send')
 await page.fill('#ip','192.168.0.2')
 await page.click('#confirm')
 await ready()
 const dl=page.waitForEvent('download')
 await page.evaluate(()=>{const a=document.createElement('a');a.href=window.payload;a.download='test.pcl';a.click()})
 const bytes=await fs.readFile(await (await dl).path())
 const rows=bytes.toString('latin1').split('\x1b*b'+W/8+'W')
 assert.equal(rows.length,6*H+1)
 assert.equal(rows.filter(r=>r.includes('\x1b*rB\f')).length,6)
 for(let i=0;i<6;i++)assert(rows.slice(i*H+1,(i+1)*H+1).some(r=>/[^\x00]/.test(r.slice(0,W/8))))
 assert.equal(form(new Blob([bytes])).get('SubmitPrintFile').size,bytes.length)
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

// Record only the public simulator canvas in a disposable browser profile.
import {preview} from 'vite'
import {chromium} from 'playwright'
import {resolve,join} from 'node:path'
import {mkdir,writeFile} from 'node:fs/promises'
import entries from '../../src/catalogue.json' with {type:'json'}
import settings from './settings.json' with {type:'json'}
const [folder,...ids]=process.argv.slice(2)
const out=resolve(folder)
await mkdir(out,{recursive:true})
const server=await preview({preview:{host:'127.0.0.1',port:4392,strictPort:true}})
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=metal','--mute-audio']})
try{
 for(const w of entries){
  if(ids.length&&!ids.includes(w.id))continue
  const ctx=await browser.newContext({viewport:{width:960,height:540}})
  try{
   await ctx.addInitScript(at=>{const now=Date.now,offset=Date.parse(at)-now();Date.now=()=>now()+offset},settings[w.id].at)
   const page=await ctx.newPage()
   await page.goto('http://127.0.0.1:4392/play/?worlds='+w.id)
   await page.getByRole('button',{name:'Install world',exact:true}).click()
   const launched=ctx.waitForEvent('page')
   await page.locator('.lib-preview').first().click()
   const flight=await launched
   await flight.locator('#enter').click()
   if(!flight.url().includes(w.digest))throw Error('Unexpected package')
   await flight.waitForTimeout(1400)
   await flight.locator('#space').evaluate(c=>{
     const stream=c.captureStream(24)
     const r=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:2150000})
     const chunks=[]
     r.ondataavailable=e=>chunks.push(e.data)
     const done=new Promise(resolve=>{r.onstop=()=>{
       const reader=new FileReader()
       reader.onload=()=>resolve(reader.result.split(',')[1])
       reader.readAsDataURL(new Blob(chunks))
     }})
     window.finish=()=>{r.stop();return done}
     r.start()
   })
   await flight.waitForTimeout(1900)
   await flight.keyboard.press('c')
   await flight.waitForTimeout(1150)
   await flight.mouse.move(540,230)
   await flight.mouse.down()
   for(let j=1;j<=95;j++){
     const step=.5-.5*Math.cos(Math.PI*j/95)
     await flight.mouse.move(540-280*step,230+68*step)
     await flight.waitForTimeout(28)
   }
   await flight.mouse.up()
   await flight.waitForTimeout(750)
   const data=Buffer.from(await flight.evaluate(()=>window.finish()),'base64')
   if(data.length>5e6||data.length<30000)throw Error('Review clip size '+data.length)
   await writeFile(join(out,w.id+'.webm'),data,{flag:'wx'})
   console.log(w.id,data.length)
  }finally{await ctx.close()}
 }
}finally{await browser.close();await server.close()}

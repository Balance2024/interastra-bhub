// Exercise the real app and decode the actual video saved by the browser.
import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir,writeFile,stat} from 'node:fs/promises'
const [name='movie',engine='chromium',port=4630,size='1440x900']=process.argv.slice(2)
const out='../artifacts/saturn-run/'+name+'/movie-'+engine+'-'+size
await mkdir(out,{recursive:true})
const [width,height]=size.split('x').map(Number)
const touch=width<900
const browser=await (engine==='webkit'?webkit:chromium).launch({args:engine==='webkit'?[]:['--use-gl=angle','--use-angle=metal']})
const errors=[]
const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:touch?2:1,hasTouch:touch,isMobile:touch,acceptDownloads:true})
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.text().slice(0,400))})
const tap=target=>touch?page.tap(target):page.click(target)
const snap=tag=>page.screenshot({path:out+'/'+tag+'.jpg',type:'jpeg',quality:95,scale:'css'})
const until=state=>page.waitForSelector('body[data-state="'+state+'"]',{timeout:18000})
try{
  await page.goto('http://127.0.0.1:'+port+'/saturn-run/')
  await until('title')
  const report=await page.evaluate(()=>{
    const gl=document.querySelector('#flight').getContext('webgl2')
    return {renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),video:typeof MediaRecorder!=='undefined',stream:!!HTMLCanvasElement.prototype.captureStream,types:['video/mp4;codecs=avc1.42E01F','video/mp4','video/webm;codecs=vp9','video/webm'].filter(t=>MediaRecorder.isTypeSupported(t))}
  })
  report.version=browser.version()
  console.log(report)
  await tap('#start')
  await until('result')
  await page.waitForTimeout(240);await snap('impact')
  await tap('#watch')
  await until('replay')
  await page.waitForTimeout(800);await snap('replay')
  await page.waitForTimeout(3300);await snap('replay2')
  await until('result')
  await page.waitForTimeout(780);await snap('finish')
  report.score=await page.textContent('#heading')
  const clip=await page.locator('#save-clip').isVisible()
  report.clip=clip
  if(clip){
    const [download]=await Promise.all([page.waitForEvent('download'),tap('#save-clip')])
    report.file=download.suggestedFilename()
    await download.saveAs(out+'/'+report.file)
    report.bytes=(await stat(out+'/'+report.file)).size
    await page.evaluate(()=>{const input=document.createElement('input');input.type='file';document.body.append(input)})
    await page.setInputFiles('input[type=file]',out+'/'+report.file)
    const result=await page.evaluate(async()=>{
      const video=document.createElement('video')
      video.style.cssText='position:absolute;top:0;left:0;width:100%;height:100%;z-index:99;object-fit:contain;background:black'
      video.muted=true;video.playsInline=true;document.body.append(video)
      video.src=URL.createObjectURL(document.querySelector('input').files[0])
      await video.play()
      return [video.videoWidth,video.videoHeight,String(video.duration)]
    })
    report.playback=result
    await page.waitForTimeout(1200)
    await snap('file')
    await page.waitForFunction(()=>document.querySelector('video').ended,null,{timeout:15000})
    await snap('file-end')
    report.end=await page.evaluate(()=>document.querySelector('video').currentTime)
    await page.evaluate(()=>document.querySelector('video').remove())
  }
  await tap('#back')
  await until('title')
  await snap('ghost')
  assert.equal(await page.getAttribute('#ghost-toggle','aria-pressed'),'false')
  await tap('#ghost-toggle')
  await page.reload()
  await until('title')
  assert.equal(await page.getAttribute('#ghost-toggle','aria-pressed'),'true')
  assert.equal(await page.textContent('#best'),report.score)
  await tap('#start')
  await until('flying')
  await page.waitForTimeout(1580)
  await page.keyboard.down('a')
  await page.waitForTimeout(335)
  await page.keyboard.up('a')
  await page.waitForTimeout(300)
  await snap('pace')
  await page.keyboard.press('Escape')
  await until('paused')
  await tap('#back')
  await until('title')
  console.log(report)
  await writeFile(out+'/report.json',JSON.stringify({...report,errors},null,2))
  assert.deepEqual(errors,[])
  assert.ok(clip&&report.end>2)
}finally{await browser.close()}

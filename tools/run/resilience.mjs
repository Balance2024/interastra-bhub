import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const [tag='check',engine='chromium',port=4631]=process.argv.slice(2)
const folder='../artifacts/saturn-run/'+tag+'/fallback-'+engine
await mkdir(folder,{recursive:true})
const browser=await (engine==='webkit'?webkit:chromium).launch({args:engine==='webkit'?[]:['--use-gl=angle','--use-angle=metal']})
const base='http://127.0.0.1:'+port+'/saturn-run/'
const report={version:browser.version(),errors:[]}
try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
  page.on('pageerror',err=>report.errors.push(err.message))
  await page.addInitScript(()=>{
    Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Storage denied','SecurityError')}})
    Object.defineProperty(window,'MediaRecorder',{value:undefined})
    Object.defineProperty(window,'AudioContext',{value:undefined})
    Object.defineProperty(navigator,'clipboard',{value:undefined})
    Object.defineProperty(navigator,'share',{value:undefined})
  })
  const until=state=>page.waitForSelector('body[data-state="'+state+'"]',{timeout:16000})
  const snap=filename=>page.screenshot({path:folder+'/'+filename+'.jpg',type:'jpeg',quality:92})
  await page.goto(base)
  await until('title')
  await page.tap('#start')
  await until('flying')
  await page.waitForFunction(()=>parseFloat(document.querySelector('#distance').textContent)>.07)
  await page.setViewportSize({width:844,height:390})
  await until('paused')
  await snap('rotation')
  const before=await page.textContent('#elapsed')
  await page.waitForTimeout(350)
  assert.equal(await page.textContent('#elapsed'),before)
  report.rotation=before
  await page.tap('#go')
  await until('result')
  report.score=await page.textContent('#heading')
  await page.tap('#watch')
  await until('replay')
  await until('result')
  assert.equal(await page.isVisible('#save-clip'),false)
  assert.equal(await page.textContent('#heading'),report.score)
  report.replayWithoutRecorder=true
  await page.tap('#share-score')
  await page.waitForSelector('#manual-copy')
  report.copy=await page.inputValue('#manual-copy')
  assert.ok(report.copy.includes(report.score))
  await snap('manual')
  await page.tap('#back')
  await until('title')
  assert.equal(await page.textContent('#best'),report.score)
  report.sessionBest=true
  await page.evaluate(()=>document.querySelector('#flight').dispatchEvent(new Event('webglcontextlost',{cancelable:true})))
  await until('failed')
  report.interruption=await page.textContent('#message')
  await page.tap('#reload')
  await until('title')
  assert.equal(await page.textContent('#best'),'0:00.00')
  await page.close()
  const unavailable=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,isMobile:true})
  unavailable.on('pageerror',e=>report.errors.push(e.message))
  await unavailable.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...options){return type==='webgl2'?null:get.call(this,type,...options)}
  })
  await unavailable.goto(base)
  await unavailable.waitForSelector('body[data-state="failed"]',{timeout:5000})
  report.noGraphics=await unavailable.textContent('#message')
  assert.ok(report.noGraphics.includes('WebGL 2'))
  await unavailable.screenshot({path:folder+'/webgl.jpg'})
  console.log(report)
  await writeFile(folder+'/report.json',JSON.stringify(report,null,2))
  assert.deepEqual(report.errors,[])
}finally{await browser.close()}

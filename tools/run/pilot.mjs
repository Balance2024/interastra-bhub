// Real-time test from the public HUD. No changes to the in-game clock,
// renderer, input handlers or flight state. Touch uses Chromium's CDP.
import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {daySeed} from '../../src/run/course.ts'
import {drag,keyboard,steeringRate} from '../../src/run/steering.ts'
import {route} from './routes.mjs'
const [name='play',mode='touch',port=4630,goal=3300,engine='chromium']=process.argv.slice(2)
const out='../artifacts/saturn-run/'+name+'/'+engine+'-'+mode
await mkdir(out,{recursive:true})
const browser=await (engine==='webkit'?webkit:chromium).launch({args:engine==='webkit'?[]:['--use-gl=angle','--use-angle=metal']})
const touch=mode==='touch'||mode==='landscape'
const viewport=touch?mode==='landscape'?{width:844,height:390}:{width:390,height:844}:{width:1440,height:900}
const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
const snap=tag=>page.screenshot({path:out+'/'+tag+'.jpg',type:'jpeg',quality:95,scale:'css'})
const wait=ms=>page.waitForTimeout(ms)
try{
  const start=Date.now()
  await page.goto('http://127.0.0.1:'+port+'/saturn-run/')
  await page.waitForSelector('body[data-state="title"]')
  const report=await page.evaluate(()=>{
    const gl=document.querySelector('#flight').getContext('webgl2')
    return {renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),width:gl.drawingBufferWidth,height:gl.drawingBufferHeight}
  })
  report.ready=Date.now()-start
  report.browser=browser.version()
  console.log(report)
  const tap=target=>touch?page.tap(target):page.click(target)
  const cdp=touch&&engine==='chromium'?await page.context().newCDPSession(page):null
  const finger=async(type,x,y)=>{
    if(cdp)return cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]})
    // Playwright WebKit can tap but does not expose a native drag gesture.
    // Also check the real PointerEvent binding with synthetic finger events.
    const action={touchStart:'pointerdown',touchMove:'pointermove',touchEnd:'pointerup'}[type]
    await page.dispatchEvent('#flight',action,{pointerType:'touch',pointerId:1,isPrimary:true,clientX:x,clientY:y,button:0})
  }
  await tap('#instructions')
  await snap('help')
  await tap('#go')
  await page.waitForSelector('body[data-state="flying"]')
  const seed=daySeed()
  const paths=[{margin:19},{margin:16,side:-1},{margin:14,side:-1},{margin:21,horizon:1.55},{margin:15,horizon:2}]
    .map(settings=>route(seed,Number(goal)+180,settings))
    .sort((a,b)=>b.run.pose.s-a.run.pose.s)
  const steps=paths[0].turns
  report.testPilot=touch&&engine==='webkit'?'WebKit tap and synthetic pointer drag':touch?'Chromium touchscreen':mode
  // Read only the public clock and actual input events to estimate how
  // far we have steered. A held drag is a velocity, not a screen location.
  const center={x:viewport.width*.5,y:viewport.height*(touch?.68:.5)}
  const radius=Math.min(touch?90:125,Math.max(46,Math.min(viewport.width,viewport.height)*(touch?.15:.14)))
  const down=new Set(),held=new Set(),current={x:0,y:0}
  let stick=drag(viewport.width,viewport.height,touch,center,true)
  let last=0,desired={...current},index=0,paused=false
  const begin=async()=>{
    stick=drag(viewport.width,viewport.height,touch,center,true)
    if(touch)await finger('touchStart',center.x,center.y)
    else if(mode==='mouse'){await page.mouse.move(center.x,center.y);await page.mouse.down()}
  }
  const end=async()=>{
    if(touch)await finger('touchEnd')
    else if(mode==='mouse')await page.mouse.up()
    for(const key of down)await page.keyboard.up(key)
    down.clear()
  }
  await page.evaluate(()=>{
    window.intervals=[]
    const events=[]
    const snapshot=()=>{
      const [minutes,seconds]=document.getElementById('elapsed').textContent.split(':').map(Number)
      return {t:minutes*60+seconds,speed:Number(document.getElementById('speed').textContent)}
    }
    for(const type of ['pointermove','keyup','keydown']){
      document.addEventListener(type,e=>{
        if(document.body.dataset.state==='flying')events.push({...snapshot(),type,code:e.code,x:e.clientX,y:e.clientY})
      })
    }
    window.sampleHUD=()=>({...snapshot(),s:Number(document.getElementById('distance').textContent)*1000,
      running:document.body.dataset.state==='flying',events:events.splice(0)})
    function sample(now){
      if(window.previous&&document.body.dataset.state==='flying')window.intervals.push(now-window.previous)
      window.previous=now
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  await begin()
  const log=[]
  for(;;){
    const frame=await page.evaluate(()=>window.sampleHUD())
    const {s,running,speed}=frame
    if(!running||s>Number(goal))break
    for(const e of [...frame.events,frame]){
      const dt=Math.max(0,e.t-last)
      if(mode==='keys')keyboard(held,current,dt,e.speed)
      else stick.tick(current,dt,e.speed)
      last=e.t
      if(e.type==='pointermove')stick.move(e.x,e.y,current)
      if(e.type==='keydown')held.add(e.code)
      if(e.type==='keyup')held.delete(e.code)
    }
    if(s>860&&!paused&&Math.hypot(desired.x-current.x,desired.y-current.y)<3){
      await end()
      if(touch)await tap('#pause');else await page.keyboard.press('Escape')
      await page.waitForSelector('body[data-state="paused"]')
      await snap('paused')
      const before=await page.textContent('#elapsed')
      await wait(370)
      assert.equal(await page.textContent('#elapsed'),before)
      await tap('#go')
      await begin()
      paused=true
      continue
    }
    if(index<steps.length&&s>=steps[index].s-6){
      desired=steps[index++]
      log.push([s,desired.x,desired.y])
      if([1,3,7,11,22,38,45].includes(index))await snap('turn-'+index)
    }
    const dx=desired.x-current.x,dy=desired.y-current.y,d=Math.hypot(dx,dy)
    if(mode==='keys'){
      const keys=new Set()
      const threshold=Math.max(2.2,speed*.015,Math.max(Math.abs(dx),Math.abs(dy))*.42)
      if(Math.abs(dx)>threshold)keys.add(dx<0?'ArrowLeft':'ArrowRight')
      if(Math.abs(dy)>threshold)keys.add(dy<0?'ArrowUp':'ArrowDown')
      for(const key of down)if(!keys.has(key)){await page.keyboard.up(key);down.delete(key)}
      for(const key of keys)if(!down.has(key)){await page.keyboard.down(key);down.add(key)}
    }else{
      const deflection=d<1?0:2+Math.min(.96,d/(.105*steeringRate(speed)))*(radius-2)
      const x=center.x+dx*deflection/Math.max(1,d),y=center.y-dy*deflection/Math.max(1,d)
      if(touch)await finger('touchMove',x,y)
      else await page.mouse.move(x,y)
    }
    await wait(d<2?25:10)
  }
  await end()
  if(await page.locator('body[data-state="flying"]').count())await snap('survival')
  await page.waitForSelector('body[data-state="result"]',{timeout:34000})
  await snap('score')
  report.score=await page.textContent('#heading')
  report.summary=await page.textContent('#summary')
  const times=(await page.evaluate(()=>window.intervals)).sort((a,b)=>a-b)
  report.stats={frames:times.length,median:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)],max:times.at(-1)}
  console.log(report.score,report.summary,report.stats,log.length,errors.slice(0,3))
  if(process.argv.includes('--film')){
    await tap('#watch')
    await page.waitForSelector('body[data-state="replay"]')
    await wait(2410);await snap('playback')
    await page.waitForSelector('#save-clip',{timeout:14000})
    const [file]=await Promise.all([page.waitForEvent('download'),tap('#save-clip')])
    await file.saveAs(out+'/'+file.suggestedFilename())
    report.movie=file.suggestedFilename()
  }
  await tap('#go')
  await page.waitForSelector('body[data-state="flying"]')
  await wait(600)
  assert.ok((await page.textContent('#distance'))*1000<150)
  await page.reload()
  await page.waitForSelector('body[data-state="title"]')
  assert.equal(await page.textContent('#best'),report.score)
  await writeFile(out+'/report.json',JSON.stringify({...report,log,errors},null,2))
  assert.deepEqual(errors,[])
  assert.ok(paused&&index>=4)
  assert.ok(parseFloat(report.summary)*1000>=Number(goal)-5,'The pilot did not reach the requested distance')
}finally{await browser.close()}

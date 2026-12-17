// Browser-only clock sampling for art direction. No test API in the game.
// From Interastra Beta, after building and previewing on port 4751:
// node tools/impact-check.mjs exterior ../artifacts/impact/exterior
import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {waveRadius} from '../src/impact/event.ts'
const mode=process.argv[2]??'exterior',out=resolve(process.argv[3]??'../artifacts/impact/review')
const sampled=!mode.includes('live')
const safari=mode.includes('webkit')
const calendar=sampled&&process.env.AT?Date.parse(process.env.AT):null
if(calendar!=null)assert.ok(Number.isFinite(calendar))
const viewport={width:+process.env.W||1440,height:+process.env.H||900}
const args=process.platform==='darwin'?['--use-gl=angle','--use-angle=metal']:[]
const browser=safari?await webkit.launch():await chromium.launch({args})
const report={mode,sampled,calendar,viewport,version:browser.version(),events:[],errors:[],warnings:[]}
await mkdir(out,{recursive:true})
try{
  const touch=mode.includes('touch')
  const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch,reducedMotion:mode.includes('reduce')?'reduce':'no-preference',extraHTTPHeaders:{DNT:'1'}})
  const wait=ms=>page.waitForTimeout(ms)
  const press=k=>page.keyboard.press(k)
  const shot=name=>page.screenshot({path:out+'/'+name+'.jpg',quality:94})
  const error=msg=>{console.error(msg.slice(0,600));report.errors.push(msg)}
  page.on('pageerror',e=>error(e.toString()))
  page.on('console',m=>{
    if(m.type()==='error')error(m.text())
    if(m.type()==='warning')report.warnings.push(m.text().slice(0,480))
  })
  await page.addInitScript(({sampled,packed,calendar})=>{
    if(sampled){
      const now=performance.now.bind(performance)
      if(calendar!=null){
        const at=now()
        Date.now=()=>Math.round(calendar+now()-at)
      }
      window.delta=0
      performance.now=()=>now()+window.delta
    }
    const gl=WebGL2RenderingContext.prototype
    if(packed){
      const extension=gl.getExtension
      gl.getExtension=function(name){
        return name==='EXT_color_buffer_float'?null:extension.apply(this,arguments)
      }
    }
    const old=gl.getUniformLocation,send=gl.uniform1f
    const locations=new WeakSet()
    const vectors=new WeakMap()
    const sendPair=gl.uniform2f,sendPoint=gl.uniform3f,sendFour=gl.uniform4f,sendTable=gl.uniform4fv
    window.optics={}
    window.draws=[]
    gl.getUniformLocation=function(prog,name){
      const loc=old.apply(this,arguments)
      if(loc&&name==='age')locations.add(loc)
      if(loc&&(name==='eventWave'||name==='airWave'||
         ['projection','sites[0]','flash','eye','body'].includes(name)&&old.call(this,prog,'age')))vectors.set(loc,name)
      return loc
    }
    // Observe the projection and both wave uniforms that reached the
    // GPU. No game clock, camera or renderer hooks ship in production.
    gl.uniform2f=function(location,x,y){
      if(vectors.get(location)==='projection')window.optics.fov=360*Math.atan(y)/Math.PI
      return sendPair.apply(this,arguments)
    }
    gl.uniform3f=function(location,x,y,z){
      const key=vectors.get(location)
      if(key)window.optics[key]=[x,y,z]
      return sendPoint.apply(this,arguments)
    }
    gl.uniform4fv=function(location,table){
      if(vectors.get(location)==='sites[0]')window.optics.main=table[3]
      return sendTable.apply(this,arguments)
    }
    gl.uniform4f=function(location,x,y,z,w){
      const key=vectors.get(location)
      if(key)window.optics[key]=w
      return sendFour.apply(this,arguments)
    }
    gl.uniform1f=function(location,t){
      if(vectors.get(location)==='flash')window.optics.flash=t
      if(locations.has(location)&&window.age!==t){
        window.age=t
        window.draws.push([t,document.querySelector('#space').width])
      }
      return send.apply(this,arguments)
    }
  },{sampled,packed:mode.includes('packed'),calendar})
  const link=mode.includes('link')
  const url='http://127.0.0.1:'+(process.env.PORT??4751)+'/'+(link?'#impact':'')
  await page.goto(url,{waitUntil:'domcontentloaded'})
  const ready=()=>page.waitForFunction(()=>performance.getEntriesByName('flight.frame').length&&document.getElementById('startup').hidden,{},{timeout:32000})
  await ready()
  if(process.env.QUALITY){
    await page.selectOption('#quality',process.env.QUALITY,{force:true})
    report.quality=process.env.QUALITY
  }
  report.renderer=await page.evaluate(()=>{
    const gl=document.querySelector('#space').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL||gl.RENDERER)
  })
  console.log(report.version,report.renderer)
  if(!link&&!mode.includes('first')){
    await page.click('#enter')
    await wait(1150)
    if(mode.includes('low')){
      await page.click('#orbit-menu-trigger')
      await page.click('#orbit-menu-experiences')
      await page.click('[data-experience=lights]')
      await page.waitForSelector('#engage:enabled')
      await page.click('#engage')
      await page.waitForFunction(()=>JSON.parse(localStorage.getItem('space-explorer.flight.2')).flight?.anchor?.pass==='aurora',
        null,{timeout:65000})
      report.low=await page.evaluate(()=>JSON.parse(localStorage.getItem('space-explorer.flight.2')).flight.anchor)
      await wait(700)
    }
    if(!mode.includes('seat')){await press('c');await wait(700)}
  }
  if(process.env.ORBIT)await page.evaluate(n=>window.delta+=1000*n,+process.env.ORBIT)
  if(!link){
    await page.click('#orbit-menu-trigger')
    await page.click('#orbit-menu-experiences')
  }else{
    await page.waitForSelector('[data-experience=impact]')
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.experience),'impact')
  }
  await shot('menu')
  const button=page.locator('[data-experience=impact]')
  if(touch)await button.tap()
  else await button.click()
  await page.waitForSelector('#impact')
  await page.waitForFunction(()=>window.age!=null,{},{timeout:13000})
  assert.equal(await page.locator('.impact-day').count(),0)
  report.radius=await page.evaluate(()=>JSON.parse(localStorage.getItem('space-explorer.flight.2'))?.flight?.anchor?.radius)
  if(process.env.RADIUS)assert.equal(report.radius,Number(process.env.RADIUS))
  const stages=(process.env.STAGES??'-42 -39 -37 -34 -28 -22 -16 -13 -9 -6 -5 -2 -0.5 0.2 1.2 3 7 12 19 28 41 52 64 71').split(' ').map(Number)
  if(mode.includes('clean'))await press('h')
  if(process.env.WHEEL){
    await page.mouse.move(.48*viewport.width,.48*viewport.height)
    await page.mouse.wheel(0,+process.env.WHEEL)
    await wait(240)
    report.wheel=+process.env.WHEEL
  }
  for(const age of stages){
    if(age===+process.env.RECENTER)await press('r')
    if(sampled)await page.evaluate(time=>{window.delta+=Math.max(0,(time-window.age)*1000)},age-.12)
    await page.waitForFunction(t=>window.age>=t,age-.06,{timeout:48000})
    await wait(48)
    const sample=await page.evaluate(()=>({
      t:window.age,time:document.querySelector('#impact time')?.textContent,
      width:document.querySelector('canvas#space').width,...window.optics
    }))
    report.events.push(sample)
    console.log(age,sample.time,sample.width,sample.fov?.toFixed(2),sample.airWave?.toFixed(2))
    if(!report.errors.length){
      assert.ok(sample.fov>0&&sample.fov<160,JSON.stringify(sample))
      assert.ok(sample.main>0&&sample.main<2,JSON.stringify(sample))
      if(sample.t<=sample.main+.24)assert.equal(sample.flash,0)
      if(sample.t<=sample.main)assert.equal(sample.airWave,0)
      assert.ok(Math.abs(sample.airWave-waveRadius(sample.t-sample.main))<.01,JSON.stringify(sample))
      sample.range=Math.hypot(...sample.body.map((value,i)=>value-sample.eye[i]))
      sample.diameterAt900=450*25/(sample.range*Math.tan(sample.fov*Math.PI/360))
      assert.ok(Math.abs(sample.airWave-sample.eventWave)<.01,JSON.stringify(sample))
    }
    await shot('at'+age)
    if(report.errors.length)break
  }
  report.draws=await page.evaluate(()=>window.draws)
  if(!report.errors.length&&!mode.includes('seat')&&!process.env.WHEEL){
    const approach=report.events.filter(e=>e.t<=e.main)
    for(const [i,frame] of approach.entries()){
      assert.ok(Math.abs(frame.fov-approach[0].fov)<.001,'lens moved before the core landed')
      if(i&&approach[i-1].t>=-40){
        assert.ok(frame.range>approach[i-1].range,'range must increase after the pass')
        assert.ok(frame.diameterAt900<approach[i-1].diameterAt900,'body must recede in perspective')
      }
    }
  }
  if(!report.errors.length){
    if(mode.includes('finish')){
      if(sampled)await page.evaluate(()=>window.delta+=Math.max(0,79.82-window.age)*1000)
      await page.waitForSelector('#impact',{state:'detached',timeout:120000})
      await page.waitForSelector('#impact-close',{state:'detached'})
    }else{
      if(mode.includes('clean'))await press('h')
      if(touch)await page.tap('.impact-replay')
      else await page.click('.impact-replay')
      await page.waitForFunction(()=>window.age< -19)
      assert.equal(await page.locator('.impact-day').count(),0)
      if(touch){
        const initial=await page.locator('#impact.seat').count()
        await page.tap('.impact-music')
        assert.equal(await page.getAttribute('.impact-music','aria-pressed'),'true')
        await page.tap('.impact-volume')
        await page.waitForSelector('.impact-music:disabled')
        await page.tap('.impact-volume')
        await page.waitForSelector('.impact-music:enabled')
        assert.equal(await page.getAttribute('.impact-music','aria-pressed'),'true')
        report.touchAudio=true
        await page.tap('#switch-view')
        await wait(950)
        assert.equal(await page.locator('#impact.seat').count(),1-initial)
        await shot('switch')
        await page.tap('.impact-exit')
        report.touchControls=true
      }else{
        await press('c')
        await wait(900)
        await press('Escape')
      }
    }
    assert.equal(await page.locator('#impact').count(),0)
    await wait(800)
    report.waveAfterExit=await page.evaluate(()=>window.optics.eventWave)
    assert.equal(report.waveAfterExit,0)
    await shot('return')
    await press('n')
    await page.locator('#chart.expanded').waitFor()
    await shot('map')
    await press('Escape')
    // Only reload on the real clock. Art samples jump ahead of the
    // independent verification service, which rejects a future save.
    if(!sampled){
      await page.reload({waitUntil:'domcontentloaded'})
      await ready()
      await wait(1250)
      await shot('restore')
      assert.ok(await page.evaluate(()=>document.querySelector('#save-problem').hidden&&document.querySelector('#enter').hidden))
      assert.equal(await page.locator('#impact').count(),0)
      report.restored=true
    }
  }
  assert.ok(!report.warnings.some(w=>w.includes('GL_INVALID')),report.warnings[0])
  assert.deepEqual(report.errors,[])
  report.passed=true
}finally{
  await writeFile(out+'/report.json',JSON.stringify(report,null,2))
  await browser.close()
}

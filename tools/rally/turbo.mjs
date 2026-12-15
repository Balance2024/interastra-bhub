// Race the real page with keyboard, two simultaneous native Chromium
// contacts or a standard controller. Only the animation clock is controlled.
import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
const [label='turbo/driver',engine='chromium',port=4681,size='1440x900',mode='keys']=process.argv.slice(2)
const out=fileURLToPath(new URL('../../../artifacts/moon-rally/'+label+'/',import.meta.url))
const [width,height]=size.split('x').map(Number)
await mkdir(out,{recursive:true})
const apple=engine==='webkit',touch=mode==='touch',pad=mode==='pad'
const browser=await (apple?webkit:chromium).launch({args:apple?[]:['--use-gl=angle','--use-angle=metal']})
const report={mode,engine,version:browser.version(),size,errors:[],events:[]}
try{
  const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1})
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')report.errors.push(e.text())})
  page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url())})
  await page.addInitScript(pad=>{
    if(pad){
      const controller={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({value:0,pressed:false}))}
      Object.defineProperty(navigator,'getGamepads',{value:()=>[controller]})
      window.button=(i,v)=>controller.buttons[i]={value:v,pressed:v>0}
      window.steer=x=>{controller.axes[0]=x}
    }
    let t,queue=[]
    window.requestAnimationFrame=f=>queue.push(f)
    window.advance=(ms=0)=>{
      t??=performance.now()
      do{
        const next=queue;queue=[]
        const delta=Math.min(ms,150)
        t+=delta;ms-=delta
        for(const cb of next)cb(t)
      }while(ms>0)
    }
  },pad)
  const drive=(ms=0)=>page.evaluate(ms=>window.advance(ms),ms)
  const snap=async tag=>{
    report.events.push({tag,hud:await page.locator('body').innerText()})
    await page.screenshot({path:out+tag+'.jpg',type:'jpeg',quality:95,scale:'css'})
  }
  const el=s=>page.locator(s)
  const read=s=>el(s).textContent()
  const status=()=>el('#turbo').getAttribute('data-state')
  const point=async(selector,id=1)=>{
    const b=await el(selector).boundingBox()
    assert.ok(b,selector+' missing')
    return {x:b.x+b.width/2,y:b.y+b.height/2,id}
  }
  const tap=async sel=>{
    const {x,y}=await point(sel)
    if(touch)await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
  }
  const fire=async()=>{
    if(pad)await page.evaluate(()=>{window.button(2,1);window.advance();window.button(2,0)})
    else if(touch)await tap('#turbo')
    else await page.keyboard.press('Space')
  }
  const wait=async(s,ms)=>{
    for(let i=0;i<=ms;i+=100){
      if(await el(s).isVisible())return
      await drive(100)
    }
    await snap('failure')
    throw Error('Timeout on '+s)
  }
  await page.goto('http://127.0.0.1:'+port+'/moon-rally/')
  await el('body[data-state="title"]').waitFor()
  report.renderer=await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  await page.waitForTimeout(420)
  await snap('menu');await tap('#controls');await snap('help');await tap('#secondary')
  await tap('#start');await drive()
  assert.equal(await status(),'ready')
  await snap('grid')
  // Run wide over the left rail with turbo. Hold both controls while
  // paused, verify the timer and then try to refire the same charge.
  if(touch&&!apple){
    const cdp=await page.context().newCDPSession(page)
    const left=await point('[data-key="KeyA"]'),jet=await point('#turbo',2)
    const send=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    await send('touchStart',left)
    await send('touchStart',left,jet)
    await drive(840);await snap('burn')
    assert.equal(await status(),'active')
    assert.equal(await el('#touch .held').count(),1)
    report.twoFingers=true
    await send('touchEnd')
  }else{
    if(pad)await page.evaluate(()=>window.steer(-1))
    else await page.keyboard.down('ArrowLeft')
    await fire()
    await drive(840);await snap('burn')
    assert.equal(await status(),'active')
    if(pad)await page.evaluate(()=>window.steer(0))
    else await page.keyboard.up('ArrowLeft')
  }
  const fuel=await read('#turboKey')
  await tap('#pause');await drive(800)
  await tap('#start');await drive()
  assert.equal(await read('#turboKey'),fuel)
  if(pad)await page.evaluate(()=>window.steer(-1))
  else await page.keyboard.down('ArrowLeft')
  await wait('#returning',2300)
  if(pad)await page.evaluate(()=>window.steer(0))
  else await page.keyboard.up('ArrowLeft')
  await snap('off')
  assert.equal(await read('#returnReason'),'Off course')
  const left=await read('#returnTime')
  await tap('#pause');await drive(7200)
  await tap('#start');await drive()
  assert.equal(await read('#returnTime'),left)
  await drive(2780)
  assert.equal(await el('#returning').isVisible(),true)
  await drive(320)
  assert.equal(await el('#returning').isVisible(),false)
  assert.equal(await read('#note'),'Back on track')
  assert.equal(await status(),'spent')
  await snap('back')
  if(!touch)await fire()
  await drive(400)
  assert.equal(await status(),'spent')
  // Keep the accelerator held through a missed corner, then repeat with
  // a release during the countdown. Test both sides of pointer capture.
  if(!pad){
    report.manual=[]
    for(const held of [true,false]){
      await tap('#reset');await drive()
      const pedal=held?'w':'ArrowUp'
      let lift
      if(touch&&!apple){
        const cdp=await page.context().newCDPSession(page)
        const gas=await point('[data-key="KeyW"]'),left=await point('[data-key="KeyA"]',2)
        const send=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
        await send('touchStart',gas)
        await send('touchStart',gas,left)
        await page.keyboard.press('Space')
        lift=async()=>{await send('touchEnd');await cdp.detach()}
      }else{
        if(touch){
          const {x,y}=await point('[data-key="KeyW"]')
          await page.mouse.move(x,y);await page.mouse.down()
        }else await page.keyboard.down(pedal)
        await page.keyboard.down('ArrowLeft')
        await page.keyboard.press('Space')
        lift=()=>touch?page.mouse.up():page.keyboard.up(pedal)
      }
      await wait('#returning',3000)
      await page.keyboard.up('ArrowLeft')
      if(!held)await lift()
      await drive(4080)
      const speed=Number(await read('#speed'))
      report.manual.push({held,speed})
      if(held)await lift()
      assert.equal(await read('#note'),'Back on track')
      assert.ok(held?speed>84:speed<65,'Held drive '+held+' returned at '+speed+' km/h')
    }
  }
  await tap('#reset');await drive()
  assert.equal(await status(),'ready')
  await drive(2350);await snap('bots')
  await drive(7410);await fire();await drive(550);await snap('ramp')
  assert.equal(await status(),'active')
  await drive(1200);await snap('liftoff')
  await drive(10800);await snap('flight')
  assert.equal(await read('#phase'),'Jump distance')
  assert.equal(await status(),'spent')
  await wait('#returning',15300)
  assert.equal(await read('#returnReason'),'Jump too long')
  assert.ok(Number(await read('#range'))>837)
  report.jump=await read('#range')
  await snap('long')
  const time=await read('#clock')
  await drive(2260);await snap('countdown')
  assert.notEqual(await read('#clock'),time)
  await drive(940);await snap('rejoin')
  assert.ok(await el('#returning').isHidden())
  assert.equal(await read('#note'),'Back on track')
  assert.equal(await status(),'spent')
  // Follow the visible steering cue all the way back to the same gantry.
  await page.evaluate(()=>{
    const send=(code,d)=>window.dispatchEvent(new KeyboardEvent(d?'keydown':'keyup',{code,bubbles:true,cancelable:true}))
    const guide=document.querySelector('#line')
    let held
    for(let i=0;i<850&&document.body.dataset.state==='driving'&&document.body.dataset.wreck!=='true';i++){
      const key=guide.hidden?null:guide.dataset.cue==='left'?'KeyA':guide.dataset.cue==='right'?'KeyD':null
      if(held!==key){
        if(held)send(held,false)
        if(key)send(key,true)
        held=key
      }
      window.advance(150)
    }
    if(held)send(held,false)
  })
  await drive(2000);await snap('finish')
  assert.equal(await el('body').getAttribute('data-state'),'result')
  report.result=await read('#heading')
  report.summary=await read('#summary')
  report.standings=await el('#standings').innerText()
  assert.match(report.summary,/3 s off track/)
  assert.match(report.summary,new RegExp(report.jump+' m jump'))
  assert.match(report.result,/place/)
  await tap('#watch');await drive()
  await drive(6500);await snap('replay')
  await drive(29300)
  assert.equal(await el('body').getAttribute('data-state'),'result')
  assert.equal(await read('#heading'),report.result)
  assert.equal(await read('#summary'),report.summary)
  assert.deepEqual(report.errors,[])
}finally{
  await writeFile(out+'report.json',JSON.stringify(report,null,2))
  console.log(report.renderer,report.jump,report.result,report.summary,report.twoFingers,report.events.at(-1)?.tag,report.errors.slice(0,3))
  await browser.close()
}

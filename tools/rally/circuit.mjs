import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
const [label='circuit-check',engine='chromium',port=4680,size='1366x768',mode='keys']=process.argv.slice(2)
const out=fileURLToPath(new URL('../../../artifacts/moon-rally/'+label+'/',import.meta.url))
const [width,height]=size.split('x').map(Number)
await mkdir(out,{recursive:true})
const apple=engine==='webkit',touch=mode.includes('touch'),race=!mode.includes('solo')
const browser=await (apple?webkit:chromium).launch({args:apple?[]:['--use-gl=angle','--use-angle=metal']})
const report={mode,engine,version:browser.version(),size,errors:[],events:[]}
try{
  const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1})
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')report.errors.push(e.text())})
  page.on('response',res=>{if(res.status()>=400)report.errors.push(res.status()+' '+res.url())})
  await page.addInitScript(()=>{
    let t,queue=[]
    window.requestAnimationFrame=fn=>queue.push(fn)
    window.advance=ms=>{
      t??=performance.now()
      do{
        const next=queue;queue=[]
        const tick=Math.min(ms,200)
        t+=tick;ms-=tick
        for(const fn of next)fn(t)
      }while(ms>0)
    }
  })
  await page.goto('http://127.0.0.1:'+port+'/moon-rally/')
  const state=val=>page.locator('body[data-state="'+val+'"]').waitFor()
  await state('title').catch(e=>{throw Error(report.errors.join(' ')||e.message)})
  report.renderer=await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  const drive=async(ms=0)=>page.evaluate(ms=>window.advance(ms),ms)
  const snap=async tag=>{
    const data=await page.evaluate(()=>({state:document.body.dataset.state,hud:document.body.innerText}))
    report.events.push({tag,...data})
    await page.screenshot({path:out+tag+'.jpg',type:'jpeg',quality:95,scale:'css'})
  }
  const at=async el=>{
    const rect=await page.locator(el).boundingBox()
    assert.ok(rect,el+' missing')
    return [rect.x+rect.width*.5,rect.y+rect.height*.5]
  }
  const tap=async el=>{
    const [x,y]=await at(el)
    if(touch)await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
  }
  // The browser emits trusted pointer events to the same on-screen pads.
  // Playwright only has single taps, so use its mouse for sustained down/up.
  const steer=async(key,down)=>{
    if(touch){
      if(down){await page.mouse.move(...await at('[data-key="Key'+key.toUpperCase()+'"]'));await page.mouse.down()}
      else await page.mouse.up()
    }else if(down)await page.keyboard.down(key)
    else await page.keyboard.up(key)
  }
  await page.waitForTimeout(510)
  await snap('title')
await tap('#controls');await snap('controls');await tap('#secondary')
  if(mode.includes('menu'))process.exitCode=0
  else{
    await tap(race?'#start':'#trial')
    await drive()
    const shots=new Map([
      [2,'grid'],[14,'right'],[28,'left'],[44,'straight'],[53,'lip'],[62,'lift'],[92,'apex'],[111,'descent'],[132,'touchdown'],
      [159,'rim'],[198,'bank'],[225,'battle'],[261,'esses'],[300,'relay'],[338,'leap'],[365,'dishes'],[392,'solar'],
      [435,'turn'],[496,'sweep'],[538,'slingshot'],[564,'home'],[579,'stripe']
    ])
    let held,drift=false,places=[],boosts=0,boosted=false
    for(let i=1;i<760;i++){
      const info=await page.evaluate(()=>({
        cue:document.querySelector('#line').hidden?'center':document.querySelector('#line').dataset.cue,
        air:!document.querySelector('#tilt').hidden,place:document.querySelector('#place').textContent,
        state:document.body.dataset.state,crash:document.body.dataset.wreck==='true',boost:!document.querySelector('#slide').hidden&&document.querySelector('#skid').textContent==='Boost'
      }))
      if(info.state==='result')break
      if(info.crash){await snap('incident');throw Error('Unexpected crash')}
      if(info.place!==places.at(-1))places.push(info.place)
      if(info.boost&&!boosted)boosts++
      boosted=info.boost
      const key=info.cue==='left'?'a':info.cue==='right'?'d':undefined
      if(held!==key){
        if(held)await steer(held,false)
        if(key)await steer(key,true)
        held=key
      }
      const handbrake=!info.air&&(i%25)<19
      if(drift!==handbrake){
        if(handbrake)await page.keyboard.down('Shift')
        else await page.keyboard.up('Shift')
        drift=handbrake
      }
      await drive(200)
      if(shots.has(i))await snap(shots.get(i))
      if(mode.includes('short')&&i===134)break
    }
    if(held)await steer(held,false)
    await page.keyboard.up('Shift')
    report.places=places;report.boosts=boosts
    if(!mode.includes('short')){
      await state('result')
      await drive(3200)
      await snap('result')
      report.finish=await page.locator('#heading').innerText()
      report.details=await page.locator('#summary').innerText()
      report.record=await page.locator('#best').innerText()
      report.board=await page.locator('#standings').innerText()
      assert.match(report.details,/\d{3} m (jump|drift)/)
      if(race){
        assert.match(report.finish,/^(1st|2nd|3rd|4th) place$/)
        for(const name of ['You','Jim Lovell','Neil Armstrong','Buzz Aldrin'])assert.ok(report.board.includes(name))
        assert.ok(places.length>1)
      }else assert.match(report.finish,/^\d+:\d\d\.\d\d$/)
      await tap('#watch');await drive();await drive(2200);await snap('review')
      await tap('#stop')
      await state('result')
      await page.keyboard.press('p')
      await drive();await drive(9400);await snap('reviewAir')
      await drive(18800)
      await state('result')
      assert.equal(await page.locator('#heading').innerText(),report.finish)
      assert.equal(await page.locator('#summary').innerText(),report.details)
      if(race)assert.equal(await page.locator('#standings').innerText(),report.board)
      await tap('#secondary')
      await tap('#quick')
      await drive();await drive(11400);await snap('jump')
      await drive(11900)
      assert.equal(await page.locator('#phase').textContent(),'Touchdown')
      assert.equal(await page.locator('#range').textContent(),'666')
      await drive(1100)
      await state('result')
      await snap('jumpResult')
      await tap('#secondary')
      await page.keyboard.press('j')
      await drive();await drive(5400);await page.keyboard.down('s')
      await drive(14400);await page.keyboard.up('s');await snap('spin')
      await drive(36000)
      await snap('rest')
      assert.equal(await page.locator('body').getAttribute('data-state'),'driving')
      assert.ok(await page.locator('#wreck').isVisible())
      assert.equal(await page.locator('#speed').innerText(),'0')
      await page.keyboard.down('w');await drive(5000);await page.keyboard.up('w')
      assert.equal(await page.locator('#speed').innerText(),'0')
      await page.keyboard.press('Space');await state('paused')
      await page.keyboard.press('Escape');await state('driving')
      assert.ok(await page.locator('#wreck').isVisible())
      if(touch)await tap('#again')
      else await page.keyboard.press('r')
      await drive();await drive(300)
      assert.ok(!await page.locator('#wreck').isVisible())
      await page.keyboard.press('Escape');await tap('#secondary')
      await state('title')
      assert.equal(await page.locator('#best').innerText(),report.record)
    }
  }
  assert.deepEqual(report.errors,[])
}finally{
  console.log(report.renderer,report.finish,report.details,report.places?.length,report.boosts,report.errors)
  await writeFile(out+'report.json',JSON.stringify(report,null,2))
  await browser.close()
}

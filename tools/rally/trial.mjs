import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
const [label='trial',engine='chromium',port=4680,size='1366x768',mode='keys']=process.argv.slice(2)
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
        const tick=Math.min(ms,100)
        t+=tick;ms-=tick
        for(const fn of next)fn(t)
      }while(ms>0)
    }
  })
  await page.goto('http://127.0.0.1:'+port+'/moon-rally/?sprint')
  const state=val=>page.locator('body[data-state="'+val+'"]').waitFor()
  await state('title')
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
  if(!race)await tap('#trial')
  else if(touch)await tap('#start')
  else await page.keyboard.down('w')
  await drive()
  let time=0
  for(const [target,key,tag] of [
    [.6,null,'grid'],[2.013,'d'],[3.48,null,'right'],[4.166,'D'],
    [6.65,null,'bend'],[7.55,'a'],[9.6,null,'left'],[11.558,'A'],
    [14,null,'straight'],[20.75,null,'lip'],[23,null,'lift'],[27.1,null,'apex'],
    [32,null,'descent'],[34,null,'impact'],[35.33,'a'],[38.95,null,'exit'],
    [41.8,null,'turn'],[43.37,'A','sprint'],[46,null,'result']
  ]){
    await drive((target-time)*1000)
    time=target
    if(key)await steer(key.toLowerCase(),key.toLowerCase()===key)
    if(tag)await snap(tag)
    if(await page.locator('body').getAttribute('data-state')==='result'&&tag!=='result'){await snap('result');break}
  }
  if(!touch)await page.keyboard.up('w')
  await state('result')
  report.finish=await page.locator('#heading').innerText()
  report.details=await page.locator('#summary').innerText()
  report.record=await page.locator('#best').innerText()
  console.log(report.finish,report.details,report.record)
  if(race){
    assert.match(report.finish,/^(1st|2nd|3rd|4th) place$/)
    const board=await page.locator('#standings').innerText()
    report.board=board
    for(const name of ['You','Jim Lovell','Neil Armstrong','Buzz Aldrin'])assert.ok(board.includes(name))
    assert.ok(!report.record)
  }else assert.match(report.finish,/^[0-9]+\.[0-9]+ s$/)
  await tap('#watch');await drive();await drive(2200);await snap('review')
  await tap('#stop')
  await state('result')
  assert.equal(await page.locator('#heading').innerText(),report.finish)
  await page.keyboard.press('p')
  await drive();await drive(6900);await snap('reviewAir')
  await drive(8600);await snap('reviewContact')
  await drive(9400)
  await state('result')
  assert.equal(await page.locator('#heading').innerText(),report.finish)
  assert.equal(await page.locator('#summary').innerText(),report.details)
  if(race)assert.equal(await page.locator('#standings').innerText(),report.board)
  await tap('#secondary')
  await page.reload()
  await state('title')
  assert.equal(await page.locator('#best').innerText(),report.record)
  await tap(race?'#start':'#trial')
  await page.keyboard.down('d')
  await drive();await drive(8400);await snap('leaving')
  await drive(6900);await snap('spin')
  await page.keyboard.up('d')
  await drive(16500)
  await snap('wreck')
  assert.equal(await page.locator('body').getAttribute('data-state'),'driving')
  assert.ok(await page.locator('#wreck').isVisible())
  await page.keyboard.down('w');await drive(16800);await page.keyboard.up('w')
  await snap('rest')
  assert.ok(await page.locator('#wreck').isVisible())
  if(race)assert.match(await page.locator('#outcome').innerText(),/won in/)
  await page.keyboard.press('Space')
  await state('paused')
  await page.keyboard.press('Escape')
  await state('driving')
  await drive();await drive(1000)
  assert.ok(await page.locator('#wreck').isVisible())
  assert.equal(await page.locator('#touch').isVisible(),false)
  assert.equal(await page.locator('#reset').isVisible(),false)
  assert.equal(await page.locator('#speed').innerText(),'0')
  if(touch)await tap('#again')
  else await page.keyboard.press('r')
  await drive();await drive(100)
  assert.ok(!await page.locator('#wreck').isVisible())
  assert.equal(await page.locator('#position').isVisible(),race)
  await page.keyboard.press('Escape')
  await state('paused')
  await tap('#secondary')
  await state('title')
  assert.equal(await page.locator('#best').innerText(),report.record)
  assert.deepEqual(report.errors,[])
}finally{
  await writeFile(out+'report.json',JSON.stringify(report,null,2))
  await browser.close()
}

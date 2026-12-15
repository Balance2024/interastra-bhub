// Browser-only surface checks. The input path is ordinary keyboard or touch.
// Only the draw clock is advanced, never the state of the running game.
import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
import {line} from './line.mjs'
const [label='layout',engine='chromium',port=4681]=process.argv.slice(2)
const out=fileURLToPath(new URL('../../../artifacts/moon-rally/'+label+'/',import.meta.url))
await mkdir(out,{recursive:true})
const apple=engine==='webkit'
const browser=await (apple?webkit:chromium).launch({args:apple?[]:['--use-gl=angle','--use-angle=metal']})
const report={engine,version:browser.version(),errors:[],issues:[],checks:0,results:[]}
const sizes=[
  [[320,568],[375,667],[390,844],[430,932],[568,320],[844,390],[768,1024],[1024,768]],
  [[720,480],[900,640],[1280,720],[1366,768],[1600,1000],[1920,801]]
]
try{
  for(const [index,group] of sizes.entries()){
    const touch=index===0
    const page=await browser.newPage({viewport:{width:960,height:680},hasTouch:touch,isMobile:touch})
    page.on('pageerror',e=>report.errors.push(e.message))
    page.on('console',e=>{if(e.type()==='error')report.errors.push(e.text())})
    page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url())})
    await page.addInitScript(()=>{
      let t,queue=[]
      window.requestAnimationFrame=fn=>queue.push(fn)
      window.draw=ms=>{
        t??=performance.now()
        do{
          const active=queue;queue=[]
          const dt=Math.min(ms,150)
          ms-=dt
          t+=dt
          for(const fn of active)fn(t)
        }while(ms>0)
      }
    })
    await page.goto('http://127.0.0.1:'+port+'/moon-rally/')
    const frame=async(ms=0)=>await page.evaluate(ms=>window.draw(ms),ms)
    const state=()=>page.locator('body').getAttribute('data-state')
    const press=async selector=>{
      const box=await page.locator(selector).boundingBox()
      assert.ok(box,selector+' missing')
      const x=box.x+box.width/2,y=box.y+box.height/2
      if(touch)await page.touchscreen.tap(x,y)
      else await page.mouse.click(x,y)
    }
    await page.waitForSelector('body[data-state="title"]')
    await page.waitForTimeout(420)
    const check=async(tag,expected=tag)=>{
      assert.equal(await state(),expected)
      for(const [width,height] of group){
        await page.setViewportSize({width,height})
        await page.evaluate(()=>window.dispatchEvent(new Event('resize')))
        await frame()
        const prefix=width+'x'+height+'-'+tag
        const output=await page.evaluate(()=>{
          const entries=[],problems=[]
          const selectors='button,main a,#hull,#jetGauge,#returning,#target,#brand,h1,h2,p,footer,#roll label,#rolling,#velocity,#height,#tilt,#note,#phase,#hint,.data,#stats,#eyebrow,#clock,#line,#position,#standings,#cause,#outcome,#slide,#lapMap'
          for(const a of document.querySelectorAll(selectors)){
            const r=a.getBoundingClientRect()
            if(!r.width||!r.height)continue
            const name=a.id||a.dataset.key||a.className||a.tagName
            if(r.left<-.5||r.top<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5)problems.push(name+' clipped')
            if(a.tagName==='BUTTON'&&!a.disabled&&!a.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)))problems.push(name+' blocked')
            for(const [id,o] of entries){
              if(r.left<o.right-.5&&r.right>o.left+.5&&r.top<o.bottom-.5&&r.bottom>o.top+.5)problems.push(name+' overlaps '+id)
            }
            entries.push([name,r])
          }
          return problems
        })
        report.checks++
        if(output.length)report.issues.push([prefix,...output])
        if(output.length||[320,390,568,1024,1280].includes(width))await page.screenshot({type:'jpeg',quality:90,scale:'css',path:out+prefix+'.jpg'})
      }
    }
    await check('title')
    await press('#controls')
    await check('help')
    await press('#assist')
    assert.equal(await page.locator('#assist').getAttribute('aria-pressed'),'false')
    await press('#assist')
    await press('#secondary')
    await press('#quick')
    await frame();await frame(1400)
    await check('approach','driving')
    await press('#pause')
    await check('paused')
    const before=await page.locator('#range').textContent()
    await frame(1200)
    assert.equal(await page.locator('#range').textContent(),before)
    await press('#start')
    await frame();await frame(8400)
    assert.equal(await page.locator('#phase').textContent(),'Jump distance')
    if(!touch){
      await page.keyboard.down('w')
      await frame(150)
      await page.keyboard.up('w')
    }
    await frame(3750)
    await check('flight','driving')
    await frame(14100)
    await check('result')
    const status=await page.locator('#heading').innerText()
    report.results.push({touch,status,score:await page.locator('#stats').innerText()})
    assert.equal(status,'Clean landing')
    await press('#start');await frame();await frame(400)
    await press('#reset');await frame();await frame(170)
    assert.equal(await state(),'driving')
    await press('#pause');await press('#secondary')
    if(await page.locator('#assist').getAttribute('aria-pressed')==='false')await press('#assist')
    await press('#start')
    await frame();await frame(700)
    await check('grid','driving')
    await frame(13600)
    await page.keyboard.down('s')
    await frame(16400)
    await page.keyboard.up('s')
    await page.locator('#wreck').waitFor({timeout:2000})
    await check('wreck','driving')
    await press('#again');await frame()
    await frame(9600)
    await press('#turbo');await frame(680)
    assert.equal(await page.locator('#turbo').getAttribute('data-state'),'active')
    await check('turbo','driving')
    await frame(9600)
    assert.equal(await page.locator('#turbo').getAttribute('data-state'),'spent')
    await check('turbo-air','driving')
    for(let i=0;i<115&&await page.locator('#returning').isHidden();i++)await frame(200)
    assert.equal(await page.locator('#returnReason').textContent(),'Jump too long')
    await check('off-course','driving')
    await frame(3160)
    assert.ok(await page.locator('#returning').isHidden())
    assert.equal(await page.locator('#turbo').getAttribute('data-state'),'spent')
    await check('rejoined','driving')
    await press('#reset');await frame()
    // Drive a lap in two stretches, reading the same suggested steering as a player.
    const lap=async count=>page.evaluate(count=>{
      const send=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true,cancelable:true}))
      const guide=document.getElementById('line')
      let held
      send('ShiftLeft',true)
      for(let i=0;i<count&&document.body.dataset.state==='driving';i++){
        const key=guide.hidden?null:guide.dataset.cue==='left'?'KeyA':guide.dataset.cue==='right'?'KeyD':null
        if(held!==key){
          if(held)send(held,false)
          if(key)send(key,true)
          held=key
        }
        window.draw(150)
      }
      if(held)send(held,false)
      send('ShiftLeft',false)
    },count)
    await lap(121)
    await check('raceFlight','driving')
    await lap(810)
    await check('finish','result')
    assert.match(await page.locator('#heading').innerText(),/place/)
    assert.match(await page.locator('#eyebrow').textContent(),/One lap/)
    await press('#secondary')
    await press('#longJump')
    await page.waitForURL('**/?moonshot')
    await page.locator('body[data-state="title"]').waitFor()
    await page.waitForTimeout(410)
    await check('shot-title','title')
    await press('#controls');await check('shot-help','help')
    await press('#start');await frame()
    const layout=Number((await page.locator('#note').textContent()).match(/\d+/)[0])-1
    const commands=line({layout}).events
    let elapsed=0,held=0,power=false
    async function driveShot(until){
      const key=sign=>sign<0?'a':'d'
      while(commands.length&&commands[0].time<=until){
        const ev=commands.shift()
        await frame(ev.time-elapsed)
        elapsed=ev.time
        if(held!==ev.steer){
          if(held)await page.keyboard.up(key(held))
          if(ev.steer)await page.keyboard.down(key(ev.steer))
          held=ev.steer
        }
        if(power!==ev.boost){
          if(ev.boost)await page.keyboard.down('Space')
          else await page.keyboard.up('Space')
          power=ev.boost
        }
      }
      await frame(until-elapsed)
      elapsed=until
    }
    await driveShot(2200)
    await check('shot-grid','driving')
    await press('#pause');await check('shot-pause','paused')
    await press('#start');await frame();await driveShot(18900)
    await check('shot-boost','driving')
    await driveShot(31000);await check('shot-flight','driving')
    await press('#fast')
    await frame(180)
    assert.equal(await page.locator('#fast').getAttribute('aria-pressed'),'true')
    await check('shot-fast','driving')
    await frame(17000)
    await check('shot-result','result')
    await press('#secondary')
    await check('shot-best','title')
    await press('#start');await frame()
    await page.keyboard.down('Space')
    await frame(7300)
    await page.keyboard.up('Space')
    await page.locator('#wreck').waitFor({timeout:2000})
    await check('shot-crash','driving')
    await press('#again');await frame();await frame(1250)
    await check('shot-retry','driving')
    await page.close()
  }
  assert.deepEqual(report.errors,[])
  assert.deepEqual(report.issues,[])
}finally{
  console.log(JSON.stringify(report))
  await writeFile(out+'report.json',JSON.stringify(report,null,2))
  await browser.close()
}

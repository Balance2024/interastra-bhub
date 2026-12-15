import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
import {line} from './line.mjs'

const [label='moonshot/check',engine='chromium',port=4680,size='1440x900',mode='keys']=process.argv.slice(2)
const out=fileURLToPath(new URL('../../../artifacts/moon-rally/'+label+'/',import.meta.url))
const [width,height]=size.split('x').map(Number)
await mkdir(out,{recursive:true})
const apple=engine==='webkit',touch=mode.includes('touch')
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
        const dt=Math.min(ms,200)
        t+=dt;ms-=dt
        for(const fn of next)fn(t)
      }while(ms>0)
    }
  })
  const state=val=>page.locator('body[data-state="'+val+'"]').waitFor({timeout:12000}).catch(e=>{throw Error(report.errors.join(' ')||e.message)})
  const drive=(ms=0)=>page.evaluate(ms=>window.advance(ms),ms)
  const snap=async tag=>{
    const data=await page.evaluate(()=>({state:document.body.dataset.state,hud:document.body.innerText}))
    report.events.push({tag,...data})
    await page.screenshot({path:out+tag+'.jpg',type:'jpeg',quality:94,scale:'css'})
  }
  const point=async(selector,id=1)=>{
    const b=await page.locator(selector).boundingBox()
    assert.ok(b,selector+' missing')
    return {x:b.x+b.width/2,y:b.y+b.height/2,id}
  }
  const tap=async sel=>{
    const {x,y}=await point(sel)
    if(touch)await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
  }
  const cdp=touch&&!apple?await page.context().newCDPSession(page):null
  let fingers=[]
  const control=async(key,down)=>{
    if(touch&&cdp){
      const id=['a','d','Space'].indexOf(key)+1
      const released=fingers.filter(p=>p.id===id)
      if(down)fingers.push(await point(key==='Space'?'#jet':'[data-key="Key'+key.toUpperCase()+'"]',id))
      else fingers=fingers.filter(p=>p.id!==id)
      // Chromium takes the changed contacts for touchEnd, not the active set.
      await cdp.send('Input.dispatchTouchEvent',{type:down?'touchStart':'touchEnd',touchPoints:down?fingers:released})
      const held=await page.locator('#touch .held').evaluateAll(nodes=>nodes.map(n=>n.dataset.key).sort())
      assert.deepEqual(held,fingers.map(p=>['','KeyA','KeyD','Space'][p.id]).sort())
      report.maxFingers=Math.max(fingers.length,report.maxFingers||0)
    }else if(touch&&key==='Space'){
      if(down){
        const {x,y}=await point('#jet')
        await page.mouse.move(x,y);await page.mouse.down()
      }else await page.mouse.up()
    }else if(down)await page.keyboard.down(key)
    else await page.keyboard.up(key)
  }
  await page.goto('http://127.0.0.1:'+port+'/moon-rally/')
  await state('title')
  await page.waitForTimeout(400)
  await snap('menu')
  await tap('#longJump')
  await page.waitForURL('**/?moonshot')
  await state('title')
  report.renderer=await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  await page.waitForTimeout(440)
  await snap('title')
  await tap('#controls');await snap('controls');await tap('#secondary')
  await tap('#start');await drive()
  const activeField=async()=>Number((await page.locator('#note').textContent()).match(/\d+/)[0])-1
  const layout=await activeField()
  report.field=layout+1
  const {r,events}=line({layout})
  const shots=[[0,'grid'],[470,'steer'],[2540,'slalom'],[5100,'crater'],[7080,'weave'],[9650,'rocks'],[15400,'rise'],
    [16600,'approach'],[18000,'boost'],[18900,'turn'],[20200,'ramp'],[21180,'launch'],[22600,'lift'],[25400,'ascent'],
    [30000,'earth'],[36500,'apex'],[43000,'panorama'],[49100,'descent'],[53100,'arrival'],[54800,'landing'],[55300,'runout'],[58400,'result']]
  async function follow(events,shots){
    let last=0,prior=0,boost=false
    const key=sign=>sign<0?'a':'d'
    for(const item of [...events,...shots.map(([time,tag])=>({time,tag}))].sort((a,b)=>a.time-b.time)){
      if(item.time>last)await drive(item.time-last)
      last=item.time
      if(item.tag){
        await snap(item.tag)
        continue
      }
      if(prior!==item.steer){
        if(prior)await control(key(prior),false)
        if(item.steer)await control(key(item.steer),true)
        prior=item.steer
      }
      if(boost!==item.boost){
        await control('Space',item.boost)
        boost=item.boost
      }
    }
  }
  await follow(events,shots)
  await state('result')
  report.score=await page.locator('#heading').textContent()
  report.summary=await page.locator('#summary').textContent()
  assert.match(report.summary,/Clean approach/)
  const metres=Number(report.score.replace(/[^0-9]/g,''))
  assert.ok(Math.abs(metres-r.range)<10,report.score)
  assert.ok(metres>3000)
  await tap('#watch');await drive(0);await drive(11800);await snap('replay')
  await drive(32000);await state('result')
  assert.equal(report.score,await page.locator('#heading').textContent())
  await tap('#start');await drive(0)
  assert.notEqual(await activeField(),layout)
  await control('Space',true);await drive(700);await control('Space',false)
  await snap('early')
  const fuel=await page.locator('#jetFuel').textContent()
  await tap('#pause');await state('paused');await drive(1500);await snap('pause')
  await tap('#start');await drive();await drive(450)
  assert.equal(await page.locator('#jetFuel').textContent(),fuel)
  await tap('#reset');await drive()
  const nextField=await activeField()
  await control('Space',true);await drive(3600);await control('Space',false)
  await snap('impact')
  assert.equal(await page.locator('#hull').getAttribute('data-armor'),'2')
  await drive(850)
  assert.equal(await page.locator('#hull').getAttribute('data-armor'),'1')
  await snap('critical')
  await drive(2450)
  await snap('crash')
  await drive(23600)
  await snap('rest')
  assert.equal(await page.locator('#outcome').textContent(),'Rover stopped')
  await tap('#again');await drive()
  assert.equal(await activeField(),nextField)
  const shorter=line({layout:nextField,burn:Infinity})
  await follow(shorter.events,[[50200,'short']]);await state('result')
  assert.match(await page.locator('#summary').textContent(),/Clean approach/)
  assert.equal(await page.locator('#eyebrow').textContent(),'Long jump')
  // A damaged rover can finish. Use a full early charge for a slower,
  // non-fatal hit and check that time compression preserves the score.
  await tap('#start');await drive()
  const roughField=await activeField()
  const recovery=line({layout:roughField,burn:-1200})
  await follow(recovery.events,[[26500,'recovery']])
  await tap('#fast');await drive(180)
  assert.equal(await page.locator('#fast').getAttribute('aria-pressed'),'true')
  await drive(20000);await state('result');await snap('damaged')
  assert.match(await page.locator('#summary').textContent(),/^1 impact /)
  report.recovery=await page.locator('#heading').textContent()
  const after=Number(report.recovery.replace(/[^0-9]/g,''))
  assert.ok(Math.abs(after-recovery.r.range)<10,report.recovery)
  await page.reload();await state('title');await page.waitForTimeout(400)
  await snap('best')
  assert.match(await page.locator('#best').textContent(),new RegExp(report.score))
  await tap('#toRally')
  await page.waitForURL('**/moon-rally/')
  await state('title')
  await tap('#start');await drive(0);await drive(530);await snap('race')
  assert.match(await page.locator('#clock').textContent(),/Lap 1 of 1/)
  assert.match(await page.locator('#position').textContent(),/(1st|2nd|3rd|4th) place/)
  assert.deepEqual(report.errors,[])
}finally{
  await writeFile(out+'report.json',JSON.stringify(report,null,2))
  console.log(report.renderer,report.score,report.summary,report.maxFingers,report.events.at(-1),report.errors.slice(0,2))
  await browser.close()
}

import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {strict as assert} from 'node:assert'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
const [label='draft',engine='chromium',port='4680',size='1440x900',scenario='jump']=process.argv.slice(2)
const [width,height]=size.split('x').map(Number)
const mobile=width<960||height<540
const out=fileURLToPath(new URL('../../../artifacts/moon-rally/'+label+'/',import.meta.url))
await mkdir(out,{recursive:true})
const browser=await (engine==='webkit'?webkit:chromium).launch({args:engine==='webkit'?[]:['--use-gl=angle','--use-angle=metal']})
const report={engine,version:browser.version(),size,scenario,errors:[],captures:[]}
try{
  const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1})
  page.on('pageerror',e=>{console.log(e.message);report.errors.push(e.message)})
  page.on('console',e=>{if(e.type()==='error'){console.log(e.text().slice(0,1900));report.errors.push(e.text())}})
  page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url())})
  // The capture clock is confined to this browser. Step through real game
  // frames with a coarser draw interval while preserving every physics tick.
  if(scenario!=='live')await page.addInitScript(()=>{
    let t,queue=[]
    window.requestAnimationFrame=fn=>queue.push(fn)
    window.paint=delta=>{
      t??=performance.now()
      const dirty=queue;queue=[]
      t+=delta
      for(const fn of dirty)fn(t)
    }
  })
  const start=Date.now()
  await page.goto('http://127.0.0.1:'+port+'/moon-rally/?sprint',{waitUntil:'load'})
  await page.waitForSelector('[data-state="title"],[data-state="error"]',{timeout:20000})
  Object.assign(report,await page.evaluate(()=>{
    const c=document.querySelector('canvas'),gl=c.getContext('webgl2')
    return {state:document.body.dataset.state,renderer:gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),buffer:[c.width,c.height]}
  }))
  report.readyMs=Date.now()-start
  console.log(report)
  const snap=async name=>{
    const info=await page.evaluate(()=>({state:document.body.dataset.state,text:document.body.innerText}))
    report.captures.push({name,...info})
    await page.screenshot({type:'jpeg',quality:95,scale:'css',path:resolve(out,name+'.jpg')})
    console.log(name,info.state)
  }
  await page.waitForTimeout(540)
  await snap('title')
  assert.equal(report.state,'title')
  if(['jump','long','live','trim','replay','manual','tumble','short'].includes(scenario)){
    if(['short','long'].includes(scenario)){
      await page.locator('#controls').dispatchEvent('click')
      if(scenario==='long')for(let i=0;i<6;i++)await page.keyboard.press('ArrowRight')
      if(scenario==='short')for(let i=0;i<5;i++)await page.keyboard.press('ArrowLeft')
    }
    if(['manual','tumble'].includes(scenario))await page.keyboard.press('t')
    await page.keyboard.press('j')
    await page.keyboard.down('w')
    if(scenario!=='live')await page.evaluate(()=>window.paint(0))
    let t=0
    for(const [sec,key] of [[.4,'start'],[5.1,'approach'],[7.8,'lip'],[9.7,'air'],[14.2,'apex'],[18,'descent'],[20.6,'impact'],[22.35,'runout'],[28,'result']]){
      if(scenario==='live')await page.waitForTimeout((sec-t)*1000)
      else await page.evaluate(ms=>{
        while(ms>100){window.paint(100);ms-=100}
        window.paint(ms)
      },(sec-t)*1000)
      t=sec
      if(key==='air')await page.keyboard.up('w')
      if(scenario==='tumble'&&key==='air'){
        await page.evaluate(()=>window.paint(50))
        t+=.05
        await page.keyboard.down('w')
      }
      if(scenario==='trim'&&key==='apex')await page.keyboard.down('s')
      if(scenario==='trim'&&key==='descent')await page.keyboard.up('s')
      await snap(key)
    }
    if(['tumble','short'].includes(scenario)){
      await page.keyboard.up('w')
      assert.equal(report.captures.at(-1).state,'driving')
      assert.ok(await page.locator('#wreck').isVisible())
      await page.evaluate(()=>{for(let i=0;i<480;i++)window.paint(150)})
      await snap('rest')
      assert.ok(await page.locator('#wreck').isVisible())
      assert.equal(await page.locator('#speed').innerText(),'0')
    }else assert.equal(report.captures.at(-1).state,'result')
    if(scenario==='replay'||scenario==='manual'){
      const score=await page.locator('#stats').innerText()
      const heading=await page.locator('#heading').innerText()
      await page.keyboard.press('p')
      await page.evaluate(()=>window.paint(0))
      t=0
      for(const [sec,key] of [[.85,'replayLip'],[2.95,'replayAir'],[7,'replayApex'],[12.2,'replayDrop'],[14.69,'replayContact'],[14.96,'replayLanding'],[15.5,'replayBounce'],[18.2,'replayRunout'],[24,'replayEnd']]){
        await page.evaluate(ms=>{
          while(ms>50){window.paint(50);ms-=50}
          window.paint(ms)
        },(sec-t)*1000)
        t=sec
        await snap(key)
        assert.equal(report.captures.at(-1).state,key==='replayEnd'?'result':'driving')
      }
      assert.equal(await page.locator('#stats').innerText(),score)
      assert.equal(await page.locator('#heading').innerText(),heading)
      await page.keyboard.press('p')
      await page.keyboard.press('Escape')
      await page.keyboard.press('p')
      assert.equal(await page.locator('body').getAttribute('data-state'),'result')
    }
    await page.keyboard.press('r')
    await page.keyboard.press('Escape')
    await snap('paused')
    assert.equal(report.captures.at(-1).state,'paused')
  }
  assert.deepEqual(report.errors,[])
}finally{
  await browser.close()
  await writeFile(out+'report.json',JSON.stringify(report,null,2))
}

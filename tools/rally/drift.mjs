// Hold two independent fingers through the first right. Chromium's native
// touch injection sends both contacts to the page at once.
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
const [label='circuit/drift',port=4681]=process.argv.slice(2)
const out=fileURLToPath(new URL('../../../artifacts/moon-rally/'+label+'/',import.meta.url))
await mkdir(out,{recursive:true})
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=metal']})
const report={engine:browser.version(),runs:[],errors:[]}
try{
  for(const [width,height,touch] of [[1512,982,false],[844,390,true],[390,844,true],[320,568,true]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1})
    page.on('pageerror',e=>report.errors.push(e.message))
    page.on('console',e=>{if(e.type()==='error')report.errors.push(e.text())})
    await page.addInitScript(()=>{
      let pending=[],t=0
      window.requestAnimationFrame=fn=>pending.push(fn)
      window.advance=ms=>{
        t=t||performance.now()
        do{
          const dt=Math.min(ms,50)
          t+=dt;ms-=dt
          const draw=pending;pending=[]
          for(const fn of draw)fn(t)
        }while(ms>0)
      }
    })
    const frame=ms=>page.evaluate(ms=>window.advance(ms),ms)
    const btn=id=>page.locator(id)
    const capture=step=>page.screenshot({path:out+width+'-'+step+'.jpg',type:'jpeg',quality:96,scale:'css'})
    const point=async(selector,id)=>{
      const rect=await btn(selector).boundingBox()
      assert.ok(rect,selector)
      return {x:rect.x+rect.width/2,y:rect.y+rect.height/2,id}
    }
    const cdp=await page.context().newCDPSession(page)
    const fingers=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    await page.goto('http://127.0.0.1:'+port+'/moon-rally/')
    await btn('body[data-state=title]').waitFor()
    await page.waitForTimeout(430)
    await capture('title')
    const start=await point(touch?'#trial':'#start',1)
    if(touch)await page.touchscreen.tap(start.x,start.y)
    else await page.mouse.click(start.x,start.y)
    await frame(0)
    let right
    if(touch){
      right=await point('[data-key="KeyD"]',1)
      const drift=await point('#drift',2)
      await fingers('touchStart',right)
      await fingers('touchStart',right,drift)
      assert.equal(await page.locator('#touch .held').count(),2)
    }else{
      await page.keyboard.down('d');await page.keyboard.down('Shift')
    }
    await frame(1030)
    const cue=await btn('#skid').textContent()
    assert.match(cue,/Ready/)
    await capture('drift')
    const before=Number(await btn('#speed').textContent())
    if(touch){
      await fingers('touchEnd')
      assert.equal(await page.locator('#touch .held').count(),0)
    }else{
      await page.keyboard.up('d');await page.keyboard.up('Shift')
    }
    await frame(470)
    await capture('boost')
    const after=Number(await btn('#speed').textContent())
    assert.equal(await btn('#skid').textContent(),'Boost')
    assert.ok(after>before+10)
    if(touch){
      const left=await point('[data-key="KeyA"]',3)
      await fingers('touchStart',left)
      await frame(160)
      assert.equal(await page.locator('#touch .held').count(),1)
      await fingers('touchCancel')
      assert.equal(await page.locator('#touch .held').count(),0)
    }
    report.runs.push({width,height,touch,cue,before,after})
    await page.close()
  }
  assert.deepEqual(report.errors,[])
}finally{
  console.log(report)
  await writeFile(out+'report.json',JSON.stringify(report,null,2))
  await browser.close()
}

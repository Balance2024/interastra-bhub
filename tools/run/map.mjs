import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {epoch,bodyIndex} from '../../src/system.ts'

const [dir='beacon',engine='chromium',port=4631,...sizes]=process.argv.slice(2)
const live=port==='live'
const origin=live?'https://interastra.online':'http://127.0.0.1:'+port
const out='../artifacts/saturn-run/'+dir+'/map-'+engine
await mkdir(out,{recursive:true})
const browser=await (engine==='webkit'?webkit:chromium).launch({args:engine==='webkit'?[]:['--use-gl=angle','--use-angle=metal']})
const reports=[]
try{
  for(const size of sizes.length?sizes:['1440x900','844x390','390x844']){
    const [width,height]=size.split('x').map(Number)
    const touch=width<960
    const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,extraHTTPHeaders:{DNT:'1'},
      storageState:{cookies:[],origins:[{origin,localStorage:[{name:'interastra.analytics.off',value:'1'}]}]}})
    const report={size,errors:[]}
    ctx.on('page',p=>p.on('pageerror',e=>report.errors.push(e.message)))
    const page=await ctx.newPage()
    page.setDefaultTimeout(12000)
    const tap=selector=>touch?page.tap(selector):page.click(selector)
    const snap=tag=>page.screenshot({path:out+'/'+size+'-'+tag+'.jpg',type:'jpeg',quality:94})
    const openChart=()=>touch?page.touchscreen.tap(width*.5,height*.69):page.keyboard.press('n')
    const switchView=()=>touch?page.touchscreen.tap(width*.5,height*.33):page.click('#switch-view')
    const flight=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('space-explorer.flight.2')).flight)
    const beacon=page.locator('#runBeacon')
    const visible=()=>beacon.waitFor({state:'visible'})
    const hidden=()=>beacon.waitFor({state:'hidden'})
    // Exercise local offline timing in a disposable browser context. The
    // optional Vite clock service runs in real time, outside Playwright.
    await page.route('**/_flight/**',route=>route.abort('internetdisconnected'))
    if(live){
      await page.goto(origin+'/saturn-run/')
      await page.waitForSelector('body[data-state="failed"]')
      assert.equal(await page.locator('#reload').textContent(),'Go to flight')
      await snap('locked')
      report.blocked=true
    }
    await page.goto(origin+'/')
    await page.waitForSelector('#startup',{state:'hidden',timeout:60000})
    await snap('home')
    await tap('#orbit-menu-trigger')
    assert.equal(await page.locator('#orbit-menu a[href="/saturn-run/"]').count(),0)
    await tap('#orbit-menu-flight')
    await tap('#enter')
    await page.waitForFunction(()=>performance.getEntriesByName('flight.seated').length>0)
    report.gpu=await page.evaluate(()=>{
      const gl=document.querySelector('#space').getContext('webgl2')
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    })
    await hidden()
    assert.equal((await flight()).anchor.body,bodyIndex('sol.earth'))
    await openChart()
    await page.waitForSelector('#chart.expanded')
    assert.ok(await page.locator('#ringHint').isHidden())
    await tap('.destination[data-id="sol.saturn"]')
    await page.waitForSelector('#ringHint')
    await page.waitForTimeout(760)
    await snap('chart')
    assert.equal(await page.locator('#chart a[href="/saturn-run/"]').count(),0)
    await hidden()
    await tap('#engage')
    await page.waitForSelector('#chart',{state:'hidden'})
    const {trip}=await flight()
    assert.equal(trip.body,bodyIndex('sol.saturn'))
    report.seconds=trip.total
    // Only this isolated test profile advances to a later wall time.
    // The game's own route and clock handle the complete transfer.
    const at=offset=>page.clock.setFixedTime(new Date((epoch+trip.destination.start+offset)*1000))
    await at(-2)
    await page.waitForFunction(t=>JSON.parse(localStorage.getItem('space-explorer.flight.2')).flight.t>t,trip.destination.start-3)
    assert.ok((await flight()).trip)
    await hidden()
    await snap('approach')
    await at(1)
    await visible()
    await snap('arrival')
    await at(36)
    await page.waitForTimeout(850)
    await visible()
    await snap('cockpit')
    const before=await flight()
    assert.equal(before.anchor.body,bodyIndex('sol.saturn'))
    assert.equal(before.trip,null)
    assert.ok(await page.locator('#moonBeacon').isHidden())
    const moon=await ctx.newPage()
    await moon.goto(origin+'/moon-rally/')
    await moon.waitForSelector('body[data-state="locked"]')
    await moon.close()
    await page.bringToFront()
    report.moonBlocked=true
    const box=await beacon.boundingBox()
    assert.ok(box.width>=44&&box.height>=44)
    const caption=await beacon.locator('span').boundingBox()
    assert.ok(caption.x>=0&&caption.x+caption.width<=width&&caption.y>=0&&caption.y+caption.height<=height)
    await page.keyboard.press('h')
    await hidden()
    await page.keyboard.press('h')
    await visible()
    await openChart()
    await page.waitForSelector('#chart.expanded')
    await hidden()
    if(touch)await tap('#chart .dismiss')
    else await page.keyboard.press('Escape')
    await page.waitForSelector('#chart',{state:'hidden'})
    await visible()
    await switchView()
    await page.waitForTimeout(720)
    await visible()
    await snap('exterior')
    if(width!==844){
      await switchView()
      await page.waitForTimeout(720)
      await visible()
    }
    if(!touch){
      // The target should disappear when the pilot looks away.
      await page.mouse.move(width*.48,height*.3)
      await page.mouse.down()
      await page.mouse.move(width*.9,height*.3,{steps:9})
      await page.mouse.up()
      await hidden()
      await page.keyboard.press('r')
      await visible()
      await page.waitForTimeout(730)
    }
    const [game]=await Promise.all([ctx.waitForEvent('page'),tap('#runBeacon')])
    await game.waitForSelector('body[data-state="title"]')
    assert.equal(new URL(game.url()).pathname,'/saturn-run/')
    assert.equal(await game.evaluate(()=>window.opener),null)
    await game.evaluate(()=>{
      window.writes=[]
      const write=Storage.prototype.setItem
      Storage.prototype.setItem=function(k,v){window.writes.push(k);return write.call(this,k,v)}
    })
    if(touch)await game.tap('#start')
    else await game.click('#start')
    await game.waitForSelector('body[data-state="result"]')
    report.writes=await game.evaluate(()=>window.writes)
    assert.ok(report.writes.length&&report.writes.every(k=>k.startsWith('interastra.run.')))
    await game.close()
    await page.bringToFront()
    await at(52)
    await visible()
    await page.waitForFunction(t=>JSON.parse(localStorage.getItem('space-explorer.flight.2')).flight.t>t,before.t)
    const after=await flight()
    assert.deepEqual(after.anchor,before.anchor)
    assert.equal(after.trip,null)
    report.orbit=after.bodyIds[after.anchor.body]
    await page.reload()
    await visible()
    assert.deepEqual((await flight()).anchor,before.anchor)
    report.restored=true
    if(!touch){
      await beacon.focus()
      const [second]=await Promise.all([ctx.waitForEvent('page'),page.keyboard.press('Enter')])
      await second.waitForSelector('body[data-state="title"]')
      await second.close()
      await page.bringToFront()
      await visible()
      report.keyboard=true
    }
    const final=live?(await Promise.all([ctx.waitForEvent('page'),tap('#runBeacon')]))[0]:null
    if(final){
      await final.waitForSelector('body[data-state="title"]')
      await page.bringToFront()
    }
    await page.keyboard.press('b')
    await hidden()
    assert.equal((await flight()).anchor,null)
    if(final){
      await final.bringToFront()
      await final.waitForSelector('body[data-state="failed"]')
      assert.equal(await final.locator('#reload').textContent(),'Go to flight')
      report.revoked=true
    }
    assert.deepEqual(report.errors,[])
    console.log(report)
    reports.push(report)
    await ctx.close()
  }
  await writeFile(out+'/report.json',JSON.stringify({version:browser.version(),reports},null,2))
}finally{await browser.close()}

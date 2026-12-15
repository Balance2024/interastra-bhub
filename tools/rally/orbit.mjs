// Follow the real cockpit map in a fresh profile. By default only the
// browser clock advances. "timed" uses the actual public flight service.
import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {epoch,bodyIndex} from '../../src/system.ts'

const [label='check',engine='chromium',target='4682',...sizes]=process.argv.slice(2)
const timed=target==='timed',live=timed||target==='live'
const origin=live?'https://interastra.online':'http://127.0.0.1:'+target
const dir='../artifacts/moon-orbit-deploy/'+label
await mkdir(dir,{recursive:true})
const browser=await (engine==='webkit'?webkit:chromium).launch({args:engine==='webkit'?[]:['--use-gl=angle','--use-angle=metal']})
const evidence={origin,engine,version:browser.version(),timed,results:[]}
try{
  for(const size of sizes.length?sizes:['1440x900','390x844','844x390']){
    const [width,height]=size.split('x').map(Number),touch=width<960
    const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,extraHTTPHeaders:{DNT:'1'},
      storageState:{cookies:[],origins:[{origin,localStorage:[{name:'interastra.analytics.off',value:'1'}]}]}})
    const r={size,touch,probes:[],api:[],errors:[],passed:false}
    evidence.results.push(r)
    ctx.setDefaultTimeout(16000)
    ctx.on('page',p=>p.on('pageerror',e=>r.errors.push(e.message)))
    ctx.on('response',res=>{
      const path=new URL(res.url()).pathname
      if(path.startsWith('/_flight/'))r.api.push([path,res.status()])
      if(res.status()>=400)r.errors.push([path,res.status()])
    })
    if(!timed)await ctx.route('**/_flight/**',route=>route.abort('internetdisconnected'))
    const page=await ctx.newPage()
    const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('space-explorer.flight.2')).flight)
    const shot=(name,p=page)=>p.screenshot({path:dir+'/'+size+'-'+name+'.jpg',type:'jpeg',quality:91})
    const tap=(sel,p=page)=>touch?p.tap(sel):p.click(sel)
    const chart=()=>touch?page.touchscreen.tap(width*.5,height*.69):page.keyboard.press('n')
    const changeView=()=>touch?page.touchscreen.tap(width*.5,height*.33):page.click('#switch-view')
    const moon=page.locator('#moonBeacon'),menu=page.locator('#moon-menu')
    const visible=()=>moon.waitFor({state:'visible'})
    const hidden=()=>moon.waitFor({state:'hidden'})
    const clear=async()=>{
      await hidden()
      assert.ok(await page.locator('#runBeacon').isHidden())
      assert.ok(await menu.isHidden())
    }
    async function probe(mode,where){
      const test=await ctx.newPage()
      await test.goto(origin+'/moon-rally/'+mode)
      await test.waitForSelector('body[data-state="locked"]')
      assert.equal(await test.locator('#start').count(),0)
      assert.equal(await test.locator('#go-flight').getAttribute('href'),'/')
      await test.keyboard.press('r')
      await test.keyboard.press('Space')
      assert.ok(await test.locator('#go-flight').isVisible())
      if(!mode)await shot('locked',test)
      r.probes.push([mode||'rally',where])
      await test.close()
      await page.bringToFront()
    }
    async function openMenu(){
      await visible();await tap('#moonBeacon')
      await menu.waitFor({state:'visible'})
      assert.ok(await page.locator('#flight-tools').isHidden())
      assert.equal(await menu.locator('a').count(),2)
      for(const link of await menu.locator('a').all()){
        const box=await link.boundingBox()
        assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1&&box.height>=44)
      }
    }
    async function launch(mode,viaKeyboard=false){
      const selector='#moon-menu a[href="/moon-rally/'+mode+'"]'
      if(viaKeyboard)await page.locator(selector).focus()
      const [game]=await Promise.all([ctx.waitForEvent('page'),viaKeyboard?page.keyboard.press('Enter'):tap(selector)])
      await game.waitForSelector('body[data-state="title"]',{timeout:45000})
      assert.equal(new URL(game.url()).search,mode)
      assert.equal(await game.evaluate(()=>window.opener),null)
      assert.ok(await menu.isHidden())
      await game.waitForTimeout(450)
      await shot(mode?'moonshot':'rally',game)
      await tap('#start',game)
      await game.waitForSelector('body[data-state="driving"]')
      if(!mode){
        if(touch)await tap('#turbo',game)
        else await game.keyboard.press('Space')
        await game.waitForSelector('#turbo[data-state="active"]')
        await game.waitForTimeout(560)
        await shot('turbo',game)
      }else{
        await game.waitForTimeout(430)
        await shot('jump',game)
      }
      return game
    }
    try{
      if(!timed)await probe('','no save')
      await page.goto(origin+(timed?'/play/':'/'))
      await page.waitForSelector('#startup',{state:'hidden',timeout:70000})
      await clear()
      r.gpu=await page.locator('#space').evaluate(c=>{
        const gl=c.getContext('webgl2')
        return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)
      })
      await tap('#orbit-menu-trigger')
      assert.equal(await page.locator('#orbit-menu a[href*="moon-rally"], #orbit-menu a[href*="saturn-run"]').count(),0)
      await tap('#orbit-menu-flight')
      await tap('#enter')
      await page.waitForFunction(()=>performance.getEntriesByName('flight.seated').length>0)
      await clear()
      assert.equal((await save()).anchor.body,bodyIndex('sol.earth'))
      if(!timed)await probe('?moonshot','Earth')
      await chart()
      await page.waitForSelector('#chart.expanded')
      await tap('.destination[data-id="sol.moon"]')
      await page.waitForSelector('#engage:enabled')
      await clear()
      await shot('chart')
      await tap('#engage')
      await page.waitForSelector('#chart',{state:'hidden'})
      const start=performance.now()
      const trip=(await save()).trip
      assert.equal(trip.body,bodyIndex('sol.moon'))
      r.tripSeconds=trip.total
      const at=offset=>page.clock.setFixedTime(new Date((epoch+trip.destination.start+offset)*1000))
      await clear()
      if(!timed){
        await probe('?sprint','transfer')
        await at(-2)
        await page.waitForFunction(t=>JSON.parse(localStorage.getItem('space-explorer.flight.2')).flight.t>t,trip.destination.start-3)
        assert.ok((await save()).trip)
        await clear()
        await at(1)
      }
      await moon.waitFor({state:'visible',timeout:timed?100000:15000})
      r.arrivedSeconds=(performance.now()-start)/1000
      if(timed){
        await page.locator('#notice').filter({hasText:'Travel time verified'}).waitFor({timeout:18000})
        for(const action of ['time','depart','arrive'])assert.ok(r.api.some(([p,status])=>p==='/_flight/'+action&&status===200))
      }else await at(36)
      await page.waitForTimeout(960)
      await visible()
      const before=await save()
      assert.equal(before.anchor.body,bodyIndex('sol.moon'))
      assert.equal(before.trip,null)
      r.orbit=before.bodyIds[before.anchor.body]
      const box=await moon.boundingBox()
      assert.ok(box.width>=44&&box.height>=44&&box.x>=0&&box.y>=0&&box.x+box.width<=width&&box.y+box.height<=height)
      assert.ok(await page.locator('#runBeacon').isHidden())
      await shot('cockpit')
      await page.keyboard.press('h');await hidden()
      await page.keyboard.press('h');await visible()
      await chart();await page.waitForSelector('#chart.expanded');await clear()
      if(touch)await tap('#chart .dismiss')
      else await page.keyboard.press('Escape')
      await page.waitForSelector('#chart',{state:'hidden'})
      await visible()
      await openMenu()
      await shot('menu')
      await page.keyboard.press('n')
      assert.ok(await menu.isVisible()&&await page.locator('#chart.expanded').count()===0)
      await page.keyboard.press('Escape')
      await visible()
      await changeView()
      await page.waitForTimeout(740)
      await visible();await shot('exterior')
      await openMenu();await shot('exterior-menu')
      await tap('#moon-menu button');await visible()
      if(!touch){
        await moon.focus()
        await page.keyboard.press('Space')
        await menu.waitFor({state:'visible'})
      }else await openMenu()
      const game=await launch('',!touch)
      await game.close();await page.bringToFront()
      await visible()
      assert.deepEqual((await save()).anchor,before.anchor)
      await page.reload({waitUntil:'domcontentloaded'})
      await page.waitForSelector('#startup',{state:'hidden',timeout:60000})
      await visible()
      assert.deepEqual((await save()).anchor,before.anchor)
      await openMenu()
      const jump=await launch('?moonshot')
      await page.bringToFront()
      await visible()
      await page.keyboard.press('b')
      await clear()
      assert.equal((await save()).anchor,null)
      await jump.bringToFront()
      await jump.waitForSelector('body[data-state="locked"]')
      r.revoked=true
      await jump.close()
      assert.deepEqual(r.errors,[])
      r.passed=true
      console.log(r)
    }catch(error){
      console.log(r)
      for(const [i,p] of ctx.pages().entries())await shot('failure-'+i,p).catch(()=>{})
      throw error
    }finally{await ctx.close()}
  }
}finally{
  await browser.close()
  await writeFile(dir+'/report.json',JSON.stringify(evidence,null,2)+'\n')
}

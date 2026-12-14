// Run from the game checkout with a local preview URL. Only the test browser's
// Date changes. The server, Playwright timer and the observed flight run in real time.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'

const base=new URL(process.argv[2]??'http://127.0.0.1:4621/')
assert(base.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(base.hostname)&&
  !base.username&&!base.password,'Use a local HTTP preview only.')
const smoke=process.argv.includes('--smoke')
const out=new URL('../../../artifacts/flight-verification/browser/'+(smoke?'smoke/':''),import.meta.url)
await mkdir(out,{recursive:true})
const key='space-explorer.flight.2'
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=metal']})
const report={url:base.origin,browser:'Chromium '+browser.version(),smoke,events:[],errors:[],passed:false}
const event=(name,details={})=>{report.events.push({name,...details});console.log(name,details)}
const error=message=>report.errors.push(message)

async function launch(mode){
  const offline=mode==='unavailable'
  const delayed=mode==='delayed'
  const ctx=await browser.newContext({viewport:{width:1360,height:820},serviceWorkers:'block'})
  const p=await ctx.newPage()
  p.setDefaultTimeout(30000)
  const api=[]
  const shot=name=>p.screenshot({path:fileURLToPath(new URL(name+'.jpg',out)),quality:85})
  const saved=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
  const seated=()=>p.waitForFunction(()=>performance.getEntriesByName('flight.seated').length>0)
  await ctx.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==base.origin){
      error('Unexpected external request to '+url.host)
      return route.abort()
    }
    if(offline&&url.pathname.startsWith('/_flight/')){
      api.push({path:url.pathname,status:'blocked'})
      return route.abort('internetdisconnected')
    }
    return route.continue()
  })
  p.on('pageerror',e=>error(String(e)))
  p.on('console',m=>{
    if(m.type()!=='error'||offline&&m.text().includes('ERR_INTERNET_DISCONNECTED'))return
    error(m.text().slice(0,240))
  })
  p.on('response',r=>{
    const {pathname}=new URL(r.url())
    if(pathname.startsWith('/_flight/'))api.push({path:pathname,status:r.status()})
    if(r.status()>=400)error(pathname+' returned '+r.status())
  })
  await p.goto(new URL('/play/',base).href)
  await p.click('#enter')
  await seated()
  if(mode==='online'){
    report.renderer=await p.locator('#space').evaluate(canvas=>{
      const gl=canvas.getContext('webgl2')
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    })
    await shot('cockpit')
  }
  async function engage(body){
    await p.keyboard.press('n')
    await p.waitForSelector('#chart.expanded')
    await p.waitForSelector('#engage:enabled')
    if(mode==='online'&&body===1)await shot('chart')
    const start=performance.now()
    await p.click('#engage')
    await p.waitForFunction(({key,body})=>JSON.parse(localStorage.getItem(key))?.flight.trip?.body===body,{key,body})
    await p.waitForSelector('#chart',{state:'hidden'})
    if(!offline&&!delayed&&!smoke)await p.waitForFunction(key=>!!JSON.parse(localStorage.getItem(key))?.timing?.ticket,key)
    return {start,...await saved()}
  }
  async function reload(){
    await p.reload()
    // Playwright's emulated clock replaces performance marks on new pages.
    await p.waitForSelector('#startup',{state:'hidden'})
    assert(await p.locator('#enter').isHidden(),'Saved cockpit did not resume')
    return saved()
  }
  async function takeOver(){
    await p.keyboard.press('b')
    await p.waitForFunction(key=>{
      const save=JSON.parse(localStorage.getItem(key))
      return save&&!save.flight.trip&&!save.timing
    },key)
  }
  async function status(text,name){
    await p.keyboard.press('Enter')
    await p.locator('#reading').filter({hasText:text}).waitFor()
    await shot(name)
    event('Flight computer',{text})
    await p.keyboard.press('Escape')
  }
  async function noTiming(){
    await p.keyboard.press('Enter')
    await p.locator('#reading').waitFor()
    assert.doesNotMatch(await p.locator('#reading').textContent(),/travel time|server timing|time unverified/i)
    await p.keyboard.press('Escape')
  }
  return {ctx,p,api,saved,shot,engage,reload,takeOver,status,noTiming}
}

async function online(){
  const {ctx,p,api,shot,saved,engage,reload,takeOver,status,noTiming}=await launch('online')
  report.online=api
  const {start,flight,timing}=await engage(1)
  const elapsed=()=>(performance.now()-start)/1000
  const plan=flight.trip
  event('Earth to Moon',{plannedSeconds:plan.total})
  await shot('departure')
  if(smoke){
    await takeOver()
    event('Manual takeover')
    return ctx.close()
  }
  assert(api.some(r=>r.path==='/_flight/time'&&r.status===200))
  assert(api.some(r=>r.path==='/_flight/depart'&&r.status>=200&&r.status<300))
  assert(Number.isFinite(timing.due)&&!timing.receipt)
  const skewed=Date.now()+6*3600000
  await p.clock.setFixedTime(skewed)
  async function checkTime(name){
    assert.equal(await p.evaluate(()=>Date.now()),skewed)
    const state=await saved()
    assert.equal(state.flight.trip?.body,1)
    assert(state.timing?.ticket===timing.ticket&&!state.timing.receipt,'Original pending ticket must survive')
    const simulationSeconds=state.flight.t-plan.start
    const realSeconds=elapsed()
    assert(simulationSeconds>0&&simulationSeconds<=realSeconds+1,'Flight advanced past real time')
    event(name,{simulationSeconds,realSeconds})
  }
  // Wait through at least one normal save interval.
  await p.waitForFunction(({key,t})=>JSON.parse(localStorage.getItem(key)).flight.t>t+1,{key,t:flight.t})
  await checkTime('Browser wall clock advanced six hours')
  await reload()
  await checkTime('Reload with skewed wall clock')
  await shot('resumed')
  await status('Server timing active','active')
  await p.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.flight.anchor?.body===1,
    key,{timeout:Math.ceil(plan.total*1000)+25000})
  const seconds=elapsed()
  assert(seconds>=plan.total-.1,'Lunar arrival was too early')
  await p.waitForFunction(key=>!!JSON.parse(localStorage.getItem(key))?.timing?.receipt,key)
  assert(api.some(r=>r.path==='/_flight/arrive'&&r.status===200))
  assert.equal(api.filter(r=>r.path==='/_flight/depart').length,1)
  const arrived=await saved()
  event('Verified lunar orbit',{realSeconds:seconds,receiptSeconds:elapsed()})
  await p.waitForTimeout(500)
  await shot('arrival')
  await status('Travel time verified','verified')
  await reload()
  await p.waitForFunction(key=>!!JSON.parse(localStorage.getItem(key))?.timing?.receipt,key)
  const orbit=await saved()
  assert.equal(orbit.flight.anchor?.body,1)
  assert(orbit.timing?.receipt===arrived.timing.receipt,'Receipt changed after reload')
  event('Lunar orbit persisted')
  await engage(0)
  await takeOver()
  await p.waitForTimeout(500)
  await shot('manual')
  await noTiming()
  assert(!(await reload()).timing,'Takeover must stay local on reload')
  event('Manual takeover persisted')
  await ctx.close()
}

async function delayedDeparture(){
  const {ctx,p,api,shot,saved,engage,takeOver,noTiming}=await launch('delayed')
  report.delayed=api
  // Hold the local Worker's real response until the pilot has cancelled the trip.
  const path=base.origin+'/_flight/depart'
  const release=Promise.withResolvers()
  await p.route(path,async route=>{
    const response=await route.fetch({maxRedirects:0})
    await release.promise
    await route.fulfill({response})
  })
  await engage(1)
  await takeOver()
  const reply=p.waitForResponse(path)
  release.resolve()
  assert((await reply).ok())
  await p.waitForTimeout(400)
  await shot('late-reply')
  await noTiming()
  // Exercise another save after the reply has been processed.
  await p.keyboard.press('l')
  const state=await saved()
  assert(!state.timing&&!state.flight.trip,'Late departure overwrote a manual takeover')
  event('Late departure response ignored after manual takeover')
  await ctx.close()
}

async function unavailable(){
  const {ctx,api,shot,engage,reload,status}=await launch('unavailable')
  report.unavailable=api
  const local=await engage(1)
  assert(!local.timing)
  await shot('local')
  await status('Local flight · Time unverified','unverified')
  const resumed=await reload()
  assert(api.length>0&&api.every(r=>r.status==='blocked'))
  assert.equal(resumed.flight.trip?.body,1)
  assert(!resumed.timing)
  event('Local flight and reload with timing service blocked')
  await ctx.close()
}

try{
  await online()
  if(!smoke){
    await delayedDeparture()
    await unavailable()
  }
  assert.deepEqual(report.errors,[])
  report.passed=true
}finally{
  await browser.close()
  await writeFile(new URL('report.json',out),JSON.stringify(report,null,2)+'\n')
}

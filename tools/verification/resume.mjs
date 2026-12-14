// Real-time test with no open game tab across insertion. Use a local preview only.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
import {chromium,webkit} from 'playwright'

const base=new URL(process.argv[2]??'http://127.0.0.1:4621/')
assert(base.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(base.hostname)&&
  !base.username&&!base.password,'Use a local HTTP preview only.')
const useWebKit=process.env.WEBKIT==='1'
const out=new URL('../../../artifacts/flight-verification/'+(useWebKit?'webkit/':'resume/'),import.meta.url)
await mkdir(out,{recursive:true})
const key='space-explorer.flight.2'
const browser=useWebKit?await webkit.launch():await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=metal']})
const report={url:base.origin,browser:(useWebKit?'WebKit ':'Chromium ')+browser.version(),api:[],readings:[],errors:[],passed:false}
try{
  const ctx=await browser.newContext({viewport:{width:1360,height:820},serviceWorkers:'block'})
  let blocked=false
  await ctx.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==base.origin){
      report.errors.push('Unexpected external request to '+url.host)
      return route.abort()
    }
    if(blocked&&url.pathname.startsWith('/_flight/')){
      report.api.push({path:url.pathname,status:'blocked'})
      return route.abort('internetdisconnected')
    }
    return route.continue()
  })
  ctx.on('response',r=>{
    const path=new URL(r.url()).pathname
    if(path.startsWith('/_flight/'))report.api.push({path,status:r.status()})
    if(r.status()>=400)report.errors.push(path+' returned '+r.status())
  })
  ctx.on('weberror',e=>report.errors.push(String(e.error())))
  const page=async()=>{
    const p=await ctx.newPage()
    await p.goto(base.origin+'/play/')
    return p
  }
  const save=p=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
  const shot=(p,name)=>p.screenshot({path:fileURLToPath(new URL(name+'.jpg',out)),quality:85})
  const seated=p=>p.waitForFunction(()=>performance.getEntriesByName('flight.seated').length>0)
  const start=await page()
  await start.click('#enter')
  await seated(start)
  report.renderer=await start.locator('#space').evaluate(canvas=>{
    const gl=canvas.getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  const before=(await save(start)).flight.anchor
  assert.equal(before.body,0)
  assert.equal(before.radius,6371+450)
  await start.keyboard.press('n')
  await start.click('#chart button[data-id="sol.earth"]')
  await start.selectOption('#level','low')
  await start.waitForSelector('#engage:enabled')
  await shot(start,'chart')
  await start.click('#engage')
  await start.waitForFunction(key=>!!JSON.parse(localStorage.getItem(key))?.timing?.ticket,key)
  const {flight,timing}=await save(start)
  assert.equal(flight.trip.body,0)
  assert.equal(flight.trip.destination.radius,6371+250)
  assert(!timing.receipt)
  report.plannedSeconds=flight.trip.total
  await start.close()
  const closed=Date.now()
  assert.equal(ctx.pages().length,0)
  assert(timing.due>closed&&timing.due<closed+60000)
  await wait(timing.due-closed+500)
  report.secondsWithoutTab=(Date.now()-closed)/1000

  const resumed=await page()
  async function reading(expected,name){
    await resumed.locator('#reading').filter({hasText:expected}).waitFor()
    await shot(resumed,name)
    report.readings.push(expected)
    return save(resumed)
  }
  await seated(resumed)
  await resumed.keyboard.press('Enter')
  const arrived=await reading('Travel time verified','verified')
  assert.equal(arrived.flight.anchor?.radius,flight.trip.destination.radius)
  assert.equal(arrived.flight.anchor.body,0)
  assert(arrived.timing.ticket===timing.ticket&&arrived.timing.receipt)
  const receipt=arrived.timing.receipt
  const proof=await ctx.request.post(base.origin+'/_flight/verify',
    {headers:{Origin:base.origin},data:{receipt},maxRedirects:0})
  assert.equal(proof.status(),200)
  assert.equal((await proof.json()).due,timing.due)
  report.receiptVerified=true

  blocked=true
  await resumed.reload()
  await seated(resumed)
  await resumed.keyboard.press('Enter')
  const offline=await reading('Travel time unconfirmed','unconfirmed')
  assert(offline.timing.receipt===receipt)
  assert(report.api.some(r=>r.status==='blocked'&&r.path==='/_flight/arrive'))
  // Trigger a genuine online event in this browser context.
  await ctx.setOffline(true)
  await resumed.waitForFunction(()=>!navigator.onLine)
  blocked=false
  await ctx.setOffline(false)
  const restored=await reading('Travel time verified','reconnected')
  assert(restored.timing.receipt===receipt&&restored.timing.ticket===timing.ticket)
  assert.equal(report.api.filter(r=>r.path==='/_flight/depart').length,1)
  assert.equal(report.api.filter(r=>r.path==='/_flight/arrive'&&r.status===200).length,2)
  assert.deepEqual(report.errors,[])
  report.passed=true
}finally{
  await browser.close()
  await writeFile(new URL('report.json',out),JSON.stringify(report,null,2)+'\n')
  console.log(report)
}

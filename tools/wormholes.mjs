// Real-time manual flights in disposable profiles. No state or clock injections.
import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const [port='4735',folder='first-trip',engine='chromium',width='1440',height='900',...systems]=process.argv.slice(2)
const out='../artifacts/wormholes/'+folder,origin='http://127.0.0.1:'+Number(port)
await mkdir(out,{recursive:true})
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({args:['--use-gl=angle','--use-angle=metal']})
const viewport={width:+width,height:+height}
const touch=viewport.width<960,ctx=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,extraHTTPHeaders:{DNT:'1'}})
const p=await ctx.newPage(),errors=[],events=[]
p.setDefaultTimeout(16000)
const record=(...items)=>{console.log(...items);events.push(items)}
p.on('pageerror',e=>{console.error(e);errors.push(e.message)})
p.on('console',m=>{
  if(['warning','error'].includes(m.type()))record(m.type(),m.text().slice(0,950))
  if(m.type()==='error')errors.push(m.text().slice(0,1600))
})
p.on('response',r=>{if(r.status()>=400)record(r.status(),r.url())})
const shot=file=>p.screenshot({path:out+'/'+file+'.jpg',quality:94,type:'jpeg'})
const tap=selector=>touch?p.tap(selector):p.click(selector)
const saved=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('space-explorer.flight.2')))
const pause=ms=>p.waitForTimeout(ms)
const status=()=>p.evaluate(()=>[document.body.dataset.wormhole, ...['#gate-info','#gate-range','#notice','#status-line'].map(id=>document.querySelector(id)?.textContent)])
const ready=()=>p.waitForSelector('#startup',{state:'hidden',timeout:32000})
const key=code=>p.keyboard.press(code)
async function fly(step,system){
  const [id,body,level,pass]=system.split(':')
  const first=(await saved()).flight
  const select='#systems-list [data-system="'+id+'"]'
  await key('n')
  await p.waitForSelector('#chart.expanded')
  await pause(550)
  await shot(step+'-local')
  await tap('#wormholes')
  await p.waitForSelector(select,{state:'attached'})
  if(await p.isVisible('#system-picker')){
    const index=await p.locator(select).evaluate(b=>Array.from(b.parentElement.children).indexOf(b))
    await p.selectOption('#system-picker',String(index))
  }else await tap(select)
  await p.waitForSelector('#open-gate:enabled')
  if(body)await p.selectOption('#gate-body',id+'.'+body)
  if(level)await p.selectOption('#gate-level',level)
  if(pass)await p.selectOption('#gate-pass',pass)
  const target=await p.inputValue('#gate-body')
  await pause(300)
  await shot(step+'-chart')
  record('from',first.systemId,'to',target,await status())
  await tap('#open-gate')
  await p.waitForSelector('body[data-wormhole=approach]',{state:'attached',timeout:26000})
  await pause(1800)
  await shot(step+'-opening')
  record('gate',await status())
  assert.equal((await saved()).flight.systemId,first.systemId)
  const external=step%2===1
  if(external){
    await key('c')
    await pause(700)
    await shot(step+'-exterior')
  }
  const begin=Date.now()
  if(touch){await p.locator('#gate-thrust').hover();await p.mouse.down()}
  else await p.keyboard.down('w')
  await pause(2100)
  await shot(step+'-closer')
  await pause(1510)
  await shot(step+'-entry')
  await p.waitForSelector('body[data-wormhole=transit]',{state:'attached',timeout:6800})
  if(touch)await p.mouse.up()
  else await p.keyboard.up('w')
  record('crossing',Date.now()-begin,'ms')
  for(const [i,ms] of [230,780,1070,990,1090].entries()){
    await pause(ms)
    await shot(step+'-tunnel-'+i)
  }
  await p.waitForSelector('body:not([data-wormhole])',{state:'attached'})
  await pause(500)
  const data=await saved()
  const f=data.flight
  await shot(step+'-arrival')
  record('arrival',f.systemId,f.anchor?.body,f.t-first.t,'s',Date.now()-begin,'ms',await status())
  assert.equal(f.systemId,id)
  assert.equal(f.bodyIds[f.anchor.body],target)
  if(pass)assert.equal(f.anchor.pass,pass)
  assert.equal(f.trip,null)
  assert.equal(data.view.inside,!external)
  assert.equal(ctx.pages().length,1)
  assert.equal(p.url(),origin+'/play/')
  assert.ok(f.t>first.t)
  await key('c')
  await pause(850)
  await shot(step+'-other')
  await key('Enter')
  await p.waitForSelector('#panel[open]')
  record('computer',await p.textContent('#answer'))
  await key('Escape')
  await p.reload()
  await ready()
  const resumed=await saved()
  assert.equal(resumed.flight.systemId,id)
  assert.equal(resumed.flight.bodyIds[resumed.flight.anchor.body],target)
  assert.equal(await p.locator('#save-problem').evaluate(el=>el.hidden),true)
  await pause(800)
  await shot(step+'-resumed')
}
try{
  await p.goto(origin+'/play/')
  await ready()
  record('GPU',await p.locator('#space').evaluate(c=>{
    const gl=c.getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)
  }))
  await tap('#enter')
  await pause(900)
  for(const [i,system] of (systems.length?systems:['iridal','sol']).entries())await fly(i,system)
  assert.deepEqual(errors,[])
}catch(e){
  record('failure',e.message,await status().catch(()=>null))
  await shot('failure').catch(()=>{})
  throw e
}finally{
  await writeFile(out+'/report.json',JSON.stringify({origin,engine,version:browser.version(),viewport,touch,events,errors},null,2))
  await browser.close()
}

// Hold one direction beyond the former box. Check the actual positions
// saved by the game, including the clock, on each public input path.
import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {daySeed,survivalTime,Run,step} from '../../src/run/course.ts'
import {storageKey,decode} from '../../src/run/recorder.ts'
import {keyboard} from '../../src/run/steering.ts'

const [tag='survival',mode='keys',engine='chromium',port=4632,dir='left']=process.argv.slice(2)
const out='../artifacts/saturn-run/'+tag+'/'+engine+'-'+mode+'-'+dir
await mkdir(out,{recursive:true})
const browser=await (engine==='webkit'?webkit:chromium).launch({args:engine==='webkit'?[]:['--use-gl=angle','--use-angle=metal']})
const touch=mode==='touch'||mode==='landscape'
const viewport=touch?mode==='touch'?{width:390,height:844}:{width:844,height:390}:{width:1280,height:800}
const page=await browser.newPage({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:touch?2:1})
const errors=[],report={engine:browser.version(),mode,viewport,dir}
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
const snap=tag=>page.screenshot({path:out+'/'+tag+'.jpg',type:'jpeg',quality:95,scale:'css'})
const tap=target=>touch?page.tap(target):page.click(target)
const state=s=>page.waitForSelector('body[data-state="'+s+'"]',{timeout:45000})
const [key,dx,dy]={left:['a',-1,0],right:['ArrowRight',1,0],climb:['s',0,-1],dive:['ArrowUp',0,1]}[dir]
const run=new Run(daySeed()),target={x:0,y:0},keys=new Set([key.length===1?'Key'+key.toUpperCase():key])
while(!run.crashed&&run.pose.t<45){
  keyboard(keys,target,step,run.pose.speed)
  run.tick(target)
}
try{
  const cdp=touch&&engine==='chromium'?await page.context().newCDPSession(page):null
  const finger=async(type,x,y)=>{
    if(cdp)return cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]})
    const action={touchStart:'pointerdown',touchMove:'pointermove',touchEnd:'pointerup'}[type]
    return page.dispatchEvent('#flight',action,{pointerType:'touch',pointerId:1,isPrimary:true,clientX:x||0,clientY:y||0,button:0})
  }
  await page.goto('http://127.0.0.1:'+port+'/saturn-run/')
  await state('title')
  report.renderer=await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  const x=viewport.width/2,y=viewport.height*.56
  await tap('#start')
  if(mode==='keys')await page.keyboard.down(key)
  else if(touch){
    await finger('touchStart',x,y);await finger('touchMove',x+dx*103,y+dy*103)
  }else{
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx*142,y+dy*142)
  }
  await page.waitForFunction(()=>parseFloat(document.querySelector('#distance').textContent)>=.17)
  await snap('beyond')
  if(run.pose.t>7){
    await page.waitForTimeout(3900)
    await snap('far')
  }
  await page.waitForFunction(eta=>{
    const [minutes,seconds]=document.getElementById('elapsed').textContent.split(':').map(Number)
    return minutes*60+seconds>=eta
  },run.pose.t-1)
  await snap('approach')
  await state('result')
  if(mode==='keys')await page.keyboard.up(key)
  else if(touch)await finger('touchEnd')
  else await page.mouse.up()
  await snap('score')
  const raw=await page.evaluate(key=>localStorage.getItem(key),storageKey)
  const recording=decode(raw,daySeed())
  assert.ok(recording,'A valid long-range trajectory was saved')
  report.end=recording.points.at(-1)
  report.score=await page.textContent('#heading')
  report.elapsed=recording.seconds
  report.plannedTime=run.pose.t
  report.summary=await page.textContent('#summary')
  report.errors=errors
  console.log(report)
  await writeFile(out+'/report.json',JSON.stringify(report,null,2))
  assert.ok(dx*report.end.x-dy*report.end.y>180)
  assert.equal(report.score,survivalTime(recording.seconds))
  assert.ok(Math.abs(recording.seconds-run.pose.t)<.01)
  assert.deepEqual(errors,[])
  await tap('#back')
  await state('title')
  assert.equal(await page.textContent('#best'),report.score)
  assert.equal(await page.getAttribute('#ghost-toggle','aria-pressed'),'false')
}finally{await browser.close()}

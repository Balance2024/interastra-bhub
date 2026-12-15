// Find two real runs whose ranks by time and by distance disagree. Fly both
// using mouse input in a fresh browser profile. Confirm persistence on reload.
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {daySeed,Run,step,survivalTime} from '../../src/run/course.ts'
import {drag} from '../../src/run/steering.ts'
import {storageKey,decode} from '../../src/run/recorder.ts'

const [tag='survival',port=4631]=process.argv.slice(2)
const folder='../artifacts/saturn-run/'+tag+'/records'
await mkdir(folder,{recursive:true})
const viewport={width:1120,height:700},origin={x:560,y:350},seed=daySeed()
const runs=[]
for(let i=0;i<256;i++){
  const theta=i*Math.PI/128,x=origin.x+Math.round(194*Math.cos(theta)),y=origin.y+Math.round(194*Math.sin(theta))
  const run=new Run(seed),target={x:0,y:0},stick=drag(viewport.width,viewport.height,false,origin,true)
  stick.move(x,y,target)
  while(!run.crashed&&run.pose.t<16){
    stick.tick(target,step,run.pose.speed)
    run.tick(target)
  }
  if(run.crashed)runs.push({x,y,t:run.pose.t,s:run.pose.s,skims:run.skims})
}
let margin=0,chosen=[]
for(const a of runs)for(const b of runs){
  const improvement=Math.min((b.t-a.t)*120,a.s-b.s)
  if(improvement>margin){margin=improvement;chosen=[a,b]}
}
assert.ok(margin>5)
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=metal']})
const report={version:browser.version(),seed,flights:[],errors:[]}
try{
  const page=await browser.newPage({viewport})
  page.on('pageerror',e=>report.errors.push(e.message))
  const state=s=>page.waitForSelector('body[data-state="'+s+'"]',{timeout:30000})
  await page.goto('http://127.0.0.1:'+port+'/saturn-run/')
  await state('title')
  await page.evaluate(()=>localStorage.setItem('interastra.run.best.2','45000'))
  await page.reload()
  await state('title')
  assert.equal(await page.textContent('#best'),'0:00.00')
  for(const [i,run] of chosen.entries()){
    await page.keyboard.press('Space')
    await state('flying')
    await page.mouse.move(origin.x,origin.y)
    await page.mouse.down()
    await page.mouse.move(run.x,run.y)
    await state('result')
    await page.mouse.up()
    const score=await page.textContent('#heading')
    const summary=await page.textContent('#summary')
    const banner=await page.textContent('#eyebrow')
    const ghost=decode(await page.evaluate(key=>localStorage.getItem(key),storageKey),seed)
    const flight={...run,score,summary,banner,ghostTime:ghost?.seconds}
    console.log(flight)
    report.flights.push(flight)
    assert.equal(score,survivalTime(run.t))
    assert.equal(banner,'New personal best')
    assert.equal(ghost.seconds,run.t)
    await page.waitForTimeout(400)
    await page.screenshot({path:folder+'/run-'+i+'.jpg',quality:94})
    await page.reload()
    await state('title')
    assert.equal(await page.textContent('#best'),score)
  }
  const best=chosen[1].t
  assert.ok(chosen[0].s>chosen[1].s&&chosen[0].t<best)
  await page.keyboard.press('Space')
  await state('result')
  assert.equal(await page.textContent('#eyebrow'),'Best  '+survivalTime(best))
  assert.equal(decode(await page.evaluate(key=>localStorage.getItem(key),storageKey),seed).seconds,best)
  assert.equal(await page.evaluate(()=>localStorage.getItem('interastra.run.best.2')),'45000')
  assert.deepEqual(report.errors,[])
  report.retainedAfterShorterFlight=true
  report.previousDistancePreserved=true
  await writeFile(folder+'/report.json',JSON.stringify(report,null,2))
}finally{await browser.close()}

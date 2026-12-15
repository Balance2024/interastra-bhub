// A simulated standard pad in a private browser page. This exercises the
// complete browser input path, not the operating system or physical hardware.
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
const [label='pad',port=4680]=process.argv.slice(2)
const out=fileURLToPath(new URL('../../../artifacts/moon-rally/'+label+'/',import.meta.url))
await mkdir(out,{recursive:true})
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=metal']})
const report={engine:browser.version(),simulated:true,errors:[],turns:[]}
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')report.errors.push(e.text())})
  await page.addInitScript(()=>{
    const device={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({value:0,pressed:false}))}
    Object.defineProperty(navigator,'getGamepads',{value:()=>[device]})
    let t,queue=[]
    window.requestAnimationFrame=fn=>queue.push(fn)
    function paint(ms){
      const active=queue;queue=[]
      t??=performance.now();t+=ms
      for(const fn of active)fn(t)
    }
    window.pad=(index,amount)=>{
      device.buttons[index]={value:amount,pressed:amount>.5}
      paint(16)
    }
    // Read the same diamond as the player, periodically decide on a turn
    // and react with the stick after 200 ms. No access to rover state.
    window.drive=count=>{
      const line=document.querySelector('#line'),samples=[]
      for(let i=0;i<count&&document.body.dataset.state==='driving';i++){
        const cue=line.hidden?'':line.dataset.cue
        paint(100);paint(100)
        if(document.body.dataset.state!=='driving')break
        device.axes[0]=cue==='right'?.92:cue==='left'?-.92:0
        device.buttons[4].pressed=!!cue&&i%17<13
        samples.push(device.axes[0])
        paint(100)
      }
      return samples
    }
  })
  await page.goto('http://127.0.0.1:'+port+'/moon-rally/')
  await page.waitForSelector('body[data-state="title"]')
  const press=async i=>page.evaluate(i=>{window.pad(i,1);window.pad(i,0)},i)
  const state=async result=>assert.equal(await page.locator('body').getAttribute('data-state'),result)
  const snap=tag=>page.screenshot({path:out+tag+'.jpg',quality:92,type:'jpeg'})
  await press(0);await state('driving')
  await press(9);await state('paused')
  await press(0);await state('driving')
  for(const [steps,key] of [[6,'first'],[16,'second'],[41,'air'],[438,'finish']]){
    report.turns.push(...await page.evaluate(n=>window.drive(n),steps))
    await snap(key)
  }
  await state('result')
  report.time=await page.locator('#heading').innerText()
  report.summary=await page.locator('#summary').innerText()
  assert.match(report.time,/^(1st|2nd|3rd|4th) place$/)
  assert.match(report.summary,/^\d+:\d\d\.\d\d/)
  await press(2);await state('driving')
  await press(1);await state('result')
  await press(1);await state('title')
  await press(5)
  assert.equal(await page.locator('#assist').getAttribute('aria-pressed'),'false')
  await press(2);await state('driving')
  const speed=()=>page.locator('#speed').innerText().then(Number)
  const start=await speed()
  await page.evaluate(()=>{window.pad(6,.8);window.drive(3);window.pad(6,0)})
  const slower=await speed()
  await page.evaluate(()=>{window.pad(7,.83);window.drive(4);window.pad(7,0)})
  const faster=await speed()
  assert.ok(slower<start&&faster>slower)
  assert.ok(report.turns.includes(.92)&&report.turns.includes(-.92))
  report.triggerKmh={start,slower,faster}
  await press(3);await state('driving')
  assert.ok(Math.abs(await speed()-130)<=2)
  assert.deepEqual(report.errors,[])
  console.log(report.time,report.summary,report.triggerKmh)
}finally{
  await writeFile(out+'report.json',JSON.stringify(report,null,2))
  await browser.close()
}

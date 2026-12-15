// Development-only lighting and clearance checks. Fly a simulated test path
// offline through the real integrator, then render individual distances.
import {route} from './routes.mjs'
import {chromium} from 'playwright'
import {mkdir} from 'node:fs/promises'
const [name='review',size='1120x700',...distances]=process.argv.slice(2)
const [width,height]=size.split('x').map(Number)
const out='../artifacts/saturn-run/'+name
await mkdir(out,{recursive:true})
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=metal']})
try{
  const p=await browser.newPage({viewport:{width,height},hasTouch:width<820})
  p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,900))})
  p.on('pageerror',e=>console.log(e.message))
  await p.route('**/lab.html',r=>r.fulfill({contentType:'text/html',body:'<style>body{margin:0}canvas{width:100%;height:100%}</style><canvas></canvas>'}))
  await p.goto('http://127.0.0.1:4630/lab.html')
  const samples=distances.length?distances:['-1','317','2310','3190','5490','8510','9680','13512']
  const goal=Math.max(...samples.map(Number))+1
  const plans=[{margin:15,horizon:2},{margin:21,horizon:1.55},{margin:14,side:-1},{margin:19},{margin:16,side:-1}]
  const path=plans.map(settings=>route(20261215,goal,settings)).find(plan=>!plan.run.crashed)
  if(!path)throw Error('No test path reached '+goal+' m')
  const {turns}=path
  await p.evaluate(async turns=>{
    const {stage}=await import('/src/run/scene.ts')
    const {Run}=await import('/src/run/course.ts')
    const {FlightTape}=await import('/src/run/recorder.ts')
    const scene=await stage(document.querySelector('canvas'))
    const run=new Run(20261215),tape=new FlightTape()
    tape.record(run.pose)
    let target={x:0,y:0}
    window.stepTo=(s)=>{
      while(run.pose.s<s){
        while(turns.length&&turns[0].s<=run.pose.s)target=turns.shift()
        run.tick(target);tape.record(run.pose)
        if(run.crashed)throw Error('Test pilot crashed at '+run.pose.s)
      }
      scene.draw(run.pose,run.course,s<0?-s:run.pose.t,s<0?1:0,{tape})
    }
  },turns)
  for(const v of samples){
    await p.evaluate(s=>window.stepTo(s),+v)
    await p.screenshot({path:out+'/'+size+'-'+v+'.jpg',type:'jpeg',quality:93})
  }
}finally{await browser.close()}

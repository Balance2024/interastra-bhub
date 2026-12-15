// Synthetic keyboard trials for the steering display. A delayed reader sees
// only the left, centre and right cues, and applies the same inputs as a key.
import {Attempt,lineCue} from '../../src/rally/session.ts'
import {degrees,tick} from '../../src/rally/physics.ts'
import {center,random} from '../../src/rally/terrain.ts'
import {strict as assert} from 'node:assert'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
const out=fileURLToPath(new URL('../../../artifacts/moon-rally/grid/',import.meta.url))
const rng=random(43864041)
const report={speeds:[],turns:[],stress:{count:0,results:{}}}
function simulate(speed,trial,input){
  const a=new Attempt(speed,trial)
  const r=a.rover
  for(let i=0;i<80/tick&&!a.result;i++){
    a.step(input(r))
    if(i%30===0){
      assert.ok(Number.isFinite(r.speed)&&r.speed<65)
      assert.ok(Number.isFinite(r.s)&&Number.isFinite(r.position.x))
      assert.ok(Math.abs(1-r.orientation.length())<.000001)
    }
  }
  return a
}
const n=x=>Number(x.toFixed(2))
for(let speed=60;speed<=84;speed+=2){
  const run=simulate(speed,false,r=>({steer:0,pedal:!r.launch?1:0}))
  const r=run.rover
  report.speeds.push({speed,result:run.result??run.wreck?.cause??'driving',takeoffKmh:n(r.launch.speed*3.6),rangeM:n(r.range),airtimeS:n(r.flightTime),
    pitchDeg:n(r.landing.pitch*degrees),speedIntoSlope:n(r.landing.normalSpeed),travelCm:n(r.peakCompression*100)})
}
for(const delay of [.16,.24,.32]){
  const tests=[]
  for(let j=0;j<24;j++){
    let poll=0,steer=0
    const actions=[]
    const run=simulate(36,true,r=>{
      if(r.time>=poll){
        const hint=lineCue(r)
        actions.push({time:r.time+delay*(.7+.6*rng()),turn:Math.abs(hint)>.33?Math.sign(hint):0})
        poll+=.28+rng()*.14
      }
      while(actions.length&&actions[0].time<=r.time)steer=actions.shift().turn
      return {steer,pedal:!r.launch||r.landing?1:0}
    })
    const r=run.rover
    assert.ok(run.completed&&run.result==='soft')
    tests.push({completed:run.completed,result:run.result,x:n(r.position.x-center(r.s)),time:n(r.time),range:n(r.range)})
  }
  const finished=tests.filter(t=>t.completed)
  report.turns.push({delay,count:tests.length,finished:finished.length,clean:finished.filter(t=>t.result==='soft').length,
    averageS:n(finished.reduce((s,t)=>s+t.time,0)/Math.max(1,finished.length))})
}
// Mix braking, opposite steering, air trim, direct wheel torque and rollovers.
for(let j=0;j<220;j++){
  let steer=0,pedal=1,next=0
  const a=simulate(60+24*rng(),false,r=>{
    if(r.time>=next){
      steer=rng()<.73?0:rng()<.5?-1:1
      pedal=r.launch?(rng()<.47?0:rng()<.5?-1:1):(rng()<.88?1:rng()<.5?0:-1)
      next=r.time+.09+1.48*rng()
    }
    return {steer,pedal,manual:j%3===0}
  })
  const stats=report.stress
  stats.count++
  const outcome=a.result??a.wreck?.cause??'driving'
  stats.results[outcome]=(stats.results[outcome]??0)+1
}
await mkdir(out,{recursive:true})
await writeFile(out+'handling.json',JSON.stringify(report,null,2))
console.log(report.turns,report.stress)

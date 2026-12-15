// Repeatable race and incident checks, using only the public driver inputs.
import {Race,field} from '../../src/rally/race.ts'
import {lineCue} from '../../src/rally/session.ts'
import {tick} from '../../src/rally/physics.ts'
import {random} from '../../src/rally/terrain.ts'
import {strict as assert} from 'node:assert'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
const output=fileURLToPath(new URL('../../../artifacts/moon-rally/grid/',import.meta.url))
const rng=random(7927335)
const n=v=>Number(v.toFixed(3))
const report={runs:[],summary:{}}
const sample=(style,delay=0)=>{
  const seed=Math.floor(rng()*2**32)
  const race=new Race(seed),r=race.rover
  let steer=0,next=0,peak=0
  const places=new Set(),actions=[]
  for(let i=0;i<150/tick&&!race.result&&!race.quiet;i++){
    if(style==='diamond'){
      if(r.time>=next){
        const cue=lineCue(r)
        actions.push({at:r.time+delay*(.7+.6*rng()),direction:Math.abs(cue)>.33?Math.sign(cue):0})
        next=r.time+.28+.14*rng()
      }
      while(actions.length&&actions[0].at<=r.time)steer=actions.shift().direction
    }else if(style==='keys'||style==='exit'||style==='flip'){
      steer=r.time>2.01&&r.time<4.16?1:r.time>7.55&&r.time<11.56||style!=='exit'&&r.time>35.33&&r.time<43.37?-1:0
    }else if(style==='spin')steer=1
    const air=r.launch&&!r.landing
    const pedal=air?Number(style==='flip'&&r.flightTime>1):1
    race.step({steer,pedal,manual:style==='flip'})
    peak=Math.max(peak,r.shock)
    if(i%24===0){
      places.add(race.place)
      for(const car of race.grid){
        const v=car.rover
        assert.ok(Number.isFinite(v.speed)&&v.speed<64&&Number.isFinite(v.s))
        assert.ok(Math.abs(1-v.orientation.lengthSq())<1e-6)
        assert.ok(v.rotation.length()<42)
      }
    }
  }
  const result=race.place
  for(let i=0;i<32/tick&&race.timing;i++)race.coast()
  if(race.completed)assert.equal(race.place,result)
  if(race.settled){
    const rest=r.position.clone()
    for(let i=0;i<6/tick;i++)race.step({steer:-1,pedal:1})
    assert.deepEqual(rest,r.position)
    assert.equal(race.result,undefined)
  }
  return {style,delay,seed,order:race.order.map(i=>field[i].name),places:[...places],
    times:race.grid.map(a=>a.completed?n(a.finishTime):a.wreck?.cause??'driving'),
    jumps:race.grid.map(a=>n(a.rover.range)),maxDeltaV:n(peak),settled:race.settled}
}
for(const delay of [.16,.24,.32])for(let i=0;i<24;i++)report.runs.push(sample('diamond',delay))
for(let i=0;i<24;i++)report.runs.push(sample('keys'))
for(const incident of ['exit','flip','spin','straight'])for(let i=0;i<6;i++)report.runs.push(sample(incident))
for(const style of ['diamond','keys','exit','flip','spin','straight']){
  const runs=report.runs.filter(r=>r.style===style)
  const wins=field.map(p=>runs.filter(r=>r.order[0]===p.name&&typeof r.times[field.indexOf(p)]==='number').length)
  const finishers=field.map((_,i)=>runs.filter(r=>typeof r.times[i]==='number').length)
  const close=runs.filter(r=>{
    const times=r.times.filter(t=>Number.isFinite(t)).sort((a,b)=>a-b)
    return times.length>1&&times[1]-times[0]<.1
  }).length
  report.summary[style]={count:runs.length,wins,finishers,close,settled:runs.filter(r=>r.settled).length}
}
console.log(report.summary)
await mkdir(output,{recursive:true})
await writeFile(output+'pack.json',JSON.stringify(report,null,2))

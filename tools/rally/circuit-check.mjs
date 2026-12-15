// Numerical playtest. Each driver gets the same delayed, quantized
// steering advice as the on-screen diamond. No direct position changes.
import {strict as assert} from 'node:assert'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {LoopAttempt,steerCue} from '../../src/rally/arcade.ts'
import {CircuitRace} from '../../src/rally/pack.ts'
import {length} from '../../src/rally/circuit.ts'
import {tick} from '../../src/rally/physics.ts'
import {random} from '../../src/rally/terrain.ts'
const out=fileURLToPath(new URL('../../../artifacts/moon-rally/'+(process.argv[2]??'circuit')+'/',import.meta.url))
await mkdir(out,{recursive:true})
const round=n=>Number(n.toFixed(3))
const laps=[],impacts=[]
const gas={pedal:1,steer:0}
for(const [period,delay,drift] of [
  [.16,.13,true],[.20,.2,true],[.31,.25,true],[.4,.28,false],
  [.46,.36,true],[.18,.21,false],[.24,.33,true],[.16,.11,false]
]){
  for(let id=0;id<8;id++){
    const seed=id*421378553+18972081
    const a=new CircuitRace(seed),r=a.rover,rng=random(id+6070)
    let input=gas,at=0,last=4,passes=0,together=0,nearest=Infinity,draft=0,turns=0
    const pending=[]
    for(let i=0;i<160/tick&&!a.result&&!a.wreck;i++){
      if(r.time>=at){
        at+=period*(.64+rng()*.7)
        const cue=steerCue(r)
        const steer=Math.abs(cue)>.22?Math.sign(cue):0
        pending.push({at:r.time+delay*(.76+rng()*.5),input:{pedal:1,steer,drift:drift&&r.time%4<3.3}})
      }
      if(pending[0]?.at<=r.time)input=pending.shift().input
      a.step(input)
      if(i%24===0){
        const d=Math.min(...a.opponents.map(o=>Math.abs(o.s-r.s)))
        if(d<14)together+=.2
        nearest=Math.min(nearest,d)
        if(r.draft>.22)draft+=.2
        if(Math.abs(r.slide)>.3)turns+=.2
        if(a.place<last)passes+=last-a.place
        last=a.place
      }
    }
    const place=a.place,hits=r.rubs,boosts=r.boosts
    while(a.timing)a.coast()
    const times=a.grid.filter(c=>c.completed).map(c=>c.finishTime)
    laps.push({seed,period,delay,drift,place,passes,nearSeconds:round(together),nearest:round(nearest),
      rivals:a.opponents.map(o=>({ignition:o.turboAt&&round(o.turboAt),returns:o.recoveries})),recoveries:r.recoveries,
      draftSeconds:round(draft),deepSlideSeconds:round(turns),time:round(a.finishTime),boosts,hits,
      finishers:times.length,spread:round(Math.max(...times)-Math.min(...times)),walls:r.wallHits,
      cause:a.wreck?.cause??null,jumps:r.flights.map(f=>[f.rise,f.clearance,f.range].map(round))})
    if(!a.wreck){
      assert.ok(a.completed&&r.s>=length)
      assert.ok(r.flights.length===2)
      assert.ok(r.flights[0].rise>63&&r.flights[0].clearance>138)
      assert.ok(a.grid.slice(1).every(c=>c.completed||c.wreck))
      assert.equal(a.place,place)
    }
  }
}
// Attack the receiver at different pitch angles and sideways speeds.
// Let the rigid body finish tumbling, then press the accelerator again.
for(const pitch of [-1,1])for(const steer of [-1,-.4,0,.4,1])for(const hold of [1.32,2.5,6]){
  const a=new LoopAttempt(true),r=a.rover
  while(r.time<85&&!a.quiet&&!a.result){
    const pedal=r.time<5?1:r.time<5.6?0:r.time<5.6+hold?pitch:0
    a.step({pedal,steer:r.time>7&&r.time<9?steer:0})
  }
  const last=r.position.clone()
  for(let i=0;i<300;i++)a.step(gas)
  impacts.push({pitch,steer,hold,cause:a.wreck?.cause??'none',seconds:round(a.sleepTime-(a.wreck?.time??0)),
    damage:r.scars.length,settled:a.settled,held:last.equals(r.position),speed:round(r.speed)})
}
const ok=laps.filter(l=>!l.cause)
const avg=key=>round(ok.reduce((sum,l)=>sum+l[key],0)/ok.length)
const summary={laps:laps.length,completed:ok.length,allFour:ok.filter(l=>l.finishers===4).length,
  rank:[1,2,3,4].map(k=>ok.filter(l=>l.place===k).length),averageTime:avg('time'),averagePasses:avg('passes'),
  averageSecondsNearOpponent:avg('nearSeconds'),averageSpread:avg('spread'),
  incidents:impacts.length,settled:impacts.filter(i=>i.cause!=='none'&&i.settled&&i.held).length}
console.log(summary)
await writeFile(out+'sweep.json',JSON.stringify({summary,laps,impacts},null,2))
assert.ok(ok.length>laps.length*.9)
assert.ok(summary.averagePasses>=3&&summary.averageSecondsNearOpponent>34)
assert.ok(summary.rank[0]>0&&summary.rank[3]>0)
assert.equal(summary.incidents,summary.settled)

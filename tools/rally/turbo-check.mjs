// Vary ignition over full, seeded races. Use the driver's digital inputs
// and steering cue. Keep ticking the other cars after the player finishes.
import {strict as assert} from 'node:assert'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {CircuitRace} from '../../src/rally/pack.ts'
import {steerCue,recoverySeconds} from '../../src/rally/arcade.ts'
import {jumps,width} from '../../src/rally/circuit.ts'
import {tick} from '../../src/rally/physics.ts'
const root=fileURLToPath(new URL('../../../artifacts/moon-rally/turbo/',import.meta.url))
await mkdir(root,{recursive:true})
const first=jumps[0].lip,second=jumps[1].lip
const timing={start:0,climb:first-53,lift:first+36,descent:first+543,straight:1190,relay:second-41,leap:second+11,home:4900}
const runs=[]
let ignitions=0,returns=0
for(const [name,trigger] of Object.entries(timing))for(let i=0;i<12;i++){
  const seed=i*24796353+1735
  const a=new CircuitRace(seed),r=a.rover,when=new Array(4),seen=new Array(4)
  const incidents=[]
  let control={}
  const step=()=>{
    if(a.result)a.coast()
    else a.step(control)
    for(let j=0;j<4;j++){
      const driver=a.grid[j],o=driver.rover
      assert.ok(Number.isFinite(o.speed)&&Number.isFinite(o.s)&&o.speed<110)
      if(o.turboAt!==undefined){
        if(when[j]===undefined){
          when[j]=o.turboAt
          ignitions++
        }
        assert.equal(when[j],o.turboAt)
      }
      if(o.recovery&&!seen[j]){
        seen[j]={start:o.time,station:o.s,reason:o.recovery.reason,turbo:o.turboAt,driver:j}
        incidents.push(seen[j])
      }else if(!o.recovery&&seen[j]){
        const incident=seen[j]
        assert.ok(Math.abs(o.time-incident.start-recoverySeconds)<1e-6)
        assert.equal(o.turboAt,incident.turbo)
        assert.ok(o.s<=incident.station&&Math.abs(o.lane)<width(o.s)-2)
        assert.ok(o.ghosted&&o.upright>.77&&o.contacts===4&&o.speed>12&&!driver.wreck)
        incident.restart=o.s
        seen[j]=undefined
        returns++
      }
    }
  }
  for(let frame=0;frame<180/tick&&!a.wreck&&!a.result;frame++){
    if(frame%(16+4*(i%4))===0){
      const cue=steerCue(r)
      control={steer:!r.sky&&Math.abs(cue)>.22?Math.sign(cue):0,pedal:r.sky?0:1,
        drift:!r.sky&&i%2===1&&r.time%5<3.4,boost:r.s>=trigger}
    }
    step()
  }
  while(a.timing)step()
  runs.push({name,seed,place:a.place,completed:a.grid.filter(c=>c.completed).length,
    finish:a.grid.map(c=>c.finishTime||c.wreck?.cause),ignitions:when,incidents,
    distances:r.flights.map(f=>Math.round(f.range))})
}
const summary={laps:runs.length,allFinished:runs.filter(v=>v.completed===4).length,ignitions,returns,
  byZone:Object.fromEntries(Object.keys(timing).map(name=>{
    const rows=runs.filter(row=>row.name===name)
    const players=rows.flatMap(row=>row.incidents.filter(v=>!v.driver))
    return [name,{overshoots:players.filter(v=>v.reason==='Jump too long').length,
      wide:players.filter(v=>v.reason==='Off course').length,wins:rows.filter(row=>row.place===1).length}]
  }))}
console.log(summary)
await writeFile(root+'turbo-check.json',JSON.stringify({summary,runs},null,2)+'\n')
assert.equal(ignitions,runs.length*4)
assert.equal(summary.allFinished,runs.length)
for(const name of ['climb','lift','relay','leap'])assert.ok(summary.byZone[name].overshoots>0)

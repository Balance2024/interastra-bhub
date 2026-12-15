// All decisions use the same discrete steering and throttle as a player.
// Use closed-loop timing to test the openings, then deliberately delay turns.
import {strict as assert} from 'node:assert'
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {fieldCount,field} from '../../src/rally/basin.ts'
import {Moonshot} from '../../src/rally/moonshot.ts'
import {line} from './line.mjs'

const out=fileURLToPath(new URL('../../../artifacts/moon-rally/moonshot/',import.meta.url))
await mkdir(out,{recursive:true})
const scenarios={
  precise:{period:12},steady:{period:18},measured:{period:24},quarterSecond:{period:30},
  noBoost:{period:12,burn:Infinity},launchBoost:{period:12,burn:0},earlyBoost:{period:12,burn:-1200},
  afterTwoTenths:{period:24,wait:1},late:{period:30,offset:12},veryLate:{period:30,offset:15},
  wideTaps:{period:36},longHolds:{period:48}
}
const report={fields:fieldCount,rocks:field().rocks.length,craters:field().craters.length,attempts:0,stopped:0,scenarios:{},fieldsTested:[]}
for(let layout=0;layout<fieldCount;layout++){
  const results={field:layout+1,runs:{}}
  report.fieldsTested.push(results)
  function evaluate(name,a){
    report.attempts++
    const r=a.rover
    const row=report.scenarios[name]??={completed:0,clean:0,crashes:0,scores:[]}
    results.runs[name]={hits:[...a.course.strikes.keys()].map(h=>[h.kind,h.s]),range:Math.round(r.range),armor:r.armor}
    if(a.wreck){
      assert.ok(a.quiet&&a.settled&&r.disabled,'Moving wreck on field '+(layout+1)+' '+name)
      assert.ok(r.contacts||r.hullContact)
      assert.ok(!r.launch&&!r.landing&&!a.result&&!r.armor)
      const p=r.position.clone()
      for(let i=0;i<360;i++)a.step({pedal:1,steer:-1,boost:true})
      assert.equal(p.distanceTo(r.position),0)
      report.stopped++
      row.crashes++
      return
    }
    assert.ok(a.completed&&a.replayable&&r.landing&&r.launch)
    assert.ok(Number.isFinite(r.range)&&r.range>0)
    row.completed++
    if(!a.course.strikes.size)row.clean++
    row.scores.push(Math.round(r.range))
  }
  for(const [key,params] of Object.entries(scenarios))evaluate(key,line({...params,layout}).a)
  for(const steer of [-1,0,1])for(const boost of [false,true]){
    const a=new Moonshot(layout)
    while(!a.quiet&&!a.result&&a.rover.time<80)a.step({steer,pedal:1,boost})
    evaluate(['hardLeft','straight','hardRight'][steer+1]+(boost?'Boost':''),a)
    assert.ok(a.wreck)
  }
}
for(const [name,row] of Object.entries(report.scenarios)){
  const {scores}=row
  if(scores.length)row.metres=[Math.min(...scores),Math.max(...scores)]
  delete row.scores
  if(['precise','steady','measured','quarterSecond','noBoost','launchBoost'].includes(name))assert.equal(row.clean,fieldCount)
}
console.log(report.attempts+' attempts, '+report.stopped+' supported wrecks')
console.table(report.scenarios)
await writeFile(out+'field-check.json',JSON.stringify(report,null,2)+'\n')

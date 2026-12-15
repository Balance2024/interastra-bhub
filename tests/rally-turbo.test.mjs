import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LoopAttempt,recoverySeconds,steerCue,turboSeconds} from '../src/rally/arcade.ts'
import {chasm,jumps,length,road,spot,width} from '../src/rally/circuit.ts'
import {CircuitRace} from '../src/rally/pack.ts'
import {tick} from '../src/rally/physics.ts'
import {Replay} from '../src/rally/session.ts'

const go={pedal:1,steer:0}
const fire={...go,boost:true}
const close=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,a+' differs from '+b)
const ticks=t=>Math.round(t/tick)

test('Circuit turbo | one tap and a held button both give a single continuous burn, separate from drifting',()=>{
  const test=hold=>{
    const a=new LoopAttempt(false,{station:318,lane:0,speed:36})
    for(let k=0;k<ticks(turboSeconds);k++){
      a.step(hold||!k?fire:go)
      assert.ok(a.rover.burning)
    }
    const r=a.rover,when=r.turboAt
    assert.ok(r.speed>56&&r.thrust>.99&&r.boosts===0)
    a.step(fire)
    assert.equal(r.burning,false)
    close(r.turboLeft,0)
    for(let i=0;i<360;i++)a.step(i%2?fire:go)
    assert.equal(r.turboAt,when)
    assert.equal(r.boosts,0)
    return r
  }
  const a=test(true),b=test(false)
  assert.deepEqual(a.position,b.position)
  assert.deepEqual(a.launch,b.launch)
})

function jump(j,strategy){
  const a=new LoopAttempt(false,{station:j.lip-j.run,lane:0,speed:43.4}),r=a.rover
  while(!r.landing&&!a.wreck&&r.time<55){
    const boost=strategy==='lip'?r.s>j.lip-40:strategy==='air'?r.sky:strategy==='late'&&r.sky&&r.flightTime>j.range/44*.77
    a.step({steer:r.sky&&strategy==='wide'?1:0,pedal:r.sky?0:1,boost})
  }
  assert.ok(r.landing&&!a.wreck)
  return a
}
for(const j of jumps){
  test('Circuit turbo | '+j.name+' carries real speed beyond the landing towers',()=>{
    const regular=jump(j,'normal').rover,late=jump(j,'late').rover
    assert.ok(!regular.recovery&&!late.recovery)
    assert.ok(regular.range<late.range&&late.range<j.span)
    for(const style of ['lip','air']){
      const a=jump(j,style),r=a.rover
      if(style==='lip')assert.ok(r.launch.speed>regular.launch.speed+4)
      else close(r.launch.speed,regular.launch.speed)
      assert.equal(r.recovery?.reason,'Jump too long')
      assert.ok(r.range>j.span+100)
      const p=spot(r.launch.s)
      close(r.range,Math.hypot(r.position.x-r.launch.x,r.north-p.n),.001)
      close(r.s,j.lip+j.span)
      const t=r.time,when=r.turboAt
      for(let i=0;i<ticks(recoverySeconds)-1;i++)a.step(fire)
      assert.ok(r.recovery&&!a.result&&!a.completed)
      a.step(fire)
      close(r.time-t,3)
      assert.ok(!r.recovery&&r.ghosted)
      assert.equal(r.turboAt,when)
      assert.equal(r.turboLeft,0)
      assert.equal(r.recoveries,1)
      assert.ok(r.contacts===4&&r.upright>.8&&r.along>15)
      close(r.s,j.lip+j.range)
      close(r.lane,0)
      assert.equal(chasm(r.s),0)
      for(let i=0;i<ticks(1.6);i++)a.step(fire)
      assert.ok(r.s>j.lip+j.range+25&&!r.ghosted&&!r.burning)
    }
  })

  test('Circuit turbo | '+j.name+' permits a wide landing and preserves an unused charge',()=>{
    const a=jump(j,'wide'),r=a.rover
    assert.equal(r.recovery?.reason,'Off course')
    assert.ok(Math.abs(r.lane)>width(r.s))
    for(let i=0;i<ticks(recoverySeconds);i++)a.step(fire)
    assert.ok(!r.recovery&&r.ghosted)
    assert.equal(r.turboAt,undefined)
    assert.ok(Math.abs(r.lane)<width(r.s)-2)
    a.step(fire)
    assert.ok(r.burning)
  })
}

test('Circuit turbo | a slide out of the first turn costs time while three rivals race on',()=>{
  const a=new CircuitRace(12345),r=a.rover
  while(!r.recovery&&!a.wreck&&r.time<6)a.step({...fire,steer:-1})
  assert.ok(!a.wreck&&r.recovery)
  const s=r.s,t=r.time,others=a.opponents.map(o=>o.s)
  assert.equal(r.recovery.reason,'Off course')
  for(let i=0;i<ticks(recoverySeconds);i++)a.step(fire)
  close(r.time,t+recoverySeconds)
  assert.ok(a.opponents.every((o,i)=>o.s>others[i]+70))
  assert.ok(r.s<s&&!r.recovery&&r.ghosted)
  assert.equal(r.turboLeft,0)
  assert.equal(a.place,4)
})

test('Circuit turbo | simultaneous returns reserve distinct lanes and give new arrivals collision protection',()=>{
  const a=new CircuitRace(19)
  for(const {rover:r} of a.grid){
    const s=1422,point=spot(s,-width(s)-2)
    r.position.set(point.x,point.y+1,-point.n)
    road(s,r.path);r.locate();r.rail()
    assert.ok(r.recovery)
  }
  for(let i=0;i<ticks(recoverySeconds);i++)a.step(go)
  for(const {rover:r} of a.grid){
    assert.ok(!r.recovery&&r.ghosted&&r.rubs===0)
    close(r.s,1410)
    for(const {rover:o} of a.grid)if(r!==o)assert.ok(Math.abs(r.lane-o.lane)>4.8)
  }
})

test('Circuit turbo | all four drivers fire once, finish the lap and replay the same recovery',()=>{
  const a=new CircuitRace(524177),r=a.rover
  const starts=[0,0,0,0],burn=[false,false,false,false]
  let input=go
  for(let frame=0;frame<ticks(175)&&!a.result&&!a.wreck;frame++){
    if(frame%24===0){
      const cue=steerCue(r)
      input={steer:r.sky||Math.abs(cue)<.22?0:Math.sign(cue),pedal:r.sky?0:1,boost:r.time>9.5}
    }
    a.step(input)
    a.grid.forEach(({rover:car},i)=>{
      if(car.burning&&!burn[i])starts[i]++
      burn[i]=car.burning
    })
  }
  assert.deepEqual(starts,[1,1,1,1])
  assert.equal(new Set(a.opponents.map(o=>o.turboAt)).size,3)
  assert.equal(r.recoveries,1)
  assert.equal(r.flights.length,2)
  assert.ok(a.completed&&r.s>=length&&a.replayable)
  const tape=new Replay(a)
  for(let i=0;i<a.inputs.length;i++)tape.step()
  close(tape.attempt.finishTime,a.finishTime)
  assert.equal(tape.attempt.rover.recoveries,1)
  assert.deepEqual(tape.attempt.order,a.order)
  for(const [i,driver] of a.grid.entries()){
    const replay=tape.attempt.grid[i].rover
    assert.equal(replay.turboAt,driver.rover.turboAt)
    assert.deepEqual(replay.flights,driver.rover.flights)
    assert.deepEqual(replay.position,driver.rover.position)
  }
  while(a.timing)a.coast()
  assert.ok(a.grid.every(car=>car.completed))
})

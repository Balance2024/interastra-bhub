import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {Moonshot,shotGravity} from '../src/rally/moonshot.ts'
import {field,fieldCount,gradient,groove,halfWidth,rampStart,rimHeight,runway,startLine,tankSeconds} from '../src/rally/basin.ts'
import {shotCamera} from '../src/rally/shotCamera.ts'
import {Replay} from '../src/rally/session.ts'
import {tick} from '../src/rally/physics.ts'
import {line} from '../tools/rally/line.mjs'

const close=(a,b,error=1e-7)=>assert.ok(Math.abs(a-b)<=error,a+' differs from '+b)
const go={steer:0,pedal:1}
function run(control,seconds=100){
  const a=new Moonshot()
  while(!a.result&&!a.quiet&&a.rover.time<seconds)a.step(control(a.rover))
  return a
}

test('Moonshot | a slalom is required and the full ramp has a continuous grade',()=>{
  assert.ok(startLine<=-1000&&rimHeight>150)
  close(runway(rampStart),0);close(gradient(rampStart),0);close(runway(0),rimHeight)
  for(let s=rampStart;s<0;s+=.5)close((runway(s+.01)-runway(s-.01))/.02,gradient(s),.00001)
  const patterns=new Set()
  for(let layout=0;layout<fieldCount;layout++){
    const {hazards,rocks,craters}=field(layout)
    patterns.add(hazards.map(h=>h.x).join(','))
    assert.equal(rocks.length,34)
    assert.equal(craters.length,14)
    assert.ok(hazards.some(h=>h.s> -60))
    for(let x=-halfWidth+2.17;x<halfWidth-2;x+=.1){
      assert.ok(hazards.filter(h=>Math.abs(x-h.x)<h.r+.8).length>=3,'open lane at '+x)
    }
    for(const h of craters){
      assert.ok(groove(h.x,h.s,craters)<-1.3)
      assert.ok(groove(h.x+h.r,h.s,craters)>0)
    }
  }
  assert.equal(patterns.size,16)
})

test('Moonshot | solo, full power is finite, can be split, and lasts exactly 3.6 seconds',()=>{
  const a=new Moonshot(),r=a.rover
  assert.equal(a.grid,undefined)
  assert.equal(a.trial,false)
  assert.equal(r.fuel,tankSeconds)
  for(let i=0;i<48;i++)a.step({...go,boost:true})
  const unboosted=run(()=>go,.4).rover
  assert.ok(r.speed>unboosted.speed+6)
  close(r.fuel,tankSeconds-.4)
  for(let i=0;i<42;i++)a.step(go)
  close(r.fuel,tankSeconds-.4)
  for(let i=0;i<Math.round((tankSeconds-.4)/tick);i++)r.step({...go,boost:true})
  assert.equal(r.fuel,0)
  r.step({...go,boost:true})
  assert.equal(r.burning,false)
  assert.equal(r.fuel,0)
})

test('Moonshot | rocks break and craters slow both ordinary and boosted attempts',()=>{
  for(const boost of [false,true]){
    const a=run(()=>({...go,boost}))
    assert.ok(a.wreck&&a.quiet)
    assert.equal(a.rover.armor,0)
    assert.equal(a.course.strikes.size,3)
    for(const kind of ['crater','rock']){
      const hit=[...a.course.strikes].find(([h])=>h.kind===kind)
      assert.ok(hit[1].loss>3)
    }
  }
})

test('Moonshot | every field can be cleared cleanly with quarter-second taps, even on boost',()=>{
  for(let layout=0;layout<fieldCount;layout++){
    const {a,r}=line({layout,period:30})
    assert.ok(a.completed&&a.replayable)
    assert.equal(a.course.strikes.size,0)
    assert.equal(r.armor,3)
    assert.ok(r.range>2800)
    for(const steer of [-1,0,1]){
      const idle=new Moonshot(layout)
      while(!idle.wreck&&idle.rover.time<50)idle.step({...go,steer})
      assert.ok(idle.wreck&&!idle.rover.launch)
    }
  }
})

test('Moonshot | a late driver can still land with two hits and one segment',()=>{
  const {a,r}=line({layout:1,period:36})
  assert.ok(a.completed&&r.landing)
  assert.equal(a.course.strikes.size,2)
  assert.equal(r.armor,1)
  assert.ok(r.range>1000&&r.range<line({layout:1}).r.range)
})

test('Moonshot | timing the jets on the ramp matters at all tested steering rates',()=>{
  for(const period of [6,12,18,24]){
    const best=line({period}),coast=line({period,burn:Infinity}),early=line({period,burn:startLine})
    assert.equal(best.a.course.strikes.size,0)
    assert.equal(best.r.fuel,0)
    assert.ok(best.r.launch.speed>113)
    assert.ok(best.r.range>3000&&best.r.peakClearance>695)
    assert.ok(best.r.range>coast.r.range*3)
    assert.ok(best.r.range>early.r.range*2)
    assert.ok(best.a.completed&&best.a.replayable)
  }
})

test('Moonshot | ballistic flight spans the lip to first contact and never scores the rollout',()=>{
  const a=new Moonshot(),r=a.rover
  const tape=line({burn:Infinity}).a.inputs
  while(!r.launch&&r.time<50)a.step(tape[a.inputs.length])
  const vx=-r.velocity.z,mark=r.launch
  close(mark.s,0)
  close(mark.y,rimHeight+.978)
  while(!r.landing&&r.time<75){
    a.step(go)
    if(!r.landing){
      const t=r.time-mark.time
      close(r.position.y,mark.y+mark.vy*t-shotGravity*.5*t*t)
      close(r.range,vx*t)
    }
  }
  const distance=r.range
  close(distance,r.landing.s)
  close(distance,vx*r.flightTime)
  while(!a.result&&r.time<80)a.step({...go,boost:true})
  assert.equal(r.range,distance)
  assert.ok(r.s>distance+12)
  assert.equal(r.fuel,tankSeconds)
  assert.ok(a.completed)
})

test('Moonshot | an unused boost works in flight and cannot fire after landing',()=>{
  const noBoost=line({burn:Infinity}).a
  const late=line({burn:0}).a
  assert.equal(late.rover.launch.speed,noBoost.rover.launch.speed)
  assert.ok(late.rover.range>noBoost.rover.range+900)
  assert.ok(late.rover.fuel===0&&!late.rover.burning)
  assert.ok(late.rover.landing.normalSpeed>0)
})

test('Moonshot | a powered square impact stays disabled after the wreck settles',()=>{
  const {a,r}=line({layout:1,period:24,wait:1})
  assert.equal(a.course.strikes.size,1)
  assert.equal([...a.course.strikes.keys()][0].s,-54)
  assert.ok(a.wreck&&a.quiet&&a.settled)
  assert.ok(r.s<0&&r.s> -85&&r.time-a.wreck.time<15)
  assert.ok(r.disabled&&!a.result&&!a.replayable&&!r.launch)
  const position=r.position.clone()
  for(let i=0;i<300;i++)a.step({...go,boost:true})
  close(position.distanceTo(r.position),0)
  assert.equal(r.speed,0)
  assert.equal(r.thrust,0)
})

test('Moonshot | replay reproduces boost use, impact, landing time and distance',()=>{
  for(const a of [line().a,line({layout:11,period:36}).a]){
    const review=new Replay(a)
    while(!review.attempt.result)review.step()
    const b=review.attempt
    assert.ok(b instanceof Moonshot)
    assert.notEqual(a.course,b.course)
    assert.equal(a.course.field.layout,b.course.field.layout)
    assert.deepEqual(b.rover.launch,a.rover.launch)
    assert.deepEqual(b.rover.landing,a.rover.landing)
    assert.deepEqual(b.course.strikes,a.course.strikes)
    assert.equal(b.rover.range,a.rover.range)
    assert.equal(b.rover.fuel,a.rover.fuel)
  }
})

test('Moonshot | steering turns the wheels under a fixed heading. Only the jump sweeps',()=>{
  const eye=new PerspectiveCamera(60,1.6,.145,12100)
  for(const sign of [-1,1]){
    const r=run(()=>({...go,steer:sign}),.62).rover
    assert.ok(r.position.x*sign>2)
    assert.ok(r.wheels[0].steer*sign<-.24)
    shotCamera(eye,r.position,0,0,false,0,false)
    close(eye.rotation.y,0)
  }
  const p=new Vector3(0,610,-950)
  shotCamera(eye,p,8,0,false,0,false)
  assert.ok(Math.abs(eye.rotation.y)>.3)
  shotCamera(eye,p,8,0,true,0,false)
  close(eye.rotation.y,0)
})

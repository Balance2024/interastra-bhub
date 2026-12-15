import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Rover,tick,degrees,travel,radius,droop} from '../src/rally/physics.ts'
import {Attempt,Replay} from '../src/rally/session.ts'
import {gravity,grade,profile} from '../src/rally/terrain.ts'
import {PerspectiveCamera} from 'three'
import {chase,snapshot} from '../src/rally/scene.ts'
const full={steer:0,pedal:1}
function run(kmh=70,drive=()=>full){
  const a=new Attempt(kmh)
  for(let i=0;!a.result&&i<48/tick;i++)a.step(drive(a.rover))
  assert.ok(a.result)
  return a
}
const near=(v,target,error)=>assert.ok(Math.abs(v-target)<=error,v+' should be within '+error+' of '+target)

test('Rally | 18° takeoff and graded receivers share a continuous profile',()=>{
  near(profile(-5),-5*grade,1e-8)
  for(const s of [-97,-27,0,70,105,210,230,250,330,370]){
    near(profile(s-.001),profile(s+.001),.001)
  }
  near(profile(280)-profile(260),-.23*20,1e-8)
})
test('Rally | wheels hold ride height at rest, and braking beats coasting',()=>{
  const parked=new Rover({station:-110,speed:0})
  for(let i=0;i<3/tick;i++)parked.step()
  near(parked.clearance,0,.02)
  assert.ok(parked.position.y-profile(-110)<radius+droop)
  const coast=new Rover(),brake=new Rover()
  for(let i=0;i<4/tick;i++){coast.step();brake.step({pedal:-1,steer:0})}
  assert.ok(brake.speed<coast.speed-4)
})
test('Rally | first run crosses 300 m and settles on all four wheels',()=>{
  const a=run(),r=a.rover
  assert.equal(a.result,'soft')
  near(r.range,300,4)
  near(r.flightTime,11.7,.2)
  near(r.peak-r.launch.y,21,.6)
  near(r.peakClearance,46,1)
  near(r.landing.pitch*degrees,-14,1)
  assert.ok(r.peakCompression>.31&&r.peakCompression<travel)
  assert.equal(r.contacts,4)
})
test('Rally | faster entries can overshoot with a harder touchdown',()=>{
  const lower=run(66),upper=run(82)
  assert.equal(lower.result,'soft')
  assert.equal(upper.result,'long')
  assert.ok(upper.rover.range>370)
  assert.ok(upper.rover.landing.normalSpeed>lower.rover.landing.normalSpeed*3)
  assert.ok(upper.rover.peakCompression>.57)
})
test('Rally | trim changes pitch, preserving momentum and ballistic path',()=>{
  const a=new Rover(),b=new Rover()
  for(let i=0;i<15/tick&&!a.launch;i++){a.step(full);b.step(full)}
  assert.ok(a.launch)
  const momentum=a.momentum.clone(),pos=a.position.clone(),vel=a.velocity.clone()
  const t=5
  for(let j=0;j<t/tick;j++){
    a.step()
    b.step({steer:1,pedal:j>20&&j<100?1:0})
  }
  pos.addScaledVector(vel,t);pos.y-=gravity*t*t/2
  near(a.position.distanceTo(pos),0,1e-8)
  near(b.position.distanceTo(pos),0,1e-8)
  near(b.momentum.distanceTo(momentum),0,1e-8)
  assert.ok((b.pitch-a.pitch)*degrees>14)
  assert.ok(b.wheels[0].spin!==a.wheels[0].spin)
})
test('Rally | steering is repeatable and braking to a stop allows a restart under power',()=>{
  const steer=r=>({pedal:1,steer:r.time>1&&r.time<1.5?1:0})
  const a=run(70,steer),b=run(70,steer)
  assert.equal(a.result,'soft')
  assert.ok(a.rover.landing.x>5)
  assert.deepEqual(a.rover.landing,b.rover.landing)
  const stopped=new Attempt()
  for(let i=0;i<20/tick;i++)stopped.step({pedal:-1,steer:0})
  assert.ok(stopped.stopped>5)
  assert.equal(stopped.result,undefined)
  assert.equal(stopped.wreck,undefined)
  const old=stopped.rover.s
  for(let i=0;i<5/tick;i++)stopped.step(full)
  assert.ok(stopped.rover.s>old+6)
})
test('Rally | unassisted pitch persists until the driver changes wheel momentum',()=>{
  const free={pedal:0,steer:0,manual:true}
  const a=new Attempt()
  while(!a.rover.launch&&!a.result)a.step({...full,manual:true})
  const r=a.rover,startRate=r.pitchRate,spin=r.wheels[0].spin
  const momentum=r.momentum.clone()
  for(let i=0;i<1/tick;i++)a.step(free)
  near(r.pitchRate,startRate,1e-4)
  near(r.wheels[0].spin,spin,1e-6)
  for(let i=0;i<.15/tick;i++)a.step({...full,manual:true})
  near(r.momentum.distanceTo(momentum),0,1e-8)
  assert.ok(r.pitchRate>startRate&&r.wheels[0].spin>spin)
  while(!a.result)a.step(free)
  assert.equal(a.result,'soft')
  near(r.landing.pitch*degrees,-13,2)
  const uncontrolled=run(70,r=>r.launch?free:{...full,manual:true})
  assert.equal(uncontrolled.result,'heavy')
  assert.ok(uncontrolled.rover.landing.pitch*degrees<-25)
})
test('Rally | holding drive over the lip will not trigger a flip',()=>{
  const a=run(70,()=>({...full,manual:true}))
  const b=run(70,r=>({pedal:r.launch?0:1,steer:0,manual:true}))
  assert.deepEqual(a.rover.landing,b.rover.landing)
  assert.equal(a.rover.rolled,false)
})
test('Rally | replays reproduce controls, suspension and touchdown exactly',()=>{
  for(const kmh of [64,70,82]){
    const a=run(kmh,r=>({steer:r.time>1&&r.time<1.42?-1:0,pedal:!r.launch||r.flightTime>.7&&r.flightTime<.86?1:0,manual:true}))
    const replay=new Replay(a)
    assert.equal(replay.speed,1)
    while(!replay.attempt.result){
      if(Math.abs(replay.untilImpact)<.25)near(replay.speed,.32,1e-6)
      replay.step()
    }
    assert.deepEqual(replay.attempt.rover,a.rover)
    assert.equal(replay.attempt.result,a.result)
  }
})

function timed(drive){
  const a=new Attempt(36,true)
  while(!a.result&&!a.wreck&&a.rover.time<80)a.step(drive(a.rover))
  assert.ok(a.result||a.wreck)
  return a
}
const keys=r=>({
  steer:r.time>2.01&&r.time<4.16?1:r.time>7.55&&r.time<11.56||r.time>35.33&&r.time<43.37?-1:0,
  pedal:!r.launch||r.landing?1:0
})
test('Rally | left and right consume grip and settle after key release',()=>{
  for(const side of [-1,1]){
    const r=new Rover({speed:70/3.6})
    for(let i=0;i<2/tick;i++)r.step({pedal:1,steer:side})
    assert.ok(side*r.velocity.x>1.85)
    assert.ok(side*r.position.x>1.58)
    assert.ok(r.wheels.every(w=>w.steer*side<0))
    for(let i=0;i<2/tick;i++)r.step(full)
    assert.ok(Math.abs(r.rotation.y)<.08)
    assert.ok(Math.abs(r.steering)<.001)
  }
})
test('Rally | both bends, launch, landing, banked exit and finish all matter',()=>{
  const run=timed(keys)
  assert.equal(run.completed,true)
  assert.equal(run.result,'soft')
  near(run.rover.range,305,4)
  near(run.finishTime,44.3,.2)
  assert.ok(run.rover.time-run.finishTime<tick)
  assert.equal(timed(()=>full).completed,false)
  const off=timed(r=>r.landing?full:keys(r))
  assert.equal(off.completed,false)
  assert.equal(off.result,undefined)
  assert.equal(off.wreck.cause,'crash')
  const tape=new Replay(run)
  while(!tape.attempt.result)tape.step()
  assert.equal(tape.attempt.finishTime,run.finishTime)
  assert.deepEqual(tape.attempt.rover,run.rover)
})
test('Rally | only the jump orbits the rover, left and right rotate the wheel hubs',()=>{
  const a=new Attempt(36,true),eye=new PerspectiveCamera()
  let right=false,left=false,arc=false,settled=false
  while(!a.result){
    const r=a.rover
    a.step(keys(r))
    const frame=snapshot(r)
    chase(eye,frame.pos,frame.flight,0,false,1440,900)
    if(!r.launch||r.landing){
      near(eye.rotation.y,0,1e-10)
      near(eye.rotation.z,0,1e-10)
      near(eye.position.x,r.position.x,1e-10)
      assert.ok(!eye.view?.enabled)
      if(r.landing)settled=true
    }
    if(r.time>3&&r.time<4&&frame.wheels[0].s<-.1&&frame.wheels[3].s<-.056)right=true
    if(r.time>8&&r.time<11&&frame.wheels[1].s>.1&&frame.wheels[2].s>.056)left=true
    if(r.flightTime>5&&r.flightTime<5.5){
      near(eye.rotation.y,-.526,1e-8)
      assert.ok(eye.view.enabled)
      arc=true
    }
  }
  assert.ok(right&&left&&arc&&settled)
})

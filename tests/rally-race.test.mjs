import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Rover,tick,mass} from '../src/rally/physics.ts'
import {Attempt,Replay,lineCue} from '../src/rally/session.ts'
import {Race,field} from '../src/rally/race.ts'
import {bump,markers,Course} from '../src/rally/contact.ts'
import {center,shoulder,finishLine} from '../src/rally/terrain.ts'

const gas={steer:0,pedal:1}
function drive(a,duration,controls=()=>gas){
  for(let i=0;i<duration/tick;i++)a.step(controls(a.rover))
}
const hands=r=>({steer:r.time>2.01&&r.time<4.16?1:
  r.time>7.55&&r.time<11.56||r.time>35.33&&r.time<43.37?-1:0,pedal:r.launch&&!r.landing?0:1})

test('Grid | all four race the same physics, cross the jump and receive real finish times',()=>{
  const race=new Race(1246717)
  assert.deepEqual(field.map(p=>p.full),['You','Jim Lovell','Neil Armstrong','Buzz Aldrin'])
  assert.equal(new Set(field.map(p=>p.number)).size,4)
  assert.equal(race.place,4)
  for(const car of race.grid){
    assert.equal(car.rover.speed,10)
    assert.equal(car.course,race.course)
    assert.ok(car.rover instanceof Rover)
  }
  const seen=new Set()
  for(let i=0;i<52/tick&&!race.result;i++){
    race.step(hands(race.rover))
    if(i%24===0)seen.add(race.place)
  }
  assert.ok(race.completed&&seen.size>=3)
  assert.ok(race.rover.s>=finishLine)
  assert.ok(race.rover.time-race.finishTime<tick)
  const place=race.place,finish=race.finishTime,total=race.inputs.length
  for(let i=0;i<4/tick&&race.timing;i++)race.coast()
  assert.equal(race.timing,false)
  assert.equal(race.place,place)
  assert.equal(race.inputs.length,total)
  assert.equal(race.finishTime,finish)
  const times=race.order.map(i=>race.grid[i].finishTime)
  assert.deepEqual(times,[...times].sort((a,b)=>a-b))
  for(const car of race.grid){
    assert.ok(car.completed&&car.finishTime>42&&car.finishTime<47)
    assert.ok(car.rover.range>235&&car.rover.range<335)
  }
  assert.ok(new Set(race.opponents.map(r=>Math.round(r.landing.x))).size===3)
})
test('Grid | a seeded replay reproduces passing, airborne paths and car-to-car contact',()=>{
  const race=new Race(1)
  let hit=false
  for(let i=0;i<48/tick&&!race.result;i++){
    race.step(hands(race.rover))
    if(race.rover.shock>0)hit=true
  }
  assert.ok(hit)
  assert.ok(race.completed)
  const replay=new Replay(race)
  assert.ok(replay.attempt instanceof Race)
  for(let i=0;i<race.inputs.length;i++)replay.step()
  assert.deepEqual(replay.attempt.order,race.order)
  assert.equal(replay.attempt.finishTime,race.finishTime)
  assert.deepEqual(replay.attempt.grid.map(car=>car.rover),race.grid.map(car=>car.rover))
  assert.deepEqual(replay.attempt.course.fallen,race.course.fallen)
})
test('Grid | rivals take different lines on a rematch without moving the unimpeded player',()=>{
  const a=new Race(32),b=new Race(800970)
  for(const race of [a,b]){
    drive(race,13,r=>({pedal:1,steer:lineCue(r)}))
    assert.ok(race.opponents.every(r=>r.s> -235&&Math.abs(r.position.x-center(r.s))<10))
  }
  assert.deepEqual(a.rover,b.rover)
  assert.notDeepEqual(a.opponents[1].position,b.opponents[1].position)
})
test('Grid | a closing impact exchanges momentum, an airborne overtake misses',()=>{
  function pair(){
    return [new Rover({station:-172,speed:23,x:.91}),new Rover({station:-167.52,speed:10})]
  }
  const [a,b]=pair()
  const before=a.velocity.clone().add(b.velocity).multiplyScalar(mass)
  bump(a,b)
  const after=a.velocity.clone().add(b.velocity).multiplyScalar(mass)
  assert.ok(before.distanceTo(after)<1e-8)
  assert.ok(a.speed<23&&b.speed>10&&a.shock>0&&a.rotation.length()>.3)
  const [over,under]=pair()
  over.position.y+=4
  bump(over,under)
  assert.equal(over.speed,23)
  assert.equal(under.speed,10)
  assert.equal(over.strike,0)
})
test('Course | hinged markers stay down only in the current run',()=>{
  const post=markers.find(m=>m.s===-175&&m.side===1)
  const a=new Attempt(70,false,{station:post.s-4,x:post.x})
  drive(a,1)
  assert.ok(a.course.fallen.has(post))
  assert.equal(a.wreck,undefined)
  assert.equal(new Course().fallen.size,0)
})
test('Crash | a long trip onto the shoulder can be driven back without a timeout',()=>{
  const a=new Attempt(36,true,{station:-209,x:19.4})
  let wide=0
  drive(a,7,r=>{
    if(shoulder(r.position.x,r.s)>6)wide+=tick
    return {steer:r.time<4?-1:0,pedal:.8}
  })
  assert.ok(wide>1.45)
  assert.ok(shoulder(a.rover.position.x,a.rover.s)<0)
  assert.ok(a.rover.s> -145)
  assert.ok(!a.result&&!a.wreck)
})
test('Crash | a missed bend carries through impact and rollover to rest until an explicit retry',()=>{
  const a=new Attempt(36,true)
  const r=a.rover
  for(let i=0;i<18/tick&&!a.wreck;i++)a.step(gas)
  assert.ok(a.wreck)
  const impact=r.position.clone()
  assert.ok(r.speed>3)
  drive(a,24)
  assert.equal(a.result,undefined)
  assert.ok(r.rolled&&r.disabled&&a.settled)
  assert.ok(r.scars.length>0&&r.wheels.some(w=>w.toe))
  assert.ok(a.quiet)
  assert.ok(impact.distanceTo(r.position)>14)
  const parked=r.position.clone(),rot=r.orientation.clone(),length=a.inputs.length
  drive(a,60,()=>({steer:-1,pedal:1}))
  assert.deepEqual(r.position,parked)
  assert.deepEqual(r.orientation,rot)
  assert.equal(r.speed,0)
  assert.equal(a.inputs.length,length)
  assert.equal(a.rover,r)
  assert.ok(r.time>90)
})
test('Crash | tumbling in midair keeps the flight alive until physical impact',()=>{
  const a=new Attempt(70),r=a.rover
  const flip=r=>({pedal:!r.launch||r.flightTime>1?1:0,steer:0,manual:true})
  drive(a,18,flip)
  assert.ok(r.rolled&&!r.landing&&!a.wreck)
  drive(a,7,flip)
  assert.ok(r.landing&&a.wreck)
  assert.equal(a.result,undefined)
  assert.ok(r.s>r.landing.s+30)
  assert.ok(r.speed>6||r.rotation.length()>1)
})
test('Crash | opponents finish after the driver wrecks and cannot restart the player',()=>{
  const race=new Race(1)
  drive(race,56)
  assert.ok(race.wreck&&race.settled)
  assert.equal(race.result,undefined)
  assert.equal(race.place,4)
  assert.ok(race.grid.slice(1).every(car=>car.completed&&car.finishTime>race.wreck.time))
  const p=race.rover.position.clone()
  drive(race,10,hands)
  assert.deepEqual(race.rover.position,p)
})
test('Crash | runout beyond the timing gate does not freeze a moving wreck',()=>{
  const race=new Race(323407)
  const straightExit=r=>r.landing?gas:hands(r)
  drive(race,51,straightExit)
  assert.ok(race.wreck&&!race.result)
  const early=race.rover.s
  drive(race,69)
  assert.ok(race.settled&&race.quiet)
  assert.ok(race.rover.s>finishLine+90&&race.rover.s>early+8)
  assert.equal(race.rover.speed,0)
})
test('Grid | no computer driver is tied to the rear starting slot',()=>{
  const positions=[0,128,256].map(seed=>new Race(seed).opponents.map(r=>r.s))
  for(let k=0;k<3;k++)assert.equal(new Set(positions.map(list=>list[k])).size,3)
})
test('Crash | the roof hitting a rock counts before any tyre reaches the ground',()=>{
  const race=new Race(1360910974)
  const r=race.rover
  for(let i=0;i<30/tick&&!race.wreck;i++)race.step(gas)
  assert.equal(race.wreck?.cause,'tumble')
  assert.equal(r.contacts,0)
  assert.ok(!r.hullContact&&r.upright<0&&r.shock>3)
  drive(race,36)
  assert.equal(race.settled,true)
  assert.equal(race.result,undefined)
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {ArcadeRover,LoopAttempt,steerCue} from '../src/rally/arcade.ts'
import {CircuitRace} from '../src/rally/pack.ts'
import {altitude,angle,flightGravity,jumps,length,offset,road,spot,station,surface,width} from '../src/rally/circuit.ts'
import {Attempt,Replay} from '../src/rally/session.ts'
import {tick} from '../src/rally/physics.ts'
import {circuitChase} from '../src/rally/scene.ts'
import {finishLine,remaining,raceStart,takeoffLevel} from '../src/rally/terrain.ts'
const close=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<=eps,a+' differs from '+b)
const power={pedal:1,steer:0}
function until(a,time,input=power){
  while(a.rover.time<time&&!a.result&&!a.quiet)a.step(input)
}
const steer=(r,dead=.22)=>{
  const cue=steerCue(r)
  return Math.abs(cue)>dead?Math.sign(cue):0
}
function lap(a){
  const r=a.rover,places=new Set()
  let input=power,raised=0,passes=0,place=a.place
  for(let i=0;i<160/tick&&!a.result&&!a.wreck;i++){
    if(i%24===0){
      input={steer:steer(r),pedal:r.sky?0:1,drift:!r.sky&&r.time%5<3.8}
      if(a instanceof CircuitRace){
        places.add(a.place)
        if(a.place<place)passes++
        place=a.place
      }
    }
    a.step(input)
    if(r.sky)raised=Math.max(raised,r.clearance)
  }
  return {places,raised,passes}
}

test('Circuit | continuous distance through the line and five times the previous course length',()=>{
  let sum=0,p=road(0)
  for(let i=1;i<=length;i++){
    const q=road(i)
    const d=Math.hypot(p.x-q.x,p.n-q.n)
    close(d,1,.00002)
    sum+=d;p=q
    if(i%7)continue
    for(const lane of [-width(i)+2.4,0,width(i)-2.4]){
      const s=i+.45,w=spot(s,lane),point=station(w.x,w.n,s-.44)
      close(point.s,s,.001)
      close(offset(point,w.x,w.n),lane,.001)
      close(surface(w.x,w.n),w.y,.001)
    }
  }
  close(sum,5*remaining(raceStart,finishLine),1)
  for(const key of ['x','n','theta','k'])close(p[key],road(0)[key])
  const next=spot(.17,3.6)
  close(station(next.x,next.n,length-.1).s,length+.17,.001)
  close(angle(road(-.5).theta-road(.5).theta),0,.01)
})

test('Circuit | the launch ramp, ballistic rise and floor clearance all exceed triple the sprint',()=>{
  const old=new Attempt(70),a=new LoopAttempt(true)
  until(old,30)
  until(a,30)
  const j=jumps[0],r=a.rover,f=r.flights[0]
  assert.ok(old.rover.landing&&a.result==='soft')
  assert.ok(altitude(j.lip)-altitude(j.lip-j.run)>3*Math.abs(takeoffLevel))
  assert.ok(f.rise>3*(old.rover.peak-old.rover.launch.y))
  assert.ok(f.clearance>3*old.rover.peakClearance)
  close(f.rise,f.launch.vy**2/(2*flightGravity),.001)
  assert.ok(f.range>620&&f.range<800&&r.flightTime>15)
  assert.ok(r.peakCompression>.18&&r.contacts===4)
  assert.ok(a.replayable)
})

test('Circuit | both steering directions slide, countersteer, charge on a bend and accelerate on release',()=>{
  for(const [s,sign] of [[1380,1],[1980,-1]]){
    const drive=drift=>{
      const a=new LoopAttempt(false,{station:s,lane:0,speed:42})
      until(a,1.02,{steer:sign,drift,pedal:1})
      return a
    }
    const shallow=drive(false),deep=drive(true),r=deep.rover
    assert.ok(shallow.rover.slide*sign>.17&&r.slide*sign>.45)
    assert.ok(r.lane*sign>3&&r.charge>.45&&r.drifting)
    assert.ok(r.wheels[0].steer*sign>.2&&shallow.rover.wheels[0].steer*sign<-.14)
    assert.ok(r.wheels[3].slip>r.wheels[0].slip)
    until(deep,1.51)
    assert.ok(!r.drifting&&r.boosts===1&&r.speed>47&&r.surge>.8)
    assert.ok(r.bestSlide>24&&!deep.wreck)
  }
})

test('Circuit | an unchanged steering input cannot earn a drift boost on the straight',()=>{
  const a=new LoopAttempt(false,{station:327,lane:-4,speed:39})
  until(a,.83,{...power,steer:1,drift:true})
  until(a,1.23)
  assert.equal(a.rover.boosts,0)
})

test('Circuit | the road fixes ground heading, while the jump keeps its optional camera sweep',()=>{
  const eye=new PerspectiveCamera(50,1.6,.15,15000)
  const yaw=(s,lane,flight=0,reduced=false)=>{
    const p=spot(s,lane)
    circuitChase(eye,new Vector3(p.x,p.y+(flight?180:1),-p.n),s,flight,0,reduced,1440,900)
    return eye.rotation.y
  }
  for(const s of [52,178,389,1620,2320,3701,5082]){
    close(yaw(s,-9),yaw(s,9))
    close(yaw(s,0),-road(s+9).theta)
  }
  const apex=jumps[0].lip+310
  assert.ok(yaw(apex,1,8)<-.5)
  close(yaw(apex,1,8,true),yaw(apex,-1))
})

test('Circuit | air steering picks a new landing lane without changing the ballistic arc',()=>{
  const go=sign=>{
    const a=new LoopAttempt(true)
    until(a,6)
    assert.ok(a.rover.sky)
    until(a,7.4,{pedal:0,steer:sign})
    until(a,12,{pedal:0,steer:0})
    return a.rover
  }
  const l=go(-1),r=go(1)
  assert.ok(r.lane>5&&l.lane< -5)
  close(l.position.y,r.position.y)
  assert.equal(l.contacts,0)
  assert.ok(l.wheels.every(w=>w.normalLoad===0))
})

test('Circuit | the first landing does not finish a lap. Both jumps precede the same timing line',()=>{
  const a=new LoopAttempt(),r=a.rover
  lap(a)
  assert.ok(a.completed&&a.result&&a.replayable)
  assert.equal(r.flights.length,2)
  assert.ok(r.flights[0].landing.s<r.flights[1].launch.s)
  assert.ok(r.flights[1].range>315)
  assert.ok(r.s>=length&&r.s<length+.5)
  assert.ok(a.finishTime>105&&a.finishTime<134)
  assert.ok(r.time-a.finishTime<tick)
  assert.equal(r.wallHits,0)
  assert.equal(a.highlight,r.flights[0])
})
test('Circuit | the pack drafts, trades places and makes real contact under normal controls',()=>{
  const a=new CircuitRace(10825),r=a.rover
  assert.ok(a.grid.every(c=>c.rover instanceof ArcadeRover&&c.course===a.course))
  assert.equal(a.place,4)
  until(a,.6)
  assert.ok(r.draft>.2)
  const {places,passes,raised}=lap(a)
  assert.ok(a.completed&&places.size>=3&&passes>=3&&raised>180)
  assert.ok(r.rubs>0&&r.boosts>0)
  const time=a.finishTime,place=a.place
  while(a.timing)a.coast()
  assert.ok(a.grid.every(c=>c.completed&&c.rover.flights.length===2))
  assert.equal(a.finishTime,time)
  assert.equal(a.place,place)
  const crossing=a.order.map(i=>a.grid[i].finishTime)
  assert.deepEqual(crossing,crossing.slice().sort((a,b)=>a-b))
  assert.ok(crossing[3]-crossing[0]<4)
})

test('Circuit | a seeded replay rebuilds both aerial battles without moving the recorded result',()=>{
  const a=new CircuitRace(524177)
  lap(a)
  const tape=new Replay(a),r=a.rover
  assert.equal(tape.marker,r.flights[0].landing.time)
  assert.equal(tape.start,r.flights[0].launch.time-1.52)
  assert.equal(tape.attempt.seed,a.seed)
  const time=a.finishTime
  for(let i=0;i<a.inputs.length;i++)tape.step()
  assert.equal(tape.attempt.finishTime,time)
  assert.equal(a.finishTime,time)
  assert.deepEqual(tape.attempt.order,a.order)
  for(const [i,c] of a.grid.entries()){
    const actual=tape.attempt.grid[i].rover
    assert.deepEqual(actual.position,c.rover.position)
    assert.deepEqual(actual.flights,c.rover.flights)
    assert.equal(actual.rubs,c.rover.rubs)
  }
})

test('Circuit | light rail contacts cost speed. A heavy side hit leaves a damaged rover at rest',()=>{
  const glance=new LoopAttempt(false,{station:388,lane:width(388)-2.08,speed:30})
  glance.rover.velocity.x=2.5
  until(glance,.075)
  assert.equal(glance.rover.wallHits,1)
  assert.ok(!glance.wreck&&glance.rover.sideways<0)
  const smash=new LoopAttempt(false,{station:388,lane:width(388)-2.08,speed:35})
  smash.rover.velocity.x=18
  until(smash,.075)
  assert.equal(smash.wreck?.cause,'crash')
  assert.ok(smash.rover.disabled&&smash.rover.scars.length>0)
  until(smash,100)
  assert.ok(smash.settled)
  const rest=smash.rover.position.clone()
  for(let i=0;i<360;i++)smash.step(power)
  assert.deepEqual(smash.rover.position,rest)
  assert.ok(smash.rover.disabled&&!smash.result)
})

test('Circuit | a botched landing keeps the wreck and the rivals race to the line',()=>{
  const race=new CircuitRace(71)
  until(race,15)
  assert.ok(race.rover.sky)
  until(race,32,{steer:0,pedal:-1})
  assert.ok(race.wreck&&race.rover.disabled)
  until(race,165)
  assert.ok(race.settled&&race.quiet)
  assert.ok(race.grid.slice(1).every(a=>a.completed))
  assert.equal(race.place,4)
  assert.equal(race.rover.speed,0)
  const held=race.rover.position.clone()
  for(let i=0;i<300;i++)race.step({pedal:1,drift:true,steer:1})
  assert.deepEqual(race.rover.position,held)
})
test('Circuit | rubbing a door cannot erase a disabling rail strike on the same tick',()=>{
  const a=new CircuitRace(1),car=a.rover,inside=a.opponents[1]
  const s=391,edge=width(s)-2.06
  function sideBySide(r,lane){
    const p=spot(s,lane)
    r.position.set(p.x,p.y+1,-p.n)
    road(s,r.path)
    r.locate()
    r.velocity.set(18,14,-37)
  }
  sideBySide(car,edge)
  sideBySide(inside,edge-3.9)
  a.step({pedal:1,steer:1})
  assert.equal(car.wallHits,1)
  assert.equal(car.rubs,1)
  assert.equal(a.wreck?.cause,'crash')
  assert.ok(!inside.disabled&&inside.rubs===1)
})

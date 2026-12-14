import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V} from 'three'
import {Flight,center,bodies,light} from '../src/flight.ts'
import {makeOrbit,stateInOrbit,perpendicular} from '../src/navigation.ts'
import {blockedBy} from '../src/pointing.ts'
import {orientation,initialPose} from '../src/attitude.ts'
import {basis,epoch,velocity} from '../src/system.ts'
import {companion} from '../src/companion.ts'
import {km,arrival,speed,duration} from '../src/format.ts'
import {litDisc,shadowMargin,horizonEvents,ahead} from '../src/observing.ts'
const t=Date.UTC(2026,11,13,4,55)/1000-epoch
test('Limb crossings agree with the optical occlusion test for every orbiting world',()=>{
  for(const [i,b] of bodies.entries()){
    if(i===2)continue
    for(const h of Object.values(b.heights)){
      const ray=center(2,t).sub(center(i,t)).normalize()
      const o=makeOrbit(i,t,ray,perpendicular(ray),b.radius+h)
      const {day,rise,set,cycle}=horizonEvents(o,t)
      assert.ok(day&&t<set&&set<rise&&rise<t+cycle,b.name+' '+h)
      for(const event of [rise,set]){
        const before=event-.2,after=event+.2
        assert.ok(Math.abs(shadowMargin(o,event))<.44)
        assert.equal(blockedBy(stateInOrbit(o,before).position,2,before)===i,event===rise,b.name)
        assert.equal(blockedBy(stateInOrbit(o,after).position,2,after)===i,event===set,b.name)
      }
    }
  }
})
test('Polar plane in perpetual light, dawn and sunset estimates and expiry',()=>{
  const f=new Flight(t),c=companion(f)
  const n=center(2,t).normalize(),d=perpendicular(n)
  const o=makeOrbit(0,t,d,d.clone().cross(n))
  const day=horizonEvents(o,t)
  assert.equal(day.day,true)
  assert.equal(day.rise,undefined)
  assert.equal(day.set,undefined)
  const {set,rise}=horizonEvents(f.anchor,t)
  const reply=c.reply('When is sunset?')
  assert.ok(reply.line.includes('Sunset in '+duration(set-t)))
  assert.ok(c.reply('When will the sun rise?').line.includes('Sunrise in '+duration(rise-t)))
  f.step(set-t+1.2)
  assert.ok(reply.reading().includes(arrival(f.t,rise)))
  assert.ok(!reply.reading().includes(arrival(f.t,set)))
  f.takeOver()
  assert.match(reply.reading(),/orbit changed/)
  assert.match(c.reply('Sunrise?').line,/holding orbit/)
})
test('Near-field phase integrates a visible spherical cap rather than a full hemisphere',()=>{
  const eye=new V(0,0,20)
  for(const [v,phase] of [[new V(0,0,1e6),1],[new V(0,0,-1e6),0],[new V(1e6,0,0),.5]]){
    assert.ok(Math.abs(litDisc(1,eye,v)-phase)<.001)
  }
  const star=new V(1e8,0,1e8)
  assert.equal(litDisc(1,new V(0,0,1.02),star),1)
  assert.equal(litDisc(1,new V(0,0,1.02),star.clone().negate()),0)
  assert.ok(Math.abs(litDisc(1,new V(0,0,1e7),star)-(.5+Math.sqrt(.125)))<.003)
})
test('Sightline uses current optical rotation, occlusion and oblateness',()=>{
  const f=new Flight(t)
  let view=initialPose(t).rotation
  const c=companion(f,()=>view)
  assert.equal(c.reply('What am I looking at?').world,0)
  view=orientation(center(2,t).sub(f.position).normalize())
  assert.match(c.reply('Where is the Sun?').line,/straight ahead/)
  assert.equal(c.reply('What is straight ahead?').world,2)
  const b=bodies[7],target=center(7,t),spin=basis(7,t).quaternion
  const north=new V(0,1,0).applyQuaternion(spin),back=new V(0,0,1).applyQuaternion(spin)
  f.position.copy(target).addScaledVector(back,b.radius*4).addScaledVector(north,(b.radius+b.pole)/2)
  assert.equal(ahead(f,spin).hit,false)
  f.position.addScaledVector(north,-(b.radius-b.pole))
  assert.equal(ahead(f,spin).hit,true)
})
test('The computer distinguishes geometric range, light time, live local coordinates and plotted flights',()=>{
  const f=new Flight(t),c=companion(f)
  const initial=f.save()
  for(const [i,name] of bodies.entries()){
    const b=name.name
    const a=c.reply('How far away is '+b+'?')
    assert.equal(a.world,i)
    assert.ok(a.line.includes(km(f.position.distanceTo(center(i,t)))))
    assert.match(c.reply('What is its radius?').line,/mean radius/)
    if(i!==2){
      const text=c.reply('How far is '+b+' from the Sun?').line
      assert.ok(text.includes(km(center(i,t).distanceTo(center(2,t)))),text)
    }
  }
  const range=f.position.distanceTo(center(1,t))
  const response=c.reply('How long does it take light to reach us from the Moon?')
  assert.equal(response.world,1)
  assert.ok(response.line.includes((range/light).toFixed(2)+' s'))
  assert.ok(c.reply('How fast is Earth moving?').line.includes(speed(velocity(0,t).length())))
  assert.match(c.reply('What is the phase of the Moon?').line,/% of the disc/)
  assert.match(c.reply('What is below us?').line,/17\.02° N, 149\.87° W/)
  assert.deepEqual(c.reply('How long at half light speed to Saturn?').options,[50])
  assert.equal(c.reply('Take us to Jupiter at half light speed').preview,50)
  assert.deepEqual(f.save(),initial)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,PointLight,Quaternion,Scene,Vector3} from 'three'
import {Flight,light} from '../src/flight.ts'
import {epoch} from '../src/system.ts'
import {driftFrame,passage,transitSample} from '../src/passage.ts'

const start=Date.UTC(2026,11,14,5,15)/1000-epoch
function saturn(){
  const f=new Flight(start)
  assert.ok(f.engage(f.plan(7,light)))
  return f
}

test('exterior flow follows the flight clock through cruise, braking and insertion',()=>{
  const f=saturn()
  assert.equal(transitSample(f,1,0),undefined)
  f.step(136)
  const original=f.save()
  const cruise=transitSample(f,1,0)
  assert.equal(cruise.braking,0)
  assert.equal(cruise.flow,1)
  assert.equal(transitSample(f,1,1).flow,0)
  assert.equal(transitSample(f,.5,0).flow,.5)
  assert.equal(transitSample(f,0,0),undefined)
  assert.deepEqual(f.save(),original)
  const resumed=new Flight(start)
  assert.ok(resumed.restore(JSON.parse(JSON.stringify(original)),0))
  assert.deepEqual(transitSample(resumed,1,0),cruise)
  f.step(1)
  const fast=transitSample(f,1,0).sweep-cruise.sweep
  f.step(f.remaining-126)
  const approach=transitSample(f,1,0)
  assert.equal(approach.braking,1)
  assert.ok(approach.pace<cruise.pace)
  f.step(1)
  const slow=transitSample(f,1,0).sweep-approach.sweep
  assert.ok(slow>0&&slow<fast)
  f.step(f.remaining-1)
  assert.equal(transitSample(f,1,0).flow,0)
  f.step(f.remaining)
  assert.equal(transitSample(f,1,0),undefined)
  assert.equal(f.anchor.body,7)
})

test('the automatic camera stays bounded, settles on arrival and respects reduced motion',()=>{
  const trip=saturn().trip
  const pose={az:.314,elevation:.213,bank:.031}
  for(const [t,motion] of [[trip.start,1],[trip.start+137,0],[trip.destination.start-8,1]]){
    const still={...pose}
    driftFrame(still,trip,t,motion)
    assert.deepEqual(still,pose)
  }
  for(let i=0;i<200;i++){
    const guided={...pose}
    driftFrame(guided,trip,trip.start+112+i,1)
    assert.notDeepEqual(guided,pose)
    assert.ok(Math.abs(guided.az-pose.az)<.13)
    assert.ok(Math.abs(guided.elevation-pose.elevation)<.064)
    assert.ok(Math.abs(guided.bank-pose.bank)<.014)
  }
})

test('dust moves against the actual velocity and the original hull alone carries the lights',()=>{
  const scene=new Scene(),hull=new Group(),glow=new PointLight()
  const draw=passage(scene,hull),f=saturn()
  f.step(110)
  const q=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),.94)
  const render=motion=>draw(f,q,900,1,motion,0,glow)
  render(1)
  const field=scene.children[0],lamps=hull.children[0]
  assert.ok(field.visible&&lamps.visible)
  const flow=new Vector3(0,0,1).applyQuaternion(field.quaternion).applyQuaternion(q)
  assert.ok(flow.dot(f.velocity.clone().normalize())<-.999999)
  hull.visible=false
  render(1)
  assert.ok(field.visible&&!lamps.visible)
  hull.visible=true
  render(0)
  assert.ok(!field.visible&&!lamps.visible)
  f.takeOver()
  render(1)
  assert.ok(!field.visible&&!lamps.visible)
})

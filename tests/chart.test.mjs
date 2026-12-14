import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V} from 'three'
import {chartSpace,heliocentricR,pairR,size} from '../src/chartProjection.ts'
import {au,center,helio,ids,bodies} from '../src/system.ts'

test('map body centers track the same ephemeris as the orbital curves',()=>{
  for(let day=0;day<3653;day+=37){
    const t=day*86400
    for(const i of ids){
      const h=helio(i,t)
      const p=chartSpace(center(i,t),t,false)
      if(i!==1)assert.ok(h.setLength(heliocentricR(h.length())).distanceTo(p)<1e-8)
    }
    const m=center(1,t)
    assert.equal(chartSpace(new V(),t,true).length(),0)
    assert.ok(chartSpace(m,t,true).distanceTo(m.clone().setLength(pairR(m.length())))<1e-8)
    assert.ok(chartSpace(m,t,false).distanceTo(chartSpace(new V(),t,false))>size[0]+size[1])
  }
})
test('scale changes are continuous for routes, moons and ship neighborhoods',()=>{
  const t=28645392
  for(const i of ids){
    const c=center(i,t)
    const d=new V(.227,.82,-.672).normalize()
    for(const r of [120000,240000,670000,780000,.198*au,.5*au,au,1.94*au]){
      for(const local of i<2?[true,false]:[false]){
        const nearby=dr=>chartSpace(c.clone().addScaledVector(d,r+dr),t,local)
        assert.ok(nearby(.01).distanceTo(nearby(-.01))<1e-5)
      }
    }
    const orbit=c.clone().addScaledVector(d,bodies[i].radius+bodies[i].altitude)
    assert.ok(chartSpace(orbit,t,false).distanceTo(chartSpace(c,t,false))>size[i])
  }
  assert.ok(chartSpace(new V(1e17,1e17,-3e17),t,false).length()<10)
})


import {makeOrbit,perpendicular,stateInOrbit} from '../src/navigation.ts'
import {dialFrame,angleZero,axisRatio,obliquity} from '../src/orbitDial.ts'
test('the physical display projects real orbital motion onto the indicated ellipse',()=>{
  const t=29842831
  for(const i of ids){
    const n=new V(.31*i,-.13,i%2?-1:2).normalize()
    const o=makeOrbit(i,t,n,perpendicular(n))
    const face=dialFrame(o).invert()
    for(let j=0;j<=32;j++){
      const a=j*Math.PI/16,time=t+a*Math.sqrt(o.radius**3/bodies[i].mu)
      const p=stateInOrbit(o,time).position.sub(center(i,time)).normalize()
        .applyQuaternion(face).applyAxisAngle(new V(0,0,1),-obliquity)
      assert.ok(Math.abs(p.x-Math.cos(a-angleZero))<.000001)
      assert.ok(Math.abs(p.y-Math.sin(a-angleZero)*axisRatio)<.000001)
    }
  }
})

import {chartCourse,fitCourse} from '../src/chartCourse.ts'
import {Flight,light} from '../src/flight.ts'
import {stateOnTrip} from '../src/navigation.ts'
test('long-range map distinguishes the future orbit centre, insertion position and departure epoch',()=>{
  const f=new Flight(29934429)
  f.takeOver()
  f.position.copy(center(2,f.t)).add(new V(105*au,0,0))
  f.velocity.set(light,0,0)
  const p=f.plan(0,.001*light)
  assert.ok(p.valid)
  const t=p.destination.start
  const course=chartCourse(p,false)
  assert.ok(course.track.length>10&&course.path.length>120)
  assert.ok(course.track.at(-1).distanceTo(chartSpace(center(0,t),t,false))<1e-9)
  assert.ok(course.path[0].distanceTo(chartSpace(f.position,f.t,false))<1e-9)
  assert.ok(course.path.at(-1).distanceTo(chartSpace(stateOnTrip(p,t).position,t,false))<1e-8)
  assert.ok(course.arrival.distanceTo(chartSpace(center(0,f.t),f.t,false))>.1)
  assert.ok(course.path.at(-1).distanceTo(course.arrival)>size[0])
  assert.ok(course.path.at(-1).distanceTo(course.arrival)<.18)
})
test('Fit route contains the ship, current world and predicted intercept in every orientation and aspect',()=>{
  const f=new Flight(29934429)
  for(const i of ids)for(const local of i<2?[true,false]:[false]){
    const p=f.plan(i,.001*light,'high')
    assert.ok(p.valid)
    const c=chartCourse(p,local)
    for(const aspect of [.62,1.1,1.42,2.7]){
      const distance=fitCourse(c.radius,aspect)
      const half=Math.atan(Math.tan(Math.PI/10)*Math.min(1,aspect))
      for(const q of [chartSpace(center(i,f.t),f.t,local),c.arrival,...c.path])assert.ok(Math.asin(q.distanceTo(c.origin)/distance)<half)
    }
  }
})

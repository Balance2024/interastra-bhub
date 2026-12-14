import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V,Quaternion} from 'three'
import {dialAttitude,manualReference} from '../src/attitudeDial.ts'
import {Flight,light} from '../src/flight.ts'
import {orientation} from '../src/attitude.ts'
import {au,center,basis,ids,bodies,motion,epoch} from '../src/system.ts'
import {report} from '../src/companion.ts'
const time=Date.UTC(2026,11,13,4,55)/1000-epoch
const near=(a,b)=>assert.ok(a.distanceTo(b)<.000004)
test('The manual attitude ball has a body-local horizon even at either pole',()=>{
  const f=new Flight(time)
  f.takeOver()
  for(const i of ids)for(const lat of [-1,-.97,0,.02,.31,.94,1]){
    const {pole,quaternion}=basis(i,time)
    const up=new V(1,0,0).applyQuaternion(quaternion).multiplyScalar(Math.sqrt(1-lat*lat)).addScaledVector(pole,lat)
    f.position.copy(center(i,time)).addScaledVector(up,bodies[i].radius+bodies[i].altitude)
    const ref=manualReference(f)
    assert.ok(ref.local)
    near(ref.up,up)
    near(ref.east.clone().cross(ref.north),ref.up)
    f.velocity.copy(motion(i,time)).addScaledVector(ref.east,4)
    const q=orientation(ref.east,up)
    const dial=dialAttitude(manualReference(f),q)
    near(dial.travel,new V(0,0,-1))
    near(dial.travel.clone().applyMatrix3(dial.rotation),new V(1,0,0))
    near(new V(0,1,0).applyMatrix3(dial.rotation),new V(0,1,0))
  }
})
test('Deep space reports solar range, motion and attitude consistently without a local orbit',()=>{
  const f=new Flight(time)
  f.takeOver()
  f.position.copy(center(2,time)).add(new V(0,105*au,0))
  f.velocity.set(0,0,light)
  const ref=manualReference(f)
  assert.equal(ref.local,false)
  assert.ok(Math.abs(ref.solarDistance-105)<.00001)
  near(ref.velocity,f.velocity)
  near(dialAttitude(ref,new Quaternion()).travel,new V(0,0,1))
  assert.match(report(f),/105.000 AU/)
  f.velocity.setScalar(0)
  near(dialAttitude(manualReference(f),new Quaternion()).travel,new V())
})
test('Fast manual drift is unbounded past Neptune and allows a validated long return',()=>{
  const f=new Flight(time)
  f.takeOver();f.assist=false
  f.position.copy(center(2,time)).add(new V(0,31*au,0))
  f.velocity.set(0,light,0)
  const start=f.position.clone()
  for(let k=0;k<96;k++)f.step(5)
  assert.ok(f.velocity.length()<=light+.00001)
  assert.ok(f.position.distanceTo(start)>light*479.99)
  assert.equal(f.phase,'Drift')
  const p=f.plan(0,.001*light,'low','dubai')
  assert.ok(f.engage(p)&&p.total>1e7)
  f.step(p.total/3)
  const prior=JSON.parse(JSON.stringify(f.save()))
  assert.ok(f.restore(prior,p.total*2/3+1))
  assert.equal(f.anchor.pass,'dubai')
  assert.ok(Math.abs(f.altitude-250)<.001)
})

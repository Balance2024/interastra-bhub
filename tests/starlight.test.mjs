import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V, PerspectiveCamera as Eye} from 'three'
import {Flight} from '../src/flight.ts'
import {bodies,center,epoch,au} from '../src/system.ts'
import {orientation,initialPose,angles} from '../src/attitude.ts'
import {DarkAdaptation,incidentLight,starExposure,apparentMagnitude} from '../src/starlight.ts'
const t=Date.UTC(2026,11,13,4,55)/1000-epoch
test('Exposure reacts to actual field, eclipse and lamps without mutating a ray',()=>{
  const f=new Flight(t)
  const rays=bodies.map((_,i)=>center(i,t).sub(f.position))
  const snapshot=rays.map(d=>d.toArray())
  const eye=new Eye(59,16/9)
  eye.quaternion.copy(initialPose(t).rotation)
  const sunrise=incidentLight(rays,eye,1)
  eye.quaternion.multiply(angles(0,.855))
  const rim=incidentLight(rays,eye,1)
  eye.quaternion.multiply(angles(0,.175))
  const sky=incidentLight(rays,eye,1)
  assert.ok(rim<sunrise&&rim>sky)
  assert.ok(sunrise>.91)
  assert.ok(sky<.1)
  assert.ok(starExposure(sky,.25,true)>starExposure(sky,1,true))
  assert.equal(starExposure(sky,.25,false),starExposure(sky,1,false))
  assert.ok(starExposure(sky,1,true)>starExposure(sunrise,.25,true))
  assert.deepEqual(rays.map(d=>d.toArray()),snapshot)
  const shadow=bodies.map((_,i)=>new V(0,0,-([6821,4e8,au][i]??2*au)))
  eye.quaternion.identity()
  assert.ok(incidentLight(shadow,eye,0)<.2)
  assert.ok(incidentLight(shadow,eye,1)>.95)
  eye.quaternion.copy(orientation(new V(0,0,1)))
  assert.equal(incidentLight(shadow,eye,1),0)
  shadow[2].negate()
  eye.quaternion.identity()
  assert.ok(incidentLight(shadow,eye,1)>.97)
})
test('Visual exposure closes quickly and opens slowly, independent of frame cadence',()=>{
  const adapt=hz=>{
    const a=new DarkAdaptation()
    a.update(0,.701)
    for(let i=1;i<hz;i++)a.update(i*1000/hz,4.52)
    const open=a.update(1000,4.52)
    const down=a.update(2000,.701)
    return {open,down}
  }
  const normal=adapt(60)
  assert.ok(normal.open>1.7&&normal.open<3)
  assert.ok(normal.down<.8)
  for(const hz of [1,10,30,48,120,240]){
    assert.ok(Math.abs(adapt(hz).open-normal.open)<1e-12)
    assert.ok(Math.abs(adapt(hz).down-normal.down)<1e-12)
  }
})
test('Point photometry preserves phase, relative distance and inverse square',()=>{
  const sun=new V(0,0,au),r=new V(0,0,384400)
  const mag=apparentMagnitude(1,r,sun)
  assert.equal(apparentMagnitude(2,sun,sun),-26.74)
  assert.ok(mag< -12.4&&mag> -13)
  const q=apparentMagnitude(1,new V(384400,0,0),sun)
  assert.ok(Math.abs(q-mag-2.5*Math.log10(Math.PI))<1e-6)
  assert.ok(apparentMagnitude(1,r.clone().negate(),sun)>20)
  for(let i=0;i<10;i++){
    const p=apparentMagnitude(i,r,sun)
    assert.ok(Math.abs(apparentMagnitude(i,r.clone().multiplyScalar(10),sun)-p-5)<1e-8)
  }
})

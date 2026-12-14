import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V} from 'three'
import {blockedBy,sight} from '../src/pointing.ts'
import {Flight,light} from '../src/flight.ts'
import {center,ids,bodies,basis,epoch} from '../src/system.ts'
const t=Date.UTC(2026,11,13,4,54)/1000-epoch
test('Sightlines distinguish lunar near side from occulted far side',()=>{
  const c=center(1,t),eye=c.clone().setLength(c.length()-3000)
  assert.equal(blockedBy(eye,0,t),undefined)
  assert.equal(blockedBy(eye,1,t),undefined)
  assert.equal(blockedBy(c.clone().setLength(c.length()+3000),0,t),1)
  const other=c.clone().setLength(-7300)
  assert.equal(blockedBy(other,1,t),0)
  const f=new Flight(t)
  assert.ok(f.engage(f.plan(1,light)))
  f.step(f.remaining)
  assert.equal(blockedBy(f.position,0,f.t),undefined)
  assert.equal(f.anchor.body,1)
  const prior=JSON.stringify(f.save())
  const bow=new V(0,0,-1).applyQuaternion(sight(f.position,0,f.t))
  assert.ok(Math.abs(bow.angleTo(f.position.clone().negate())-.15)<1e-8)
  assert.equal(JSON.stringify(f.save()),prior)
})
test('Guidance remains defined at both poles with the limb above the sill',()=>{
  for(const i of ids)for(const sign of [-1,1]){
    const b=bodies[i],dir=basis(i,t).pole
    const eye=center(i,t).addScaledVector(dir,(b.radius+b.altitude)*sign)
    const q=sight(eye,i,t)
    assert.ok(Math.abs(q.length()-1)<1e-8)
    const toward=dir.multiplyScalar(-sign).applyQuaternion(q.invert())
    const edge=Math.asin(b.radius/(b.radius+b.altitude))
    assert.ok(Math.atan2(toward.y,-toward.z)+edge>.135)
  }
})

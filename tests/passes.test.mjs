import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V} from 'three'
import {Flight,light} from '../src/flight.ts'
import {passFrame,passes} from '../src/passes.ts'
import {clear,makeOrbit,stateInOrbit} from '../src/navigation.ts'
import {sight,blockedBy} from '../src/pointing.ts'
import {bodies,center,ids,levels,epoch,basis} from '../src/system.ts'
const time=Date.UTC(2026,11,13,4,55)/1000-epoch
const r=(i,level)=>bodies[i].radius+bodies[i].heights[level]

test('All arrival passes use the moving body at insertion and restore as circular orbits',()=>{
  const f=new Flight(time)
  const before=JSON.stringify(f.save())
  for(const i of ids)for(const {id} of passes[i])for(const height of levels)for(const factor of [.001,1]){
    const p=f.plan(i,factor*light,height,id)
    assert.ok(p.valid&&clear(p),id)
    assert.ok(p.peak<=p.limit)
    const target=p.destination
    const aim=passFrame(i,id,target.start,target.radius,f.weatherT)
    assert.ok(aim.radial.distanceTo(new V().fromArray(target.radial))*target.radius<.001)
    assert.equal(target.pass,id)
    const q=new Flight(time)
    assert.ok(q.engage(p),id)
    q.step(p.total*.35)
    assert.ok(q.restore(JSON.parse(JSON.stringify(q.save())),p.total*.65+1))
    assert.equal(q.anchor.pass,id)
    assert.ok(Math.abs(q.altitude-bodies[i].heights[height])<.001)
  }
  assert.equal(JSON.stringify(f.save()),before)
})
test('Earth is fully clear of the lunar limb, framed through the centre pane and rising on insertion',()=>{
  for(let k=0;k<36;k++)for(const h of levels){
    const t=time+k*90121.15,dist=r(1,h)
    const {radial,tangent}=passFrame(1,'earthrise',t,dist)
    const o=makeOrbit(1,t,radial,tangent,dist)
    let previous=0
    for(const now of [t,t+5,t+15]){
      const pos=stateInOrbit(o,now).position
      const earth=pos.clone().negate(),moon=center(1,now).sub(pos)
      const gap=earth.angleTo(moon)-Math.asin(bodies[1].radius/dist)-Math.asin(bodies[0].radius/earth.length())
      assert.ok(gap>previous)
      assert.equal(blockedBy(pos,0,now),undefined)
      previous=gap
      const proj=earth.applyQuaternion(sight(pos,1,now).invert())
      assert.ok(proj.z<0&&Math.abs(proj.x/proj.z)<.42)
      assert.ok(proj.y/-proj.z<.422&&proj.y/-proj.z>.15)
    }
  }
})
test('Fixed places project inside the windscreen and face the eye',()=>{
  for(const i of ids)for(const {id,region} of passes[i])if(region)for(const height of levels){
    const {radial}=passFrame(i,id,time,r(i,height))
    const surface=new V().setFromSphericalCoords(1,(90-region[0])*Math.PI/180,(region[1]+90)*Math.PI/180)
    const site=surface.applyQuaternion(basis(i,time).quaternion)
    const pos=radial.clone().multiplyScalar(r(i,height))
    const from=site.clone().multiplyScalar(bodies[i].radius).sub(pos)
    assert.ok(from.dot(site)<0,id)
    const target=from.applyQuaternion(sight(pos.add(center(i,time)),i,time).invert())
    assert.ok(target.z<0&&Math.abs(target.x/target.z)<.01&&target.y/-target.z>-.04&&target.y/-target.z<.31,id)
  }
})
test('Replanning keeps the pass across a stale preview, simultaneous altitude selection and a rejected save',()=>{
  const f=new Flight(time),p=f.plan(0,light,'standard','dubai')
  assert.ok(p.valid)
  f.step(.32)
  assert.ok(f.engage(p));assert.equal(f.trip.destination.pass,'dubai')
  assert.ok(f.trip.start>p.start)
  const saved=JSON.parse(JSON.stringify(f.save()))
  saved.trip.destination.pass='tycho'
  assert.equal(f.restore(saved,4),false)
  f.step(f.remaining)
  assert.equal(f.anchor.pass,'dubai')
  assert.equal(f.plan(0,light).valid,false)
  assert.ok(f.engage(f.plan(0,light,'low','aurora')))
})
test('Gentle ramps join the speed ceiling continuously on a moving short intercept',()=>{
  const f=new Flight(time)
  assert.ok(f.engage(f.plan(3,light,'low')))
  f.step(f.remaining)
  let prev
  for(let k=0;k<=120;k++){
    const p=f.plan(3,(.001+2e-5*k)*light,'low','scarps')
    assert.ok(p.valid&&clear(p))
    // A newly cleared corridor may remove a whole leg. Compare continuous
    // timing while the same sequence of waypoints remains in use.
    if(prev&&prev.legs.length===p.legs.length)assert.ok(Math.abs(prev.total-p.total)<1.2)
    prev=p
  }
})

import {companion,eta} from '../src/companion.ts'
import {duration} from '../src/format.ts'
test('Spoken and typed requests choose named approaches only through a route preview',()=>{
  const f=new Flight(time),c=companion(f)
  const fields=[
    ['Show me Earthrise',1,'earthrise'],['earth rise',1,'earthrise'],
    ['Fly over the Nile',0,'nile'],['Show me the Great Red Spot',6,'spot'],
    ['Take us to Dubai',0,'dubai'],['Find Olympus Mons',5,'olympus'],
    ['Visit Tycho crater',1,'tycho'],['Plan a pass over the northern lights',0,'aurora']
  ]
  for(const [s,world,id] of fields){
    const a=c.reply(s)
    assert.equal(a.world,world,s)
    assert.equal(a.pass,id,s)
    assert.equal(a.preview,100,s)
  }
  const a=c.reply('How long would a low orbit over Apollo 11 take at half light speed?')
  assert.equal(a.pass,'tranquility')
  assert.deepEqual(a.options,[50])
  assert.equal(eta(f,a.world,50,a.level,a.pass).detail,duration(f.plan(1,light*.5,'low',a.pass).total))
  const b=c.reply('Plot that course')
  assert.equal(b.pass,a.pass)
  assert.equal(b.level,a.level)
  assert.equal(b.preview,50)
  assert.equal(c.reply('Plot the Moon').pass,undefined)
  assert.match(c.reply('What passes are there around Saturn?').line,/Sunlit rings/)
  assert.equal(c.reply('Land at Tycho').preview,undefined)
  assert.equal(f.trip,null)
})

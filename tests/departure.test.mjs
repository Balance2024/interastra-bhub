import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3 as V} from 'three'
import {Flight,light} from '../src/flight.ts'
import {stateInOrbit,stateOnTrip,clearanceTime} from '../src/navigation.ts'
import {initialPose,orientation} from '../src/attitude.ts'
import {chartCourse,splitCourse} from '../src/chartCourse.ts'
import {departureCourse,lastLook} from '../src/departure.ts'
import {approachAttitude} from '../src/orbitalAttitude.ts'
import {bodies,center,epoch,ids} from '../src/system.ts'
const t=Date.UTC(2026,11,13,6)/1000-epoch
const q=initialPose(t).rotation
const copy=o=>JSON.parse(JSON.stringify(o))

test('Launch preserves a real moving orbit, then meets the first powered leg in position and velocity',()=>{
  for(const i of ids){
    const f=new Flight(t)
    if(i){assert.ok(f.engage(f.plan(i,light)));f.step(f.remaining+59)}
    const origin=f.anchor
    const plan=f.plan(i===1?0:1,light)
    const initial=f.t
    const dt=clearanceTime(i)
    assert.equal(plan.departure.body,i)
    assert.equal(plan.legs[0].start,initial+dt)
    const path=chartCourse(plan,false)
    assert.equal(path.times[0],initial)
    assert.ok(f.engage(plan))
    assert.equal(f.phase,'Aligning')
    f.step(dt*.5)
    const sample=stateInOrbit(origin,f.t)
    assert.ok(f.position.distanceTo(sample.position)<.0001)
    assert.ok(f.velocity.distanceTo(sample.velocity)<.00001)
    const pin=path.path[4]
    const split=splitCourse(path,f.t,pin)
    assert.ok(split.past.length>=4&&split.past.at(-1)===split.future[0])
    const stored=copy(f.save()),g=new Flight(t)
    assert.ok(g.restore(stored,plan.legs[0].start-stored.t))
    assert.equal(g.phase,'Accelerating')
    assert.ok(g.position.distanceTo(new V().fromArray(plan.legs[0].from))<.0001)
    assert.ok(g.velocity.distanceTo(new V().fromArray(plan.legs[0].v0))<.00001)
    assert.equal(g.t,g.trip.legs[0].start)
    assert.ok(Math.abs(g.remaining-(plan.total-dt))<.00001)
    g.step(g.remaining+2)
    assert.equal(g.anchor.body,plan.body)
    const moved=copy(stored)
    moved.trip.departure.start-=10
    assert.equal(new Flight(t).restore(moved,0),false)
  }
})

test('Departure has a single crest at full speed and no launch effects left at steady cruise',()=>{
  for(const [id,limit] of [[7,light],[5,light*.5],[1,light],[1,light*.01],[7,light*.001]]){
    const f=new Flight(t),p=f.plan(id,limit,'low')
    const d=departureCourse(p,q)
    const at=x=>d.sample(t+x,stateOnTrip(p,t+x).velocity.length())
    assert.equal(at(.2).checks,0)
    assert.ok(at(1).puff>0&&at(1.74).side===1&&at(3).puff>0)
    assert.equal(at(4.1).checks,1)
    assert.equal(at(4.1).rush,0)
    assert.equal(at(d.hold+.4).checklist,false)
    assert.ok(at(d.peak).rush>0)
    assert.ok(id===7&&limit===light?at(d.peak).crest>.99:at(d.peak).crest===0)
    if(d.cruise)assert.ok(at(d.peak+2).settle>.85)
    assert.equal(at(d.peak+6)?.rush??0,0)
    assert.equal(at(d.peak+12),undefined)
    assert.equal(at(p.total),undefined)
  }
})

test('Orientation and launch envelopes resume at the same instant and hand off smoothly for all transfer directions',()=>{
  for(const i of ids.slice(1)){
    const f=new Flight(t)
    const p=f.plan(i,light,'low')
    const d=departureCourse(p,q),restored=departureCourse(copy(p),q)
    const last=q.clone()
    for(let k=0;k<=Math.ceil(d.finish*60);k++){
      const u=t+k/60
      const {position,velocity}=stateOnTrip(p,u)
      const target=d.rotation(u,1)??approachAttitude(p,position,u,'Horizon',1)
      assert.ok(last.angleTo(target)<.04,'Heading jump at '+bodies[i].name+' frame '+k)
      if(k%90===0){
        assert.deepEqual(d.sample(u,velocity.length()),restored.sample(u,velocity.length()))
        assert.ok(restored.rotation(u,1).angleTo(target)<1e-6)
      }
      last.copy(target)
    }
  }
})

test('Manual takeover, high-speed replots and local altitude changes do not insert another orbital hold',()=>{
  const f=new Flight(t)
  assert.equal(f.plan(0,light,'low').departure,undefined)
  assert.ok(f.engage(f.plan(7,light)))
  f.step(2)
  const saved=f.position.clone(),momentum=f.velocity.clone()
  f.takeOver()
  assert.ok(f.position.equals(saved)&&f.velocity.equals(momentum))
  assert.equal(f.trip,null)
  assert.ok(f.engage(f.plan(7,light)))
  assert.equal(f.trip.departure,undefined)
  f.step(80)
  const next=f.plan(8,light*.1)
  assert.equal(next.departure,undefined)
  assert.ok(f.engage(next))
  assert.equal(f.phase,'Redirecting')
  const d=departureCourse(next,q)
  assert.equal(d.sample(f.t+1,f.velocity.length()).rush,0)
})

test('Window calls use the departing body in the ship frame and exclude distant and aft views',()=>{
  const p=new Flight(t).plan(7,light)
  const spot=center(0,t).add(new V(0,0,-24000))
  const look=a=>orientation(new V(Math.sin(a),0,Math.cos(a)))
  assert.equal(lastLook(p,spot,t,new Quaternion()),undefined)
  assert.ok(lastLook(p,spot,t,look(1)).text.includes('starboard'))
  assert.ok(lastLook(p,spot,t,look(-1)).text.includes('port'))
  assert.equal(lastLook(p,spot.clone().multiplyScalar(1000),t,look(1)),undefined)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3 as V} from 'three'
import {Flight,light} from '../src/flight.ts'
import {seatResponse} from '../src/seat.ts'
import {angles,orientation} from '../src/attitude.ts'

const origin=29988191
function track(rate){
  const f=new Flight(origin),response=seatResponse(),q=new Quaternion()
  response.sample(f,q,1)
  const trip=f.plan(7,light)
  assert.ok(f.engage(trip))
  const aligned=orientation(new V().fromArray(trip.legs.at(-1).cruise))
  const leg=trip.legs.at(-1)
  f.step(leg.start-f.t)
  response.sample(f,aligned,1)
  const readings=[]
  for(let n=0;n<rate*34;n++){
    f.step(1/rate)
    response.sample(f,aligned,1)
    assert.ok(response.offset.length()<.015)
    assert.ok(q.angleTo(response.rotation)<.014)
    if(n===rate*15-1||n===rate*34-1)readings.push([response.load,response.offset.z])
  }
  f.step(f.remaining-151)
  response.sample(f,aligned,1)
  assert.equal(response.load,0)
  for(let n=0;n<rate;n++){f.step(1/rate);response.sample(f,aligned,1)}
  readings.push([response.load,response.offset.z])
  return readings
}
test('Seat follows thrust, goes quiet at cruise and presses forward while braking',()=>{
  const a=track(30),b=track(120)
  assert.ok(a[0][0]>.9&&a[0][1]>.01)
  assert.ok(a[1][0]<.001&&Math.abs(a[1][1])<.00005)
  assert.ok(a[2][0]>.7&&a[2][1]<-.009)
  a.flat().forEach((x,i)=>assert.ok(Math.abs(x-b.flat()[i])<.0002))
})
test('Free fall is quiet and turning produces bounded counter motion with no drift',()=>{
  const f=new Flight(origin),r=seatResponse(),q=new Quaternion()
  for(let n=0;n<240;n++){
    f.step(1/60);r.sample(f,q,1)
    if(n===120){f.takeOver();f.assist=false}
  }
  assert.ok(r.load<1e-6&&r.offset.length()<.0001)
  f.step(1/60);r.sample(f,angles(1,.5),1)
  assert.ok(q.angleTo(r.rotation)>.0001)
  f.step(1/60);r.sample(f,angles(1,.5),0)
  assert.equal(r.offset.length(),0)
  assert.equal(q.angleTo(r.rotation),0)
  f.step(2);r.sample(f,q,1)
  assert.equal(q.angleTo(r.rotation),0)
})
test('Changing quaternion sign cannot introduce a turn',()=>{
  const f=new Flight(origin),r=seatResponse(),q=angles(1,.5)
  r.sample(f,q,1)
  f.step(1/60);r.sample(f,new Quaternion(...q.toArray().map(n=>-n)),1)
  assert.ok(r.rotation.angleTo(new Quaternion())<1e-6)
})

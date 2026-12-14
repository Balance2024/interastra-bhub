import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Flight,light,bodies,center} from '../src/flight.ts'
import {Vector3} from 'three'
for(const limit of [light,10000,1300]){
 test('round trip & reload at limit '+limit,()=>{
 const f=new Flight()
 for(const i of [1,0]){
 const route=f.plan(i,limit)
 assert.ok(route.peak<=limit)
 f.engage(route)
 f.step(route.total*.4)
 const save=JSON.parse(JSON.stringify(f.save()))
 const restored=new Flight()
 restored.restore(save,route.total*.6+99)
 for(let j=0;j<1000;j++){
   f.step(route.start + route.total*(.4+.6*(j+1)/1000)-f.t)
   for(const b of [0,1]) assert.ok(f.position.distanceTo(center(b,f.t))>=bodies[b].radius+99)
 }
 f.step(99)
 assert.equal(f.anchor.body,i)
 assert.ok(f.position.distanceTo(restored.position)<.00001)
 }
 })
}
test('manual takeover preserves position and replan works',()=>{
 const f=new Flight()
 f.engage(f.plan(1,light)); f.step(8)
 const p=f.position.clone(); f.takeOver()
 assert.equal(p.distanceTo(f.position),0)
 f.step(1,new Vector3(4,0,0))
 f.engage(f.plan(1,light)); f.step(f.remaining+.1)
 assert.equal(f.anchor.body,1)
})
test('emergency brakes before impact on either body',()=>{
 const f=new Flight()
 for(const i of [0,1]){
 if(i){f.engage(f.plan(1,light));f.step(f.remaining+.1)}
 f.takeOver();f.assist=false
 f.velocity.copy(center(i,f.t)).sub(f.position).setLength(light)
 f.step(.1)
 assert.equal(f.phase,'Safety brake')
 assert.ok(f.altitude>=99)
 }
})

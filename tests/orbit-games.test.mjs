import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Flight,light} from '../src/flight.ts'
import {bodyIndex} from '../src/system.ts'
import {gameOrbit,inOrbit} from '../src/orbitAccess.ts'
import {canEnterRun} from '../src/run/access.ts'

const moon='sol.moon',saturn='sol.saturn'
const record=flight=>JSON.stringify({flight})
const check=(flight,place)=>{
  assert.equal(gameOrbit(flight.anchor?flight.bodyIds[flight.anchor.body]:undefined),place)
  assert.equal(inOrbit(record(flight),moon),place===moon)
  assert.equal(canEnterRun('interastra.online',record(flight)),place===saturn)
}

test('Moon and Saturn experiences follow the actual orbit, including a transfer between them',()=>{
  const flight=new Flight()
  check(flight.save(),undefined)
  for(const id of [moon,saturn,moon]){
    const route=flight.plan(bodyIndex(id),light)
    assert.ok(flight.engage(route))
    check(flight.save(),undefined)
    flight.step(route.total-.1)
    check(flight.save(),undefined)
    flight.step(.2)
    check(flight.save(),id)
    const restored=new Flight()
    assert.ok(restored.restore(flight.save(),48))
    check(restored.save(),id)
  }
  flight.takeOver()
  check(flight.save(),undefined)
})

test('No game for a missing record, invalid index, custom system, preview or active transfer',()=>{
  for(const id of [moon,saturn]){
    const valid={version:2,systemId:'sol',bodyIds:['sol.earth',id],anchor:{body:1},trip:null}
    for(const raw of [null,'','{','{}','null',JSON.stringify(valid)])assert.equal(inOrbit(raw,id),false)
    for(const patch of [{version:3},{systemId:'lunar'},{anchor:null},{anchor:{body:-1}},
      {anchor:{body:0}},{anchor:{body:1.2}},{anchor:{body:'1'}},{anchor:{body:2}},
      {bodyIds:{1:id}},{trip:{}},{trip:undefined},{packageDigest:'preview'}]){
      assert.equal(inOrbit(record({...valid,...patch}),id),false)
    }
  }
})

test('Public alternate hostnames follow the same Saturn rule as the custom domain',()=>{
  for(const host of ['www.interastra.online','interastra.example.workers.dev','localhost.example','127.0.0.1.example']){
    assert.equal(canEnterRun(host,null),false)
  }
})

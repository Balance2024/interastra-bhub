import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Flight,light} from '../src/flight.ts'
import {epoch,ids,levels} from '../src/system.ts'
import {passes} from '../src/passes.ts'
import {stateOnTrip} from '../src/navigation.ts'

const utc=Date.UTC(2026,11,13,5)/1000-epoch
const copy=x=>JSON.parse(JSON.stringify(x))
test('an arrival-side bend at Venus does not delay the five-minute cue until the tiny last leg',()=>{
  const f=new Flight(utc)
  const p=f.plan(4,light,'standard','veils')
  assert.ok(p.legs.length>=2&&p.down<4&&p.peak===light)
  assert.ok(f.engage(p))
  f.step(p.total-300.02)
  assert.equal(f.approaching,false)
  f.step(.04)
  assert.equal(f.approaching,true)
  assert.equal(f.phase,'Braking')
  const resumed=new Flight(utc)
  assert.ok(resumed.restore(copy(f.save()),240))
  assert.equal(resumed.approaching,true)
  assert.equal(resumed.phase,'Braking')
  for(const seconds of [12,3.4,3,1,.01]){
    resumed.step(resumed.remaining-seconds)
    assert.equal(resumed.approaching,true)
    assert.ok(resumed.position.distanceTo(stateOnTrip(p,resumed.t).position)<.0001)
  }
  resumed.step(resumed.remaining)
  assert.equal(resumed.anchor.body,4)
  assert.equal(resumed.approaching,false)
})
test('every named and automatic full-speed route that reaches c gives five minutes of warning',()=>{
  let direct=0,detour=0
  for(const i of ids)for(const level of levels)for(const pass of [undefined,...passes[i]]){
    const f=new Flight(utc),p=f.plan(i,light,level,pass?.id)
    if(p.peak<light-.00001)continue
    if(p.legs.length>1)detour++
    else direct++
    assert.ok(f.engage(p))
    f.step(p.total-300.01)
    assert.equal(f.approaching,false)
    f.step(.02)
    assert.equal(f.approaching,true)
    f.takeOver()
    assert.equal(f.approaching,false)
  }
  assert.ok(direct>0&&detour>0)
})
test('direct short and reduced-speed flights use the actual shorter ramp',()=>{
  for(const [body,limit] of [[1,light],[1,light*.01],[7,light*.5],[7,light*.001]]){
    const f=new Flight(utc),p=f.plan(body,limit)
    assert.ok(f.engage(p))
    assert.ok(p.down<300)
    const ramp=Math.max(...p.legs.map(l=>l.down))
    f.step(p.total-ramp-.01)
    assert.equal(f.approaching,false)
    f.step(.02)
    assert.equal(f.approaching,true)
    f.step(f.remaining+1)
    assert.equal(f.approaching,false)
  }
})

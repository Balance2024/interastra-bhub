import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3 as V} from 'three'
import {flightControls} from '../src/piloting.ts'
import {angles} from '../src/attitude.ts'
import {Flight} from '../src/flight.ts'
import {placeGate} from '../src/wormholes/course.ts'
import {companion} from '../src/companion.ts'

const neutral={yaw:0,pitch:0,roll:0}
const input=(...codes)=>{
  const keys=flightControls()
  codes.forEach(key=>keys.press(key))
  return keys
}

test('The flight computer follows the current pitch preference',()=>{
  let inverted=false
  const computer=companion(new Flight(349*86400),undefined,undefined,()=>inverted)
  assert.match(computer.reply('How do I pitch up?').line,/Up arrow raises the nose/)
  inverted=true
  assert.match(computer.reply('How do I steer?').line,/Down arrow raises the nose/)
})

test('Space follows the nose. W and touch share its throttle and never double the speed',()=>{
  const keys=input('Space')
  assert.deepEqual(keys.translation().toArray(),[0,0,-1])
  keys.press('KeyW')
  assert.deepEqual(keys.translation(true).toArray(),[0,0,-1])
  keys.release('Space')
  assert.equal(keys.translation().z,-1)
  keys.press('KeyS')
  assert.equal(keys.translation().length(),0)
  keys.release('KeyW')
  assert.equal(keys.translation().z,1)
  keys.press('ShiftLeft')
  keys.press('ShiftRight')
  keys.release('ShiftRight')
  assert.equal(keys.boost,true)
  keys.clear()
  assert.equal(keys.boost,false)
  assert.equal(keys.translation().length(),0)
  assert.deepEqual(keys.translation(true).toArray(),[0,0,-1])
  assert.deepEqual(input('KeyI','KeyA').translation().toArray(),[-1,1,0])
  assert.deepEqual(input('KeyK','KeyD').translation().toArray(),[1,-1,0])
  assert.deepEqual(input('KeyK','ControlRight','KeyI').translation().toArray(),[0,0,0])
})

test('Pitch is ship-relative, optionally inverted, and stops immediately on release',()=>{
  for(const flip of [false,true])for(const [name,sign] of [['ArrowUp',1],['ArrowDown',-1]]){
    const keys=input(name)
    const {yaw,pitch,roll}=keys.steer(.19,flip)
    assert.equal(Math.sign(pitch),flip?-sign:sign)
    const ship=angles(-.84,.7,1.1)
    const vertical=new V(0,1,0).applyQuaternion(ship)
    const nose=keys.translation(true).applyQuaternion(ship.multiply(angles(yaw,pitch,roll)))
    assert.ok(Math.abs(nose.dot(vertical)-Math.sin(pitch))<1e-9)
    assert.equal(keys.tap(name,flip),undefined)
    assert.equal(keys.release(name),true)
    assert.deepEqual(keys.steer(.02,flip),neutral)
  }
})

test('Short turns are precise, long turns are smooth and independent of refresh rate',()=>{
  const run=(hz,...codes)=>{
    const keys=input(...codes)
    const v=new V()
    for(let i=0;i<hz;i++){
      const {pitch,yaw,roll}=keys.steer(1/hz)
      v.add(new V(pitch,yaw,roll))
    }
    return v
  }
  const turn=run(60,'ArrowRight')
  assert.ok(turn.y<-.65&&turn.y>-.72)
  for(const hz of [15,24,30,60,90,120,144,240]){
    assert.ok(run(hz,'ArrowRight').distanceTo(turn)<1e-10)
    assert.ok(Math.abs(run(hz,'ArrowDown','ArrowRight').length()-turn.length())<1e-10)
    assert.equal(run(hz,'ArrowLeft','ArrowRight','ArrowUp','ArrowDown').length(),0)
  }
  const keys=input('ArrowUp')
  const tiny=keys.tap('ArrowUp')
  assert.ok(tiny.pitch>.006&&tiny.pitch<.01)
  assert.equal(tiny.pitch,keys.steer(1/30).pitch)
  assert.equal(keys.tap('ArrowUp'),undefined)
  assert.ok(keys.steer(1/30).pitch>tiny.pitch)
  keys.release('ArrowUp')
  keys.press('ArrowUp')
  assert.equal(keys.steer(1/30).pitch,tiny.pitch)
})

test('Camera or focus changes can end steering without leaving stale pitch or thrust',()=>{
  const keys=input('Space','ArrowDown','ArrowRight','ShiftLeft')
  keys.releaseArrows()
  assert.equal(keys.tap('ArrowRight'),undefined)
  assert.deepEqual(keys.steer(.1),neutral)
  assert.ok(keys.boost&&keys.translation().z===-1)
  keys.press('KeyQ')
  assert.ok(keys.steer(.1).roll>0)
  keys.clear()
  assert.deepEqual(keys.steer(.1),neutral)
  assert.equal(keys.boost,false)
  assert.equal(keys.translation().length(),0)
})

test('Letting go on approach slows smoothly to the gate frame and leaves orbital speed intact',()=>{
  const f=new Flight(349*86400),q=new Quaternion()
  const mouth=placeGate(f,q)
  f.matchFrame(mouth.velocity)
  const keys=input('Space')
  f.step(1.25,keys.translation())
  const excess=()=>f.velocity.distanceTo(mouth.velocity(f.t))
  const before=excess()
  assert.ok(before>.85&&before<1.01)
  keys.release('Space')
  f.brake()
  f.step(.1,keys.translation())
  assert.ok(excess()>.4&&excess()<before)
  f.step(.6,keys.translation())
  assert.ok(excess()<.05)
  f.step(2)
  assert.equal(f.stopping,false)
  assert.ok(excess()<.0001)
  assert.ok(f.velocity.length()>7)
  const distance=()=>f.position.distanceTo(mouth.position(f.t))
  const start=distance()
  f.step(2)
  assert.ok(Math.abs(distance()-start)<.0001)
  keys.press('Space')
  f.step(.5,keys.translation())
  assert.ok(distance()<start)
})

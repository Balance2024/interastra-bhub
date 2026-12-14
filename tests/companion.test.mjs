import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Flight,light,bodies} from '../src/flight.ts'
import {companion,eta,report} from '../src/companion.ts'
import {secondsSpoken} from '../src/sound.ts'
import {clock,duration} from '../src/format.ts'
const t=Date.UTC(2026,11,13,4,15)/1000-Date.UTC(2026,0,1)/1000

test('two-turn comparison uses live trajectory, preparing a route has no side effects',()=>{
  const f=new Flight(t),computer=companion(f)
  const before=JSON.stringify(f.save())
  const a=computer.reply('If we left for Saturn now, when would we arrive?')
  assert.equal(a.world,7)
  assert.deepEqual(a.options,[50,100])
  for(const pct of a.options){
    const p=f.plan(a.world,light*pct/100),result=eta(f,a.world,pct)
    assert.equal(result.detail,duration(p.total))
    assert.equal(result.when,clock(p.destination.start)+' UTC')
  }
  const b=computer.reply('Take us there at half light speed and enter orbit')
  assert.equal(b.preview,50)
  assert.equal(b.world,7)
  assert.equal(JSON.stringify(f.save()),before)
  f.engage(f.plan(1,light))
  f.step(3)
  const active=f.trip
  assert.ok(report(f).includes(duration(f.remaining)))
  assert.equal(computer.reply('Plot a course to Mars at 0.1c').world,5)
  assert.equal(f.trip,active)
})

test('spoken numbers, decimal fractions, aliases and invalid ceilings',()=>{
  const c=companion(new Flight(t))
  for(const [text,expected] of [['ten percent',10],['point five c',50],['a quarter',25],['three-quarters',75],['twenty-five percent',25],['0.5c',50],['0.1%',.1],['ninety nine per cent',99],['100%',100],['-4%',undefined],['300%',undefined],['a billion percent',undefined],['0%',undefined]]){
    const a=c.reply('Plot Neptune at '+text)
    assert.equal(a.preview,expected,text)
  }
  for(const [i,b] of bodies.entries()){
    const fact=c.reply('Tell me about '+b.name)
    assert.equal(fact.world,i)
    assert.ok(fact.line.length>55)
    assert.equal(fact.preview,undefined)
    assert.equal(c.reply('How far is '+b.name+'?').world,i)
  }
  assert.equal(c.reply('Plot Luna').world,1)
  assert.equal(c.reply('Dim the cabin lights').action,'dim')
  assert.ok(!c.reply('Land on Jupiter').preview)
  assert.equal(secondsSpoken(299.99),'5 minutes')
  assert.equal(secondsSpoken(27.1),'28 seconds')
  assert.equal(secondsSpoken(60.99),'1 minute and 1 second')
})

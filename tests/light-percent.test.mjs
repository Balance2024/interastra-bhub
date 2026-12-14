import assert from 'node:assert/strict'
import {test} from 'node:test'
import {lightPercent} from '../src/format.ts'
import {light} from '../src/navigation.ts'

test('the mobile speed scale resolves orbital motion and the light-speed limit',()=>{
  assert.equal(lightPercent(0),'0% c')
  assert.equal(lightPercent(.001),'<0.00001% c')
  assert.equal(lightPercent(7.64),'0.0025% c')
  assert.equal(lightPercent(light*.001),'0.10% c')
  assert.equal(lightPercent(light*.4321),'43.21% c')
  assert.equal(lightPercent(light*.99999),'>99.99% c')
  assert.equal(lightPercent(light),'100% c')
})

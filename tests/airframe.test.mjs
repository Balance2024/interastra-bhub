import test from 'node:test'
import assert from 'node:assert/strict'
import {meridian} from '../src/airframe.ts'

test('factory mount uses two distinct engine ports and a sealed forward opening',()=>{
  const {eye,surround,ports,sill}=meridian
  assert(sill<eye.y&&eye.z<0)
  assert(ports[0].position.x*ports[1].position.x<0)
  for(const a of ports)assert(a.position.z>0)
  for(const [a,b] of surround)assert(a.distanceTo(b)>.01)
})

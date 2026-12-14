import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V,Quaternion} from 'three'
import {bodies,epoch,center} from '../src/system.ts'
import {visibleDisc,illuminatedPhase,pairLight,directLight,ringScreen} from '../src/illumination.ts'
const date=(m,d,h,min=0)=>Date.UTC(2026,m-1,d,h,min)/1000-epoch
test('total, annular and grazing conjunctions conserve the apparent solar disc',()=>{
  for(const r of [.02,.8,1,1.25,3,200,1300]){
    assert.equal(visibleDisc(0,1,r),Math.max(0,1-r*r))
    let before=0
    for(let k=0;k<=100;k++){
      const sep=Math.abs(1-r)+2*Math.min(1,r)*k/100
      const current=visibleDisc(sep,1,r)
      assert.ok(current>=before-.000001&&current<=1)
      before=current
    }
    assert.ok(Math.abs(before-1)<1e-5)
  }
  assert.ok(Math.abs(visibleDisc(1,1,1)-(1/3+Math.sqrt(3)/2/Math.PI))<1e-9)
})
test('Earthshine follows the visible terrestrial phase and falls off on the far side',()=>{
  assert.equal(illuminatedPhase(0),1)
  assert.ok(Math.abs(illuminatedPhase(Math.PI/2)-1/Math.PI)<1e-9)
  assert.ok(illuminatedPhase(Math.PI)<1e-9)
  const night=pairLight(1,date(12,13,4,55),new Quaternion())
  assert.ok(!night.eclipse&&night.phase>.6&&night.phase<.8)
  assert.ok(night.caster.distanceTo(center(1,date(12,13,4,55)).negate())<.001)
  const full=pairLight(1,date(12,24,2),new Quaternion())
  assert.ok(!full.eclipse&&full.phase<.01)
})
test('known 2026 eclipse geometry produces lunar totality and a solar shadow on Earth',()=>{
  const t=date(3,3,11,34),total=pairLight(1,t,new Quaternion())
  assert.equal(total.eclipse,true)
  assert.equal(pairLight(0,t,new Quaternion()).eclipse,false)
  for(const dir of [new V(),new V(1,0,0),new V(0,0,1),new V(0,-1,0)]){
    const pos=dir.multiplyScalar(1737.4)
    const sun=total.sun.clone().sub(pos),earth=total.caster.clone().sub(pos)
    assert.equal(visibleDisc(sun.angleTo(earth),695700/sun.length(),6378/earth.length()),0)
  }
  const ms=date(8,12,17,46),solar=pairLight(0,ms,new Quaternion())
  assert.equal(solar.eclipse,true)
  const axis=solar.sun.clone().sub(solar.caster).normalize()
  const plane=solar.caster.clone().projectOnPlane(axis)
  assert.ok(plane.length()<bodies[0].radius)
  const pt=plane.addScaledVector(axis,Math.sqrt(bodies[0].radius**2-plane.lengthSq()))
  const moon=solar.caster.clone().sub(pt),sun=solar.sun.clone().sub(pt)
  assert.equal(visibleDisc(sun.angleTo(moon),695700/sun.length(),1737.4/moon.length()),0)
})
test('a finite source can be obscured by Saturn’s rings or shine through a gap',()=>{
  const surface=new Uint8ClampedArray(8192*4).fill(255)
  const source=new V(0,.4,-.92).normalize()
  const eye=km=>new V(km,0,0).addScaledVector(source,-240000)
  const ray=(km,dir=source)=>ringScreen(eye(km),dir,.00048,surface)
  assert.equal(ray(108000),0)
  assert.equal(ray(145000),1)
  assert.equal(ray(108000,source.clone().negate()),1)
  surface.fill(0,4*5300,4*5950)
  assert.equal(ray(120000),1)
  assert.ok(ray(72000)>.15&&ray(72000)<.85)
  assert.ok(directLight(.2)>directLight(1)&&directLight(1)>directLight(9.6)&&directLight(9.6)>directLight(105))
})

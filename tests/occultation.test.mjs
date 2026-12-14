import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Quaternion,Vector3 as V} from 'three'
import {maxCasters,ShadowCone,shadowUniforms,stageShadows} from '../src/surfaces/occultation.ts'
import {random} from '../src/surfaces/parameters.ts'

const ray=new V(0,0,1),identity=new Quaternion()

test('A grazing moon may shade the limb or an outer ring while leaving the centre illuminated',()=>{
  const cone=new ShadowCone()
  cone.begin(100,1,1)
  cone.consider(ray,new V(.92,0,8),.04)
  assert.equal(cone.count,1)
  for(const c of [new V(1.5,0,8),new V(0,0,-12),new V(0,0,128)])cone.consider(ray,c,.1)
  assert.equal(cone.count,1)
  cone.begin(100,1,2)
  cone.consider(ray,new V(1.5,0,8),.1)
  assert.equal(cone.count,1)
})

test('No dropped rays between a point inside a receiver and a point on a finite emitter',()=>{
  const rng=random(8335028),cone=new ShadowCone()
  const direction=()=>new V(rng()-.5,rng()-.5,rng()-.5).normalize()
  for(let i=0;i<6000;i++){
    const d=1+10**(rng()*11),r=d*(.0001+.43*rng()**5),s=d*(.000001+.49*rng()**5)
    const axis=direction(),f=rng(),radius=.003*d*rng()
    const start=direction().multiplyScalar(r),end=direction().multiplyScalar(s).addScaledVector(axis,d)
    const delta=start.lerp(end,f).addScaledVector(direction(),radius)
    cone.begin(d,s,r)
    cone.consider(axis,delta,radius)
    assert.equal(cone.count,1)
  }
})

test('All retained caster slots are unique, ordered by apparent size and reused across frames',()=>{
  const cone=new ShadowCone(),objects=new Set(cone.casters)
  const rng=random(872519)
  for(let k=0;k<20;k++){
    cone.begin(10000,300,5)
    const candidates=Array.from({length:46},()=>({d:100+1600*rng(),r:.01+33*rng()}))
    for(const {d,r} of candidates)cone.consider(ray,new V(0,0,d),r)
    assert.equal(cone.count,maxCasters)
    assert.equal(new Set(cone.casters).size,maxCasters)
    assert.ok(cone.casters.every(c=>objects.has(c)))
    const ordered=candidates.sort((a,b)=>b.r/b.d-a.r/a.d)
    for(const [i,c] of cone.casters.entries()){
      assert.equal(c.radius,ordered[i].r)
      assert.equal(c.z,ordered[i].d)
    }
  }
})

test('A kilometre-scale penumbra survives a trillion-kilometre baseline, spin and second source',()=>{
  const u=shadowUniforms(),cone=new ShadowCone()
  cone.begin(2e12,10,1)
  const spin=new Quaternion().setFromAxisAngle(new V(0,1,0),Math.PI/2)
  cone.consider(ray,new V(.29,.07,1e12),.34)
  stageShadows(u,1,cone,.5,spin)
  assert.deepEqual([...u.casterCount.value],[0,1])
  assert.deepEqual(u.lightScale.value[1].toArray(),[.25e-12,5e-12])
  const c=u.shadowAxis.value[maxCasters]
  assert.ok(Math.abs(c.x)<1e-8&&Math.abs(c.y-.14)<1e-8&&Math.abs(c.z+.58)<1e-8)
  assert.equal(c.w,2e12)
  assert.equal(u.casterSize.value[maxCasters],Math.fround(.68))
  stageShadows(u,0,cone,1,identity)
  stageShadows(u,1,undefined,1,identity)
  assert.deepEqual([...u.casterCount.value],[1,0])
  assert.deepEqual(u.lightScale.value[1].toArray(),[0,0])
  assert.equal(u.shadowAxis.value[0].x,.29)
})

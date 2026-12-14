import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V} from 'three'
import {orbitalAtlas} from '../src/chartLens.ts'
import {chartLabels,chartNames} from '../src/chartLabels.ts'

// Geometry fixtures, independent of the astronomical providers. The test
// clock ticks through 128 samples of a complete circle for each orbit.
function body(type,radius,parent,axis,start=0){
  return {type,radius,parent,axis,start,heights:{low:radius*.15,high:radius*2.5}}
}
function fixture(bodies,order,root){
  function arc(i,step){
    const {start,axis}=bodies[i]
    const a=step*Math.PI/64+start
    return new V(axis*Math.cos(a),0,axis*Math.sin(a))
  }
  function parent(i,t){
    return bodies[i].parent===undefined?new V():center(bodies[i].parent,t)
  }
  function center(i,t){return parent(i,t).add(arc(i,t))}
  function orbitPath(i,t,n){
    if(!bodies[i].axis)return []
    return Array.from({length:n+1},(_,step)=>parent(i,t).add(arc(i,128*step/n)))
  }
  return {center,atlas:orbitalAtlas({order,root,center,orbitPath,bodies})}
}
function verify(view,center,bodies){
  for(const i of view.members)for(const t of [0,5,37,64,95,120]){
    const p=center(i,t)
    const q=view.point(i,t)
    assert.ok(q.distanceTo(view.project(p,t))<1e-8,'centre of '+i+' at '+t)
    const track=view.tracks.find(k=>k.i===i)
    if(track){
      const parent=track.parent===undefined?new V():view.point(track.parent,t)
      assert.ok(parent.add(track.points[t]).distanceTo(q)<1e-7,'orbit traces the displayed centre of '+i)
      assert.ok(track.points[0].distanceTo(track.points.at(-1))<1e-9)
    }
    for(const sign of [-1,1]){
      const low=bodies[i].radius+bodies[i].heights.low
      const a=view.project(p.clone().add(new V(0,sign*low,0)),t)
      assert.ok(a.distanceTo(q)>view.rim[i],'parking orbit clears symbol for '+i+' at '+t)
    }
  }
}
test('schematic display preserves nested moving centres, rings and local paths in shuffled registries',()=>{
  const bodies=[
    body('moon',1000,3,375000),body('moon',5,0,4150),body('star',600000,undefined,0),
    body('rocky',7000,2,1.58e8),{...body('gas-giant',47000,2,8e8),rings:{outerKm:127000},heights:{low:104000,high:265000}},
    body('comet',4,2,2e11)
  ]
  const {center,atlas}=fixture(bodies,[2,3,0,1,4,5],2)
  verify(atlas.system,center,bodies)
  verify(atlas.nearby(3),center,bodies)
  verify(atlas.nearby(0),center,bodies)
  verify(atlas.nearby(4),center,bodies)
  assert.deepEqual(atlas.nearby(3).members,[3,0])
  assert.deepEqual(atlas.nearby(1).members,[0,1])
  assert.equal(atlas.nearby(0),atlas.nearby(1))
  assert.ok(atlas.nearby(3).near(center(0,17),17))
  assert.ok(!atlas.nearby(3).near(center(4,17),17))
})
test('both binary stars, their children and circumbinary planets use the same moving time samples',()=>{
  const bodies=[
    {...body('star',340000,undefined,9200000),barycentric:true},
    {...body('star',570000,undefined,6500000,Math.PI),barycentric:true},
    body('dwarf',1200,0,1500000),{...body('ice-giant',24000,undefined,6e8),barycentric:true}
  ]
  const {center,atlas}=fixture(bodies,[1,0,2,3],1)
  verify(atlas.system,center,bodies)
  assert.equal(atlas.system.tracks.length,4)
  assert.ok(atlas.system.point(0,77).dot(atlas.system.point(1,77))<0)
  assert.ok(Number.isFinite(atlas.system.project(new V(),77).length()))
  assert.equal(atlas.nearby(2).focus,0)
  verify(atlas.nearby(2),center,bodies)
})
test('finite scales from a solitary compact object to a crowded chart with distant asteroids',()=>{
  const core={...body('black-hole',1e7,undefined,0),heights:{low:2e8,high:8e8}}
  const bodies=[core]
  const single=fixture(bodies,[0],0)
  verify(single.atlas.system,single.center,bodies)
  for(let i=0;i<47;i++)bodies.push(body('asteroid',10+i,0,1.1e9*1.17**i,i*.7))
  const {center,atlas}=fixture(bodies,bodies.map((_,i)=>i),0)
  verify(atlas.system,center,bodies)
  assert.equal(atlas.system.tracks.length,47)
  for(const x of [1e16,1e12,1e8,1e6,0,-.001,-1e16]){
    const a=atlas.system.project(new V(x,x,x),100)
    assert.ok(Number.isFinite(a.length())&&a.length()<10)
  }
})

test('automatic framing contains rings and moving satellite tracks across desktop aspect ratios',()=>{
  const bodies=[body('star',820000,undefined,0)]
  for(let i=0;i<8;i++){
    const host=bodies.length
    const planet=body('gas-giant',27000,0,1.6e8*1.66**i,i*2.13)
    bodies.push({...planet,rings:{outerKm:89000},heights:{low:85000,high:240000}})
    for(let j=0;j<4;j++)bodies.push(body('moon',500,host,920000+480000*j,i*2.11+j*1.57))
  }
  const {atlas}=fixture(bodies,bodies.map((_,i)=>i),0)
  for(const view of [atlas.system,atlas.nearby(2)])for(const t of [15,80]){
    const {az,tilt}=view.framing(t)
    const eye=new V().setFromSphericalCoords(1,Math.PI/2-tilt,az)
    const x=new V(Math.cos(az),0,-Math.sin(az)),y=eye.clone().cross(x)
    for(const [w,h] of [[530,700],[980,620],[1380,800]]){
      const distance=view.distance(t,az,tilt,w,h)
      function check(p,r=0){
        const half=(distance-p.dot(eye))*Math.tan(Math.PI/10)
        assert.ok(Math.abs(p.dot(x))+r<half*w/h)
        assert.ok(Math.abs(p.dot(y))+r<half)
      }
      for(const i of view.members)check(view.point(i,t),view.rim[i])
      for(const track of view.tracks){
        const c=track.parent===undefined?new V():view.point(track.parent,t)
        for(const p of track.points)check(c.clone().add(p))
      }
    }
  }
})

test('wide labels reserve space for the selected destination, ship and moving intercept',()=>{
  const w=640,h=512
  const places=Array.from({length:48},(_,i)=>({
    x:300+24*Math.cos(i),y:229+18*Math.sin(i),r:i%3===0?9:5,z:.9,visible:true
  }))
  const layout=chartLabels(w,h,places)
  const shown=[]
  for(const [i,p] of places.entries()){
    const q=layout.place(p,i===0?74:i===1?208:172,i<3,i<2)
    if(i<3)assert.ok(q,'priority target remains visible')
    if(!q)continue
    assert.ok(q.x>q.width*.5&&q.x+q.width*.5<w&&q.y>14&&q.y<h-14)
    for(const a of shown)assert.ok(Math.abs(q.x-a.x)>(a.width+q.width)*.5||Math.abs(q.y-a.y)>28)
    shown.push(q)
  }
  assert.ok(shown.length<places.length,'excess labels yield in a dense cluster')
})

test('Short chart labels preserve the distinguishing part of an authored name',()=>{
  const names=Array.from({length:46},(_,i)=>'Survey Expedition Memorial '+String(i+1).padStart(2,'0'))
  const short=chartNames(names,s=>s.length<=15)
  assert.equal(new Set(short).size,46)
  assert.deepEqual(short.slice(0,2),['Survey … 01','Survey … 02'])
  assert.ok(short.every(name=>name.length<=15))
  const series=['Outer Station 10 Observatory','Outer Station 12 Observatory']
  assert.deepEqual(chartNames(series,s=>s.length<=11),['Outer … 10','Outer … 12'])
  const common=['Greater Northern Constellation','Greater Southern Constellation','Earth','Rill','Côte d’Or']
  const result=chartNames(common,s=>s.length<=13)
  assert.deepEqual(result.slice(2),common.slice(2))
  assert.ok(result[0].includes('Nor')&&result[1].includes('Sou'))
  assert.equal(new Set(result).size,common.length)
  assert.deepEqual(chartNames([...common].reverse(),s=>s.length<=13),result.toReversed())
})

test('Measured labels keep whole code points and accent marks when words do not fit',()=>{
  const names=['Aá𐐀'.repeat(7)+'13','Aá𐐀'.repeat(7)+'14','航行探検隊第一次出航記念遊覧国際観測記念衛星']
  const width=s=>Array.from(s).length
  const labels=chartNames(names,s=>width(s)<=12)
  for(const label of labels){
    assert.equal(label.toWellFormed(),label)
    assert.ok(label.includes('…'))
    assert.ok(width(label)<=12)
    assert.doesNotMatch(label,/…\p{M}|a(?!́)/u)
  }
  assert.ok(labels[0].endsWith('13'))
  assert.ok(labels[1].endsWith('14'))
  assert.ok(labels[2].endsWith('衛星'))
})

test('Abbreviations distinguish branches with different amounts of shared text',()=>{
  const names=['Greater Far Northern Island','Greater Far Southern Island','Greater Long Northern Island']
  const labels=chartNames(names,s=>s.length<=14)
  assert.equal(new Set(labels).size,names.length)
  assert.ok(labels[0].includes('Northern')&&labels[1].includes('Southern')&&labels[2].includes('Long'))
  assert.deepEqual(chartNames(names.toReversed(),s=>s.length<=14),labels.toReversed())
})

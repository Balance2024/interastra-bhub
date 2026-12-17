import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MathUtils,PerspectiveCamera,Quaternion,Vector3 as V,Vector4} from 'three'
import {Flight,light} from '../src/flight.ts'
import {active,basis,bodies,epoch} from '../src/system.ts'
import {firstOrbit,makeOrbit,stateInOrbit} from '../src/navigation.ts'
import {experiences} from '../src/experiences.ts'
import {aftermath,canWatch,encounter as scenario,lead,phase,radius,timecode,waveRadius} from '../src/impact/event.ts'
import {frameExterior,frameSeat,optics} from '../src/impact/camera.ts'
import {geology} from '../src/impact/stone.ts'
import {attitude,blocks,centreAt,crush,displacement,fracture,leadingPoint,rotation,touchdown} from '../src/impact/fracture.ts'

const start=Date.parse('2026-12-16T12:00:00Z')/1000-epoch
const home=active.home,earth=bodies[home]
const reference=firstOrbit(start)
const parts=fracture(geology(88))
const encounter=(orbit,t)=>scenario(orbit,t,parts)
const orbit=(level='standard',body=home)=>makeOrbit(body,start,
  new V().fromArray(reference.radial),new V().fromArray(reference.tangent),
  bodies[body].radius+bodies[body].heights[level])
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,a+' differs from '+b)
const same=(a,b,eps=1e-6)=>near(a.distanceTo(b),0,eps)

test('the Earth experience offers a map plan outside a low, settled orbit',()=>{
  const entry=experiences.find(e=>e.key==='impact')
  assert.equal(entry.body,earth.id)
  assert.equal(entry.level,'standard')
  assert.match(entry.description,/simulation/i)
  assert.equal(canWatch(new Flight(start,orbit('low'))),true)
  assert.equal(canWatch(new Flight(start,orbit('high'))),false)
  assert.equal(canWatch(new Flight(start,orbit('standard',1))),false)
  const f=new Flight(start)
  assert.equal(canWatch(f),true)
  assert.ok(f.engage(f.plan(1,light)))
  assert.equal(canWatch(f),false)
  f.takeOver()
  assert.equal(canWatch(f),false)
})

test('the leading vertex touches the rotating Earth ellipsoid at T+0',()=>{
  assert.equal(radius*2,25)
  for(const level of ['low','standard'])for(const seconds of [0,1219,2587,4330,5200]){
    const path=orbit(level)
    const show=encounter(path,start+seconds)
    const t=show.epoch,p=stateInOrbit(path,t).position
    const s=show.update(t,p,1)
    near(s.age,0)
    near(s.site.clone().divide(earth.figure).length(),earth.radius)
    near(s.inbound.length(),s.speed,.051)
    assert.ok(s.inbound.y<0&&s.inbound.y> -s.inbound.length())
    same(s.rock,s.contact)
    const leadSite=new V().copy(s.sites.find(site=>site.w===0))
    same(s.rock.clone().add(leadingPoint(parts,s.side,s.inbound)),leadSite)
    near(s.surface(leadSite),0)
    same(new V().copy(s.sites[0]),new V())
    same(s.entryEnd,s.path(s.main,new V()))
    near(s.surface(new V()),0)
    near(s.altitude,0)
    // Axes follow the first contact normal. The origin translates to the core.
    const at=basis(home,t).quaternion
    const pointOnEarth=leadSite.applyQuaternion(s.toWorld).add(s.focus).applyQuaternion(at.clone().invert())
    const up=pointOnEarth.divide(earth.figure).divide(earth.figure).normalize()
    same(new V(0,1,0).applyQuaternion(s.toWorld),up.applyQuaternion(basis(home,t).quaternion))
    same(s.origin.clone().applyQuaternion(s.toWorld).add(s.focus),p)
    same(s.earthCentre.clone().applyQuaternion(s.toWorld).add(s.focus),new V())
    const incoming=s.inbound.clone().applyQuaternion(s.toWorld)
    const point=s.rock.clone().applyQuaternion(s.toWorld).add(s.focus)
    const before=show.update(t-.01,stateInOrbit(path,t-.01).position,1)
    const previous=before.rock.clone().applyQuaternion(before.toWorld).add(before.focus)
    same(point.sub(previous).multiplyScalar(100),incoming,.0001)
    assert.ok(before.altitude>0)
    const later=show.update(t+1,stateInOrbit(path,t+1).position,1)
    assert.ok(later.altitude<0)
  }
})

test('the complete 25 km surface splits into closed volumes with no material gained or lost',()=>{
  const geo=geology(88)
  const pieces=fracture(geo)
  assert.equal(pieces.length,blocks)
  assert.equal(blocks,12)
  const total=pieces.reduce((sum,p)=>sum+p.volume,0)
  near(2*Math.cbrt(3*total/(4*Math.PI)),25,1e-6)
  const [core,...plates]=pieces
  assert.ok(core.volume>total*.90&&core.volume<total*.97)
  for(const slab of plates)assert.ok(slab.volume>1&&slab.volume<total*.02)
  for(const {geometry:part} of pieces){
    const pos=part.getAttribute('position'),ix=part.getIndex().array
    const vertex=new V()
    const coords=new Map()
    const ids=Array.from({length:pos.count},(_,i)=>{
      const key=vertex.fromBufferAttribute(pos,i).toArray().join()
      if(!coords.has(key))coords.set(key,coords.size)
      return coords.get(key)
    })
    // At an interior face the normals are split but edges still have
    // exactly matching endpoints with the opposite directed winding.
    const winding=new Map()
    for(let i=0;i<ix.length;i+=3)for(let j=0;j<3;j++){
      const a=ids[ix[i+j]],b=ids[ix[i+(j+1)%3]]
      const edge=Math.min(a,b)*pos.count+Math.max(a,b)
      winding.set(edge,(winding.get(edge)??0)+Math.sign(a-b))
    }
    assert.ok([...winding.values()].every(v=>v===0))
    part.dispose()
  }
  geo.dispose()
})

test('the rock stays whole in space, then opens in stages and contacts the rotating Earth in a cluster',()=>{
  const directions=new Set()
  for(const altitude of ['standard','low'])for(const seconds of [0,2000,4330]){
    const path=orbit(altitude),scene=encounter(path,start+seconds)
    const sample=scene.update(scene.epoch,stateInOrbit(path,scene.epoch).position,1)
    directions.add(sample.side)
    const axis=sample.inbound.clone().normalize()
    const angle=Math.asin(-axis.y)*180/Math.PI
    assert.ok(altitude==='low'?angle>11&&angle<16:angle>18&&angle<23)
    const contacts=sample.sites
    for(const [i,p] of parts.entries())near(contacts[i].clone().sub(touchdown(p,sample)).length(),0,1e-6)
    assert.equal(contacts[0].w,sample.main)
    assert.ok(sample.main>0)
    assert.equal(contacts.filter(c=>c.w===0).length,1)
    assert.ok(Math.max(...contacts.map(c=>c.w))>1.5)
    for(const [i,p] of parts.entries()){
      const at=age=>displacement(p,age,axis,new V())
      const release=sample.path(p.when,new V())
      const height=sample.surface(release)-radius
      assert.ok(height>5&&height<65,[height,altitude])
      same(at(-lead),new V())
      same(at(p.when),new V())
      assert.ok(at(p.when+.001).length()<1e-5)
      const separation=at(p.when+1).length()
      if(i===0)near(separation,0)
      else assert.ok(separation>.04&&separation<.15,separation)
      assert.ok(at(0).length()<1.2)
      const hit=contacts[i]
      assert.ok(hit.w>=0&&hit.w<7)
      const spot=new V(hit.x,hit.y,hit.z)
      near(sample.surface(spot),0,.001)
      near(spot.clone().applyQuaternion(sample.toWorld).add(sample.focus)
        .applyQuaternion(basis(home,scene.epoch).quaternion.invert()).divide(earth.figure).length(),earth.radius,.001)
      const mesh=p.geometry.getAttribute('position')
      const minAltitude=t=>{
        const spin=rotation(t,sample.side,new Quaternion())
        const pose=attitude(p,t,spin,new Quaternion())
        const origin=sample.path(t,new V()).add(centreAt(p,t,spin,axis,new V()))
        const v=new V(),point=new V()
        let h=Infinity
        for(let k=0;k<mesh.count;k++){
          v.fromBufferAttribute(mesh,k).sub(p.centre).applyQuaternion(pose).add(origin)
          const y=sample.surface(v)
          if(y<h){point.copy(v);h=y}
        }
        if(t===hit.w)same(point,spot,.001)
        return h
      }
      near(minAltitude(hit.w),0,.001)
      assert.ok(minAltitude(hit.w-.002)>0)
      assert.ok(minAltitude(hit.w+.002)<0)
    }
  }
  assert.equal(directions.size,2)
})

test('crushed pieces continue into the surface as they lose volume',()=>{
  for(const dt of [0,4200]){
    const path=orbit(),show=encounter(path,start+dt)
    const s=show.update(show.epoch,stateInOrbit(path,show.epoch).position,1)
    const axis=s.inbound.clone().normalize()
    for(const [i,p] of parts.entries()){
      const mesh=p.geometry.getAttribute('position')
      const centre=new V(),point=new V()
      let previous=Infinity
      for(const elapsed of [0,.015,.075,.15,.26,.34,.46,.58,.73]){
        const t=s.sites[i].w+elapsed
        const spin=rotation(t,s.side,new Quaternion())
        const pose=attitude(p,t,spin,new Quaternion())
        centreAt(p,t,spin,axis,centre).add(s.path(t,point))
        const remaining=crush(centre,elapsed,p.r,s)
        if(!remaining)break
        assert.ok(s.surface(centre)<previous, [i,elapsed,remaining])
        previous=s.surface(centre)
        let floor=Infinity
        for(let j=0;j<mesh.count;j++){
          point.fromBufferAttribute(mesh,j).sub(p.centre).applyQuaternion(pose).multiplyScalar(remaining).add(centre)
          floor=Math.min(floor,s.surface(point))
        }
        if(!elapsed)near(floor,0,1e-5)
        else assert.ok(floor<0,[i,t,elapsed,floor])
      }
    }
  }
})

test('the solar and camera cuts follow the same curved ground as each landing',()=>{
  const plane=new Vector4(),curve=new Vector4()
  for(const [height,n,f] of [
    [250,new V(.14,.97,-.06),new V(0,0,-1)],
    [450,new V(-.81,.04,.12),new V(.2,.31,.96)],
    [1000,new V(.34,-.72,.49),new V(.97,.01,.33)]
  ]){
    const path=makeOrbit(home,start,n,f,earth.radius+height)
    const scene=encounter(path,start)
    const at=t=>scene.update(scene.epoch+t,stateInOrbit(path,scene.epoch+t).position,1)
    const {sites,main}=at(0)
    assert.ok(main>0&&main<1.2)
    for(const point of sites){
      const s=at(point.w)
      const spot=new V().copy(point)
      near(s.surface(spot),0,1e-5)
      for(const size of [1,.7,.05]){
        const offset=new V(7,-9,12)
        const origin=size===1?s.rock:spot.clone().addScaledVector(offset,-size)
        s.surfaceForm(origin,plane,curve,size)
        // Independent expansion of the GLSL expression, once at each
        // contact and one metre on either side of the horizon cut.
        for(const dy of [-.001,0,.001]){
          const p=spot.clone()
          p.y+=dy
          const v=p.clone().sub(origin).applyQuaternion(s.toWorld).multiplyScalar(1/size)
          const q=plane.w+v.dot(plane)+curve.w*(v.lengthSq()+v.dot(curve)**2)
          near(q*size,s.surface(p),1e-8)
        }
      }
    }
  }
})

test('the camera holds Earth and the ship while the asteroid flies in from beyond the frame',()=>{
  const view={distance:105,az:0,elevation:0}
  const eye=new PerspectiveCamera(),control=new PerspectiveCamera()
  const initial=new Quaternion().setFromAxisAngle(new V(.4,-.7,.52).normalize(),2.86)
  for(const path of [orbit(),orbit('low')]){
    const scene=encounter(path,start)
    for(const aspect of [.461,1,1.6,2.4]){
      eye.aspect=control.aspect=aspect
      let fov,entered=false
      for(let dt=0;dt<=lead;dt+=.25){
        const t=start+dt
        const s=scene.update(t,stateInOrbit(path,t).position,1)
        const mount=initial.clone().slerp(s.direction,MathUtils.smootherstep(dt,0,3.4))
        frameExterior(eye,view,1,s,1,mount)
        frameExterior(control,view,1,s,1)
        const camera=mount.clone().multiply(eye.quaternion)
        near(camera.angleTo(s.direction.clone().multiply(control.quaternion)),0)
        same(eye.position.clone().applyQuaternion(mount),control.position.clone().applyQuaternion(s.direction))
        fov??=eye.fov
        near(fov,eye.fov)
        const project=point=>point.clone().sub(s.origin).applyQuaternion(s.toWorld).applyQuaternion(camera.clone().invert())
        const ground=project(new V())
        const rock=project(s.rock)
        const y=Math.tan(eye.fov*Math.PI/360),x=y*eye.aspect
        const hull=eye.position.clone().negate().applyQuaternion(eye.quaternion.clone().invert())
        assert.ok(ground.z<0&&Math.abs(ground.x)<-ground.z*x*.4&&Math.abs(ground.y)<-ground.z*y*.4)
        assert.ok(hull.z<0&&Math.abs(hull.x)<-hull.z*x*.55&&Math.abs(hull.y)<-hull.z*y*.45)
        if(dt===0)assert.ok(rock.z>radius)
        const inside=rock.z<0&&Math.abs(rock.x)<-rock.z*x&&Math.abs(rock.y)<-rock.z*y
        if(entered)assert.ok(inside)
        if(inside)entered=true
        if(dt>=12)assert.ok(entered,[aspect,dt,path.radius])
      }
    }
  }
})

test('the flyby passes behind Meridian, recedes continuously, and heats for several seconds before breakup',()=>{
  const view={az:0,elevation:0,distance:105}
  const camera=new PerspectiveCamera(59,16/9)
  const directions=new Set()
  const split=Math.min(...parts.map(p=>p.when))
  near(split,-5.46)
  for(const height of [250,450,1000])for(const dt of [0,1800,4300]){
    const path=makeOrbit(home,start,new V().fromArray(reference.radial),new V().fromArray(reference.tangent),earth.radius+height)
    const scene=encounter(path,start+dt)
    const from=start+dt-scene.epoch
    let minRange=Infinity,range=0,pixels=Infinity,peak=0,startHeat,closest=Infinity,appeared
    const stamp=new Map()
    for(let a=from;a<=0;a+=.125){
      const t=scene.epoch+a
      const s=scene.update(t,stateInOrbit(path,t).position,1)
      directions.add(s.side)
      assert.equal(s.runIn,-from)
      assert.equal(s.flash,0)
      if(a<split)assert.ok(s.phase==='Entry'||s.phase==='Approach')
      if(s.entry>.16)startHeat??=a
      frameExterior(camera,view,1,s,1)
      const rotation=s.toLocal.clone().multiply(s.direction).multiply(camera.quaternion).invert()
      const v=s.rock.clone().sub(s.origin).applyQuaternion(rotation)
      minRange=Math.min(minRange,v.length())
      if(v.z>=0)continue
      const lens=Math.tan(camera.fov*Math.PI/360)
      const across=450*s.diameter/(-v.z*lens)
      const x=450*v.x/(-v.z*lens),y=450*v.y/(-v.z*lens)
      const ship=camera.position.clone().negate().applyQuaternion(camera.quaternion.clone().invert())
      closest=Math.min(closest,Math.hypot(x+450*ship.x/(ship.z*lens),y+450*ship.y/(ship.z*lens))-across/2)
      if(Math.abs(x)>800||Math.abs(y)>450)continue
      appeared??=a
      peak=Math.max(peak,across)
      assert.ok(v.length()>range,[height,dt,a,range,v.length()])
      assert.ok(across<pixels,[height,dt,a,pixels,across])
      range=v.length()
      pixels=across
      stamp.set(a,pixels)
    }
    assert.ok(minRange>16.5&&minRange<16.9,minRange)
    assert.ok(appeared-from>2&&appeared-from<11)
    assert.ok(closest<185,[height,dt,closest])
    assert.ok(peak>7*pixels&&pixels<50,[height,dt,peak,pixels])
    assert.ok(stamp.get(-20)>stamp.get(-10)&&stamp.get(-10)>stamp.get(-2))
    assert.ok(startHeat<split-4.6,[height,startHeat])
    if(height===450)assert.ok(startHeat<split-8)
  }
  assert.equal(directions.size,2)
})

test('the flyby clears the hull and stays above the ground, then enters the windshield',()=>{
  const directions=new Set()
  // A sphere enclosing every surface vertex at any spin phase. Even
  // outside the camera frustum the body must clear the entire ship.
  let extent=0
  const vertex=new V()
  for(const {geometry,centre,arm} of parts){
    const p=geometry.getAttribute('position')
    for(let i=0;i<p.count;i++){
      extent=Math.max(extent,vertex.fromBufferAttribute(p,i).sub(centre).add(arm).length())
    }
  }
  for(const level of ['low','standard'])for(const seconds of [0,1500,2700,4200,5300,86400*87,86400*171]){
    const path=orbit(level),show=encounter(path,start+seconds)
    let previous,altitude=Infinity
    for(let a= -lead;a<=0;a+=.5){
      const t=show.epoch+a,p=stateInOrbit(path,t).position
      const s=show.update(t,p,1)
      directions.add(s.side)
      assert.ok(s.altitude>=-1e-6&&s.altitude<altitude)
      altitude=s.altitude
      assert.ok(s.origin.y>0)
      const offset=s.rock.clone().sub(s.origin).applyQuaternion(s.toWorld).applyQuaternion(s.direction.clone().invert())
      assert.ok(offset.length()>extent+1.4)
      if(a===-lead+3)assert.ok(offset.x*s.side< -10)
      if(a>=-lead+12){
        assert.ok(offset.z< -160)
        assert.ok((Math.abs(offset.x)+radius)/-offset.z<.8)
        assert.ok((Math.abs(offset.y)+radius)/-offset.z<.45)
      }
      if(previous)assert.ok(previous.angleTo(s.direction)<.1)
      previous=s.direction.clone()
    }
  }
  assert.equal(directions.size,2)
})

test('the incoming limb fills the frame while still within 24 km on the standard pass',()=>{
  const orbit=firstOrbit(start),show=encounter(orbit,start)
  const age=-lead+3.24,t=show.epoch+age
  const s=show.update(t,stateInOrbit(orbit,t).position,1)
  assert.ok(s.origin.distanceTo(s.rock)<24)
  const camera=new PerspectiveCamera(59,16/9)
  frameExterior(camera,{az:0,elevation:0,distance:105},1,s,1)
  const toLens=camera.quaternion.clone().invert().multiply(s.direction.clone().invert())
  const offset=camera.position.clone().multiplyScalar(.001).applyQuaternion(s.direction)
  const q=rotation(age,s.side,new Quaternion()),p=new V()
  const tangent=Math.tan(camera.fov*Math.PI/360)
  let bottom=Infinity,top=-Infinity,count=0
  for(const part of parts){
    const pos=part.geometry.getAttribute('position')
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i).sub(part.centre).add(part.arm).applyQuaternion(q)
      p.add(s.rock).sub(s.origin).applyQuaternion(s.toWorld).sub(offset).applyQuaternion(toLens)
      if(p.z>=0||Math.abs(p.x)>-p.z*tangent*camera.aspect)continue
      const y=-p.y/(p.z*tangent)
      bottom=Math.min(bottom,y)
      top=Math.max(top,y)
      if(Math.abs(y)<1)count++
    }
  }
  assert.ok(count>100&&bottom< -1&&top>1,[count,bottom,top])
})

test('automatic sunlight eclipses the hull and sends the shadow toward contact',()=>{
  const path=firstOrbit(start),show=encounter(path,start)
  const at=age=>{
    const time=show.epoch+age
    return show.update(time,stateInOrbit(path,time).position,1)
  }
  const day=at(-lead).daySun.clone()
  near(day.length(),1)
  assert.equal(at(-lead).transmission,1)
  assert.equal(at(-lead+2).transmission,0)
  assert.equal(at(-lead+3).transmission,1)
  const shadow=(s,h)=>{
    const p=new V()
    let lo=0,hi=1600
    const along=d=>p.copy(s.rock).addScaledVector(s.sunlight,-d)
    assert.ok(s.surface(along(hi))<h)
    for(let i=0;i<32;i++){
      const d=(lo+hi)*.5
      if(s.surface(along(d))>h)lo=d
      else hi=d
    }
    near(s.surface(p),h,.0001)
    return p
  }
  let last=Infinity
  for(const age of [-30,-22,-14,-8,-4,-1,0]){
    const s=at(age)
    same(s.sunlight.clone().applyQuaternion(s.toWorld),day)
    const cloud=shadow(s,8),sea=shadow(s,0)
    assert.ok(cloud.distanceTo(s.rock)<sea.distanceTo(s.rock))
    assert.ok(cloud.length()<last)
    last=cloud.length()
  }
  assert.ok(last<30,last)
})

test('the 1,000 km pass holds the horizon in frame with a close eclipse and an uninterrupted descent',()=>{
  const path={...firstOrbit(start),radius:earth.radius+1000}
  const flight=new Flight(start,path),before=flight.save()
  assert.ok(canWatch(flight))
  assert.equal(canWatch(new Flight(start,{...path,radius:path.radius+1})),false)
  const show=encounter(path,start)
  near(show.epoch-start,73)
  const at=dt=>{
    const time=start+dt
    return show.update(time,stateInOrbit(path,time).position,1)
  }
  assert.equal(at(0).transmission,1)
  assert.equal(at(2.6).transmission,0)
  assert.equal(at(4.2).transmission,1)
  assert.ok(at(4).origin.distanceTo(at(4).rock)<17)
  const camera=new PerspectiveCamera(59,16/9)
  const view={az:0,elevation:0,distance:105}
  let fov,previous=0
  for(let dt=4.5;dt<=73;dt+=.5){
    const s=at(dt)
    frameExterior(camera,view,1,s,1)
    fov??=camera.fov
    near(camera.fov,fov)
    const range=s.origin.distanceTo(s.rock)
    assert.ok(range>previous)
    previous=range
    const towardsCentre=s.earthCentre.clone().sub(s.origin)
    const limb=Math.asin(earth.radius/towardsCentre.length())
    const forward=new V(0,0,-1).applyQuaternion(camera.quaternion).applyQuaternion(s.direction).applyQuaternion(s.toLocal)
    const half=camera.fov*Math.PI/360
    const depression=limb-forward.angleTo(towardsCentre)
    assert.ok(depression>half*.1&&depression<half*.9,depression)
    assert.equal(s.flash,0)
    assert.equal(s.wave.w,0)
  }
  assert.ok(previous>1750&&previous<1900)
  assert.ok(at(60).entry<.1)
  assert.ok(at(67).entry>.5)
  assert.deepEqual(flight.save(),before)
  const polar=encounter({...path,pass:'aurora'},start)
  assert.equal(polar.update(start,flight.position,1).daySun,undefined)
})

test('one slow rigid spin carries the rough surface into breakup on either approach',()=>{
  for(const side of [-1,1]){
    const spin=t=>rotation(t,side,new Quaternion())
    const before=spin(-29)
    const angle=before.angleTo(spin(-9))
    near(angle,2*Math.PI*20/(3*3600))
    const turn=spin(-28).multiply(before.clone().invert())
    for(let age=-29;age<0;age+=.5){
      const q=spin(age)
      near(q.length(),1)
      near(q.premultiply(turn).angleTo(spin(age+1)),0)
    }
    const axis=new V(.91*side,-.29,-.29).normalize()
    const sum=new V()
    for(const part of parts){
      const t=part.when,r=spin(t)
      const at=age=>centreAt(part,age,spin(age),axis,new V())
      sum.addScaledVector(at(-lead),part.volume)
      const v0=at(t).sub(at(t-1e-5)).multiplyScalar(1e5)
      const v1=at(t+1e-5).sub(at(t)).multiplyScalar(1e5)
      same(v0,v1,.0001)
      same(at(t).addScaledVector(v0,2),at(t+2).sub(displacement(part,t+2,axis,new V())),.0001)
      near(attitude(part,t,r,new Quaternion()).angleTo(r),0)
      const a=attitude(part,t+.0001,spin(t+.0001),new Quaternion())
      assert.ok(a.angleTo(r)<1e-5)
    }
    near(sum.length(),0,.000001)
  }
})

test('the air front starts with the core and stays locked to the clouds as Earth turns',()=>{
  assert.equal(waveRadius(-lead),0)
  assert.equal(waveRadius(0),0)
  for(const seconds of [0,2200,4300]){
    const path=orbit(),show=encounter(path,start+seconds)
    let velocity=Infinity,radius=0
    for(let age=0;age<=aftermath+12;age++){
      const t=show.epoch+age
      const s=show.update(t,stateInOrbit(path,t).position,1)
      const r=waveRadius(age-s.main)
      near(s.cloudWave.w,r)
      near(s.wave.w,r)
      const e=new V().copy(s.cloudWave)
      near(e.length(),6371)
      same(new V().copy(s.wave).applyMatrix3(s.weatherFrame),e)
      same(s.waveTrack.clone().applyMatrix3(s.weatherFrame),s.cloudTrack)
      near(s.waveTrack.length(),1)
      const here=e.applyQuaternion(basis(home,t).quaternion).applyQuaternion(s.toLocal)
      same(here,new V().copy(s.wave))
      // The effect shader stretches the polar direction to match the
      // spherical frame used to address the weather at every latitude.
      const centre=s.earthCentre.clone().negate()
      centre.addScaledVector(s.pole,(earth.figure.x/earth.figure.y-1)*centre.dot(s.pole))
      const drift=centre.setLength(6371).distanceTo(here)
      near(drift,.065*r,.2)
      if(age>0){
        const speed=(r-radius)/(age===1?1-s.main:1)
        assert.ok(speed>0&&speed<velocity&&speed<s.inbound.length())
        velocity=speed
        radius=r
      }
    }
    assert.ok(radius>700)
    const replay=show.update(show.epoch-lead,stateInOrbit(path,show.epoch-lead).position,1)
    assert.equal(replay.cloudWave.w,0)
    assert.equal(replay.wave.w,0)
  }
})

test('the lens stays fixed through entry, pulls back after touchdown and respects reduced motion',()=>{
  const lens=(t,m=1)=>optics(t,m,1110).tangent
  for(let i=-lead*60;i<=80*60;i++){
    const t=i/60
    near(lens(t,0),lens(-lead,0))
    if(t<=.24)near(lens(t),lens(-lead))
    const ratio=lens(t+1/60)/lens(t)
    assert.ok(ratio>=1&&ratio<1.0026)
    if(t>.25)assert.ok(ratio>1)
  }
  assert.ok(lens(77)>2*lens(0))
  const f=new PerspectiveCamera(59,16/9)
  frameSeat(f,1,60,1)
  assert.ok(f.fov>59&&f.fov<77)
  // The seat motion is local to the pilot and scales with the desk.
  // Keep the eye behind the instruments and preserve manual yaw.
  const pilot=new V(0,.34,-13.03)
  for(const scale of [.65,1,1.8]){
    const previous=pilot.clone()
    let angle=0
    for(let t=0;t<80;t+=.25){
      const seat=new PerspectiveCamera(59,16/9)
      seat.position.copy(pilot)
      seat.rotateY(.34)
      frameSeat(seat,scale,t,1)
      const offset=seat.position.clone().sub(pilot).divideScalar(scale)
      assert.ok(offset.z<0&&offset.z>-.5&&Math.abs(offset.y)<.08)
      if(t>0)assert.ok(seat.position.distanceTo(previous)<.006*scale)
      previous.copy(seat.position)
      assert.ok(seat.fov>=angle)
      angle=seat.fov
      const right=new V(1,0,0).applyQuaternion(seat.quaternion)
      same(right,new V(Math.cos(.34),0,-Math.sin(.34)))
      if(t>=52)same(offset,f.position)
    }
  }
  const fixed=new PerspectiveCamera(59,16/9)
  frameSeat(fixed,1,60,0)
  near(fixed.fov,59)
  near(fixed.position.length(),0)
})

test('an orbiting exterior shot contains the leading edge and the vessel throughout the pullback',()=>{
  const view={az:0,elevation:0,distance:105}
  const eye=new PerspectiveCamera(59,16/10)
  const directions=new Set()
  for(const level of ['low','standard'])for(const seconds of [0,1800,2800,3800,4300,5200]){
    const path=orbit(level)
    const show=encounter(path,start+seconds)
    let previous
    for(let age=-28;age<=77;age+=.5){
      const t=show.epoch+age
      const s=show.update(t,stateInOrbit(path,t).position,1)
      directions.add(s.side)
      frameExterior(eye,view,1,s,1)
      const y=Math.tan(eye.fov*Math.PI/360),x=y*eye.aspect
      const relative=eye.quaternion.clone().invert()
      const hull=eye.position.clone().negate().applyQuaternion(relative)
      assert.ok(hull.z<0&&eye.far>eye.position.length()+20)
      assert.ok(hull.x*s.side<0&&Math.abs(hull.x)<-x*hull.z*.75)
      assert.ok(hull.y<0&&Math.abs(hull.y)<-y*hull.z*.75)
      const camera=s.toLocal.clone().multiply(s.direction).multiply(eye.quaternion).invert()
      if(previous)assert.ok(camera.angleTo(previous)<.06)
      previous=camera
      const inView=p=>{
        const {x:u,y:v,z}=p.sub(s.origin).applyQuaternion(camera)
        assert.ok(z<0&&Math.abs(u)<-z*x&&Math.abs(v)<-z*y,
          [level,seconds,age,u,v,z].join(' / '))
      }
      if(age<0)inView(s.rock.clone())
      if(age<=0)continue
      // Sample the spherical pressure front at cloud height, then
      // invert the exact oblate projection into the observer's frame.
      const up=new V().copy(s.cloudWave).normalize()
      const az=new V(0,1,0).cross(up).normalize()
      // Conservative upper envelope for the oblique lobes in pressure.ts.
      const early=1-MathUtils.smoothstep(s.wave.w,42,435)
      const reach=s.wave.w*(1.04+.183*early)
      const arc=2*Math.asin(reach/12742)
      const axis=basis(home,t).quaternion
      for(let i=0;i<32;i++){
        const dir=az.clone().applyAxisAngle(up,i*Math.PI/16)
        const air=dir.multiplyScalar(Math.sin(arc)).addScaledVector(up,Math.cos(arc))
        air.multiplyScalar(earth.radius+8).multiply(earth.figure).applyQuaternion(axis)
        inView(air.sub(s.focus).applyQuaternion(s.toLocal))
      }
    }
  }
  assert.equal(directions.size,2)
})

test('sampling and replay change neither the flight clock nor orbit or save',()=>{
  const f=new Flight(start)
  const path=f.anchor,record=f.save()
  const a=encounter(path,f.t),b=encounter(path,f.t)
  assert.equal(a.epoch,start+lead)
  const samples=[-lead,-21,-3.7,-.7,0,.16,4.7,17,42,aftermath]
  for(const age of samples){
    const t=a.epoch+age
    const {position}=stateInOrbit(path,t)
    const s=a.update(t,position,1)
    same(position,stateInOrbit(path,t).position)
    const origin=s.origin.clone()
    const focus=s.focus.clone()
    const rock=s.rock.clone()
    const source=s.source.clone()
    const flash=s.flash
    const time=s.time
    b.update(t+112,position,0)
    const sampled=b.update(t,position,0)
    same(origin,sampled.origin)
    same(focus,sampled.focus)
    same(rock,sampled.rock)
    same(source,sampled.source)
    near(sampled.flash,flash)
    assert.equal(time,sampled.time)
  }
  assert.deepEqual(f.save(),record)
  f.step(lead+aftermath)
  assert.equal(f.anchor,path)
  const state=stateInOrbit(path,start+lead+aftermath)
  same(f.position,state.position)
  same(f.velocity,state.velocity)
  assert.equal(f.trip,null)
  const replay=encounter(path,f.t)
  near(replay.epoch-a.epoch,lead+aftermath)
  const capture=new Flight(start)
  assert.ok(capture.restore(f.save(),0))
  same(capture.position,state.position)
})

test('the two instrument readings change at the same instant, including minute rollover',()=>{
  assert.equal(timecode(-lead),'T−00:43')
  assert.equal(timecode(-.001),'T−00:01')
  assert.equal(timecode(0),'T+00:00')
  assert.equal(timecode(.999),'T+00:00')
  assert.equal(timecode(60),'T+01:00')
  assert.deepEqual([-28,-9,-4,0,6,28,66].map(t=>phase(t,Math.max(0,-9*t))),['Approach','Entry','Breakup','Contact','Vapor plume','Ejecta','Aftermath'])
  const path=orbit(),s=encounter(path,start)
  const at=age=>s.update(s.epoch+age,stateInOrbit(path,s.epoch+age).position,1)
  near(at(-lead).entry,0)
  near(at(-1).entry,1)
  near(at(-.2).flash,0)
  const main=at(0).main
  near(at(0).flash,0)
  near(at(main).flash,0)
  near(at(main+.76).flash,1)
  assert.ok(at(5).flash<.001)
  near(at(20).entry,0)
})

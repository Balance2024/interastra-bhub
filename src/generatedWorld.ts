import * as T from 'three'
import {active,basis,bodies,center,diskAxis,ids,session} from './system.ts'
import type {Flight} from './flight.ts'
import {createSurfaces,type SurfaceFrame} from './surfaces/index.ts'
import {irradiance} from './universe/physics.ts'
import {createSky} from './sky.ts'
import {ShadowCone} from './surfaces/occultation.ts'
import {blackHole} from './blackHole.ts'
import {debris} from './debris.ts'

type Beam=SurfaceFrame['lights'][number]
export function world(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,1,.51,42000)
  const sky=createSky(scene,()=>undefined)
  const lens=bodies[active.root].hole?blackHole(bodies[active.root],diskAxis(active.root),sky):undefined
  const surfaces=createSurfaces(scene,bodies.map(b=>b.source!),session!.files)
  const belts=debris(scene)
  const beams=bodies.map((_,i)=>active.lights.filter(j=>j!==i).map(j=>({
    index:j,shadow:new ShadowCone(),direction:new T.Vector3(),color:new T.Color(bodies[j].color).convertLinearToSRGB(),irradiance:0
  })))
  const positions=ids.map(()=>new T.Vector3()),distance=new Float64Array(ids.length)
  const scaled=new T.Vector3(),direction=new T.Vector3()
  const lights:Beam[]=[]
  let motion=1,surge=0,crest=0
  const blank=new T.DataTexture(new Uint8Array(4),1,1)
  blank.needsUpdate=true
  const cloudSteps={value:12}
  function update(f:Flight,height:number,seat:boolean,lamps:number){
    // Reuse the display's frame budget. Vertical sample positions stay
    // fixed through a dissolve. Full quality uses nine density samples.
    const cloudSamples=Math.max(4,cloudSteps.value-3)
    const orientation=ids.map(i=>basis(i,f.t))
    for(const i of ids){
      positions[i].copy(center(i,f.t)).sub(f.position)
      distance[i]=positions[i].length()
    }
    for(const i of ids){
      const b=bodies[i]
      const rank=distance.reduce((n,d)=>n+Number(d<distance[i]),0)
      // Preserve angular size exactly, with bounded GPU distances. The
      // observer stays at the origin. The sky remains behind all 48 slots.
      if(b.hole){lens?.update(positions[i],rank,f.t);continue}
      const scale=320*(1+rank*1.65)/distance[i]
      const angular=b.radius/distance[i]
      const preload=f.trip?.body===i&&f.remaining<125
      lights.length=0
      if(!b.hole&&angular*height>.02)for(const light of beams[i]){
        const j=light.index
        const ray=light.direction.copy(positions[j]).sub(positions[i])
        const d=ray.length()
        ray.normalize()
        // A moon may shadow a limb while missing the centre completely.
        // Test the whole receiving volume, including any halo and rings.
        light.irradiance=irradiance(bodies[j].luminosity,d)
        light.shadow.begin(d,bodies[j].radius,b.guard)
        if(angular*height>1)for(const k of ids){
          if(k===i||k===j)continue
          const blocker=direction.copy(positions[k]).sub(positions[i])
          light.shadow.consider(ray,blocker,bodies[k].hole?.shadow??bodies[k].radius)
        }
        lights.push(light)
      }
      surfaces.update(i,{t:f.t,position:scaled.copy(positions[i]).multiplyScalar(scale),
        orientation:orientation[i].quaternion,spinRad:orientation[i].spinRad,radius:b.radius*scale,
        angular,figure:b.figure,lights,preload,camera,height,cloudSamples})
    }
    belts(positions,f.position,f.t,height)
    return sky(f,motion,camera,height,orientation,positions,seat,lamps,surge,crest)
  }
  function render(renderer:T.WebGLRenderer){
    if(lens)lens.render(renderer,scene,camera)
    else renderer.render(scene,camera)
  }
  return {
    scene,camera,update,render,ready:surfaces.ready,prepareClouds:surfaces.prepareClouds,tex:surfaces.tex,transmission:sky.transmission,
    clouds:{value:blank},night:{value:blank},cloudSteps,cloudExtra:{value:0},
    setEffect(amount:number,thrust=0,peak=0){motion=amount;surge=thrust;crest=peak},
    unbind(){surfaces.unbind();lens?.dispose()},
    dispose(){surfaces.dispose();blank.dispose();lens?.dispose()}
  }
}

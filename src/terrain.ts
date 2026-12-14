import * as T from 'three'
import {Vector3 as V} from 'three'
import {side,cols,rows,pages} from './reliefGrid.ts'
import {surfaceCache} from './surfaceCache.ts'
import {basis,bodies} from './system.ts'
import type {Flight} from './flight.ts'

const capacity=40
export type Solid=1|3|5
export function terrain(scene:T.Scene,body:Solid){
  const distance=body===1?780:body===3?989:1260
  const region=body===1?'relief':body===3?'mercury-relief':'mars-relief'
  const cache=surfaceCache({name:bodies[body].name+' relief',cols,rows,capacity,side,format:'height',
    decode:()=>{
      const worker=new Worker(new URL('./reliefWorker.ts',import.meta.url),{type:'module'})
      worker.postMessage(region)
      return worker
    }})
  const uniforms={reliefPages:cache.pages,reliefMap:cache.map,fineRelief:{value:0}}
  let patches:T.InstancedMesh|undefined
  let wanted:number[]=[],lastCheck=-Infinity,lastHorizon=0
  let approach:Flight['trip']=null
  const subpoint=new V(),ahead=new V(),previous=new V()
  return {uniforms,dispose:cache.dispose,update(f:Flight,globe:T.Mesh,sep:V){
    const now=performance.now(),r=bodies[body].radius
    const altitude=sep.length()-r
    const proximate=altitude<distance
    const trip=f.trip
    const prefetch=trip&&trip.body===body&&trip.destination.radius<r+distance&&f.remaining<65
    globe.layers.enable(0)
    if(patches)patches.visible=false
    uniforms.fineRelief.value=0
    if(!proximate&&!prefetch){cache.idle(now);return}
    let horizon=1
    if(proximate){
      subpoint.copy(sep).normalize().negate().applyQuaternion(globe.quaternion.clone().invert())
      horizon=r/(r+altitude)
    }else if(prefetch){
      if(trip!==approach){
        const o=trip.destination
        ahead.fromArray(o.radial).applyQuaternion(basis(body,o.start).quaternion.invert())
        approach=trip
      }
      subpoint.copy(ahead)
      horizon=r/trip.destination.radius
    }
    if(now-lastCheck>1000||Math.abs(horizon-lastHorizon)>.006||previous.distanceToSquared(subpoint)>.0001){
      wanted=pages(subpoint,horizon-.066).slice(0,capacity)
      previous.copy(subpoint);lastHorizon=horizon;lastCheck=now
    }
    if(!cache.service(now,wanted))return
    if(!proximate||!globe.visible)return
    if(!patches){
      // Only the observable spherical cap is drawn at this tessellation.
      // A continuous common boundary and wrapped texture gutters prevent
      // cracks where two neighboring sectors have different residency.
      const grid=new T.PlaneGeometry(1,1,264,264)
      patches=new T.InstancedMesh(grid,globe.material,cols*rows)
      patches.frustumCulled=false
      scene.add(patches)
    }
    const visible=pages(subpoint,horizon-.045)
    const matrix=new T.Matrix4()
    for(const [i,key] of visible.entries())patches.setMatrixAt(i,matrix.makeTranslation(key%cols,Math.floor(key/cols),0))
    patches.count=visible.length;patches.instanceMatrix.needsUpdate=true
    patches.position.copy(globe.position);patches.scale.copy(globe.scale);patches.quaternion.copy(globe.quaternion)
    uniforms.fineRelief.value=1-T.MathUtils.smoothstep(altitude,distance*.672,distance)
    // The haze shell on Mars is a child. Skip only the base geometry.
    globe.layers.disable(0)
    patches.visible=true
  }}
}

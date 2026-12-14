import {Vector3 as V} from 'three'
import {beginSession} from './universe/session.ts'
import type {PlanetarySystem} from './universe/registry.ts'
import {irradiance,rad,type Level} from './universe/physics.ts'
export {levels,epoch,utc,au,type Level} from './universe/physics.ts'

// The flight, avionics, sky and computer bind to the same immutable choice.
// Loading a package does not switch a running ship. A preview is a new
// document with a distinct save; inactive systems have no resident renderer.
export const session=beginSession()
export const active:PlanetarySystem=session?
  (await import('./universe/registry.ts')).compileSystem(session.world):
  (await import('./universe/sol.ts')).sol
export const {bodies,center,motion,basis,helio,velocity,previousFrame,label:ephemerisLabel}=active
export const ids=bodies.map((_,i)=>i)
export const arrivalLevel=(i:number):Level=>bodies[i].preferred
export function bodyIndex(id:string){
  const i=active.index.get(id)
  if(i===undefined)throw Error('Unknown body identifier for '+active.name+'.')
  return i
}
export const spokenName=(i:number)=>['sol.sun','sol.moon'].includes(bodies[i].id)?'the '+bodies[i].name:bodies[i].name
export const frameName=active.solar?'Earth':active.binary?'Barycentre':bodies[active.root].name

export function lightSource(position:V,t:number,exclude?:number){
  let best=-1,source:number|undefined
  for(const i of active.lights){
    if(i===exclude)continue
    const flux=bodies[i].luminosity/Math.max(1,position.distanceToSquared(center(i,t)))
    if(flux>best){best=flux;source=i}
  }
  return source
}
export function fluxAt(position:V,t:number,exclude?:number){
  let sum=0
  for(const i of active.lights){
    if(i!==exclude)sum+=irradiance(bodies[i].luminosity,Math.max(bodies[i].radius,position.distanceTo(center(i,t))))
  }
  return sum
}
export function sunward(i:number,t:number){
  const p=center(i,t),star=lightSource(p,t,i)
  if(star===undefined)return new V()
  return center(star,t).sub(p).normalize()
}

// The map is painted on a unit sphere that is stretched by figure. A
// surface point transforms by figure, its normal by the inverse transpose.
// Report the highest stellar centre above this local geometric horizon.
// Atmospheric refraction, ring shadows, eclipses and terrain are separate.
export function stellarElevationSine(i:number,t:number,mapDirection:V){
  const {figure,radius}=bodies[i],q=basis(i,t).quaternion
  const site=mapDirection.clone().multiply(figure).multiplyScalar(radius).applyQuaternion(q).add(center(i,t))
  const normal=mapDirection.clone().divide(figure).normalize().applyQuaternion(q)
  let highest=-1
  for(const j of active.lights)if(i!==j)
    highest=Math.max(highest,normal.dot(center(j,t).sub(site).normalize()))
  return highest
}

export function diskAxis(i:number){
  const disk=bodies[i].source?.disk
  return new V(0,1,0).applyAxisAngle(new V(1,0,0),(disk?.tiltDeg??0)*rad)
    .applyAxisAngle(new V(0,1,0),(disk?.nodeDeg??0)*rad)
}

// A ring plane is fixed relative to the non-spinning equator.
export function planeAxis(i:number,t:number){
  const b=bodies[i]
  if(b.hole)return diskAxis(i)
  const {pole,quaternion,spinRad}=basis(i,t)
  if(!b.rings?.tiltDeg)return pole
  const line=new V(1,0,0).applyAxisAngle(new V(0,1,0),-spinRad).applyQuaternion(quaternion)
  return pole.applyAxisAngle(line,b.rings.tiltDeg*rad)
}

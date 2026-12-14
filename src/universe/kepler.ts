import {Quaternion,Vector3 as V} from 'three'
import {instant,orbitSeconds,rad,tau} from './physics.ts'
import type {Elements} from './schema.ts'

const north=new V(0,1,0)
const plusX=new V(1,0,0)
const turn=(axis:V,a:number)=>new Quaternion().setFromAxisAngle(axis,a*rad)

// M in [-π,π]. Keep the bracket around the root even at high eccentricity.
// A Newton step that would leave the bracket becomes a bisection instead.
export function eccentricAnomaly(mean:number,e:number){
  const m=mean-tau*Math.round(mean/tau)
  if(!e||!m)return m
  let lo=-Math.PI,hi=Math.PI,x=e<.8?m:Math.sign(m)*Math.PI
  for(let k=0;k<48;k++){
    const residual=x-e*Math.sin(x)-m
    if(Math.abs(residual)<2e-15)return x
    if(residual>0)hi=x
    else lo=x
    const u=x-residual/(1-e*Math.cos(x))
    x=u>lo&&u<hi?u:(lo+hi)/2
  }
  return x
}

export function kepler(o:Elements,epoch:number,mu:number){
  const period=orbitSeconds(mu,o.semiMajorKm),n=tau/period
  const start=o.epoch?instant(o.epoch):epoch
  const e=o.eccentricity??0,m0=(o.meanAnomalyDeg??0)*rad
  // Right-handed ECLIPJ2000 (X,Y,Z) to Three (X,Z,-Y).
  const rotation=turn(north,o.nodeDeg??0).multiply(turn(plusX,o.inclinationDeg??0)).multiply(turn(north,o.periapsisDeg??0))
  const a=plusX.clone().applyQuaternion(rotation).multiplyScalar(o.semiMajorKm)
  const b=new V(0,0,-1).applyQuaternion(rotation).multiplyScalar(o.semiMajorKm*Math.sqrt(1-e*e))
  function point(E:number){
    return a.clone().multiplyScalar(Math.cos(E)-e).addScaledVector(b,Math.sin(E))
  }
  function sample(t:number){
    const E=eccentricAnomaly(m0+n*((t-start)%period),e)
    const rate=n/(1-e*Math.cos(E))
    return {p:point(E),v:a.clone().multiplyScalar(-Math.sin(E)*rate).addScaledVector(b,Math.cos(E)*rate)}
  }
  return {period,point,sample}
}
export type Ellipse=ReturnType<typeof kepler>

export function spin(tiltDeg:number,meridianDeg:number,hours:number|undefined,epoch:number){
  const tilt=turn(plusX,tiltDeg)
  const pole=north.clone().applyQuaternion(tilt)
  const seconds=hours?hours*3600:0
  return (t:number)=>{
    const spinRad=meridianDeg*rad+(seconds?tau*((t-epoch)%seconds)/seconds:0)
    const quaternion=tilt.clone().multiply(new Quaternion().setFromAxisAngle(north,spinRad))
    return {quaternion,pole:pole.clone(),spinRad}
  }
}

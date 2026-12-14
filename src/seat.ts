import {Quaternion, Vector3 as V, MathUtils} from 'three'
import {gravity,type Flight} from './flight.ts'
import {angles} from './attitude.ts'

// A restrained inertial cue attached to the seat. Only the view receives
// these offsets. Steering, thrust and the flight save
// continue to use the actual vessel and its fixed pilot station.
export function seatResponse(){
  const previous=new Quaternion(),delta=new Quaternion(),inverse=new Quaternion()
  const velocity=new V(),force=new V(),turn=new V(),push=new V(),sway=new V()
  const offset=new V(),rotation=new Quaternion()
  let before=NaN,load=0
  function sample(f:Flight,attitude:Quaternion,intensity:number){
    const dt=f.t-before
    if(dt>0&&dt<.24){
      inverse.copy(attitude).invert()
      // A freely orbiting or drifting pilot feels no push from gravity.
      if(f.anchor)force.setScalar(0)
      else{
        force.subVectors(f.velocity,velocity).multiplyScalar(1/dt)
        force.sub(gravity(f.position,f.t)).applyQuaternion(inverse)
      }
      const strength=MathUtils.clamp(Math.log1p(Math.max(0,force.length()-.0001)*24)/12.6,0,1)
      force.setLength(-strength)
      push.lerp(force,1-Math.exp(-8.6*dt))
      load=MathUtils.damp(load,strength,7.35,dt)
      // The shortest rotation is continuous across a quaternion sign change.
      delta.multiplyQuaternions(inverse,previous)
      turn.set(delta.x,delta.y,delta.z).multiplyScalar((delta.w<0?-2:2)/dt).clampLength(0,1.2)
      sway.lerp(turn,1-Math.exp(-9*dt))
    }else if(dt!==0){
      push.setScalar(0);sway.setScalar(0);load=0
    }
    velocity.copy(f.velocity);previous.copy(attitude);before=f.t
    const factor=MathUtils.clamp(intensity,0,1),buzz=load*load
    const t=f.t
    offset.set(
      push.x*.0063-sway.y*.0033+.00019*buzz*Math.sin(t*53.4),
      push.y*.0051+sway.x*.0021+.00016*buzz*Math.sin(t*41.3),
      push.z*.0122+.00021*buzz*Math.sin(t*63.6)
    ).multiplyScalar(factor)
    rotation.copy(angles(
      factor*(sway.y*.0053+buzz*.00011*Math.sin(t*52.17)),
      factor*(sway.x*.0047+push.z*.0032+buzz*.00016*Math.sin(t*48.3)),
      factor*(sway.z*.0057-sway.y*.0039-push.x*.0025)
    ))
  }
  return {sample,offset,rotation,get load(){return load}}
}

import {MathUtils as M,Vector3 as V,type PerspectiveCamera,type Quaternion} from 'three'
import {angles,orientation} from '../attitude.ts'
import type {ExteriorPose} from '../pointing.ts'
import type {ImpactSample} from './event.ts'

// A single lens for the flyby and atmospheric entry. Wait until the
// core has landed before the long, slow pull out over the front.
export function optics(elapsed:number,motion:number,siteRange:number){
  const t=Math.max(0,elapsed-.24)
  const pull=1-Math.exp(-(Math.hypot(t,2.78)-2.78)/29.)
  const reach=M.clamp(1110/siteRange,.78,1.21)
  const zoom=M.lerp(.224*Math.max(.97,reach),.738*reach,pull)
  return {tangent:M.lerp(.612,zoom,motion),pull}
}

// Keep the horizon and landing site steady, with Meridian just below
// the inbound path. All manual controls remain relative to the hull.
export function frameExterior(eye:PerspectiveCamera,view:ExteriorPose,scale:number,s:ImpactSample,motion:number,mount:Quaternion=s.direction){
  const {side,origin,toWorld}=s
  const age=s.age-s.main
  const {tangent,pull}=optics(age,motion,s.siteRange)
  const wide=M.smoothstep(eye.aspect,.58,1.58)
  const portrait=1-M.smoothstep(eye.aspect,.48,1.05)
  const manual=(view.distance/105)**.69
  const shallow=1-M.smoothstep(origin.y,178,335)
  const room=1-M.smoothstep(eye.aspect,1.05,1.74)
  const margin=(.068+.13*shallow)*room*M.smootherstep(age,2,69)*motion
  const y=Math.tan(Math.atan(tangent)+(1-wide)*.19)*manual*(1+margin)
  const x=y*Math.min(eye.aspect,1.82)
  const drift=M.smootherstep(age,0,52)
  const aim=new V(0,22*drift,0).sub(origin)
  // On a tall display, compose the pass along the long diagonal so
  // the rock clears the engine instead of staying offscreen.
  const tilt=.683*portrait*(1-.71*drift)
  const bank=side*motion*(.179+tilt-.094*shallow*(1-M.smootherstep(age,0,14))-.12*pull-.053*drift)
  const offset=side*(.78+.22*wide)*motion*(.337*(1-pull)**2-.026*pull*drift)
  const height=motion*((-.274+.124*M.smootherstep(age,.6,12))*(1-pull)-.077*pull+.121*drift)
  const onScreen=new V(offset*x,height*y,-1)
  const relative=mount.clone().invert().multiply(toWorld).multiply(orientation(aim))
  eye.quaternion.copy(angles(view.az,-view.elevation)).multiply(relative)
    .multiply(angles(0,0,bank)).multiply(orientation(onScreen).invert())

  const across=.482+.118*motion*pull-(.079*(1-wide)+.013*portrait)*(1-.32*drift)
  const below=.313+motion*.241*pull+(.045*(1-wide)-.26*portrait)*(1-drift)
  const boom=M.lerp(205,66+9*room-10*portrait+115*pull+165*drift,motion)
  const distance=scale*(boom+.17*(view.distance-105))*.364/(tangent*manual)
  eye.position.set(side*x*across,y*below,1).normalize().applyQuaternion(eye.quaternion).multiplyScalar(distance)
  eye.fov=360/Math.PI*Math.atan(y)
  eye.far=Math.max(160,distance+50*scale)
}

export function frameSeat(eye:PerspectiveCamera,scale:number,age:number,motion:number){
  const lean=M.smootherstep(age,-18,-4)*(1-M.smootherstep(age,0,14))*motion
  const open=M.smootherstep(age,0,48)*motion
  // Lean toward the glass as the front approaches the sill. Keep
  // the top of the column clear of the header on the standard pass.
  eye.fov+=12.5*open-lean*7
  eye.position.z-=scale*(.063*lean+.42*open)
  eye.position.y+=scale*.042*open
  eye.rotateX(.033*lean+.024*open)
}

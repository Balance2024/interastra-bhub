import {Matrix4,Quaternion,Vector3 as V} from 'three'
import type {Orbit} from './navigation.ts'

export const obliquity=.31
export const axisRatio=1/4.06
export const angleZero=.48
// Camera-to-world transform for the small physical instrument. The horizontal
// and vertical components of an orbit vector give the position on its ellipse.
// The labeled chart is a separate rendering of the same state at larger scale.
export function dialFrame(o:Orbit){
  const radial=new V().fromArray(o.radial),tangent=new V().fromArray(o.tangent)
  const axis=radial.clone().cross(tangent).normalize()
  const x=radial.applyAxisAngle(axis,angleZero)
  const y=tangent.applyAxisAngle(axis,angleZero)
    .multiplyScalar(axisRatio).addScaledVector(axis,Math.sqrt(1-axisRatio**2))
  const z=x.clone().cross(y)
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z))
    .multiply(new Quaternion().setFromAxisAngle(new V(0,0,1),-obliquity))
}

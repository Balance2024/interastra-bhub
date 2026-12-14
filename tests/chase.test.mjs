import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V,PerspectiveCamera} from 'three'
import {chase,setExterior,sight} from '../src/pointing.ts'
import {center,bodies,epoch,ids} from '../src/system.ts'

const t=Date.UTC(2026,11,13,4,59)/1000-epoch
function projection(i,angle,aspect){
  const position=center(i,t).add(new V(1,2,-3).setLength(bodies[i].radius/Math.sin(angle)))
  const pose=chase(position,i,t)
  const q=sight(position,i,t)
  const camera=new PerspectiveCamera(55,aspect,.32,1e13)
  setExterior(camera,{...pose,distance:55},1)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  const line=center(i,t).sub(position).normalize().applyQuaternion(q.invert())
  // Sky is drawn at the camera origin. Only orientation and angular
  // radius enter the projected sightline. No close-up substitution.
  const point=line.multiplyScalar(1e6).add(camera.position).project(camera)
  return {pose,point,camera}
}
test('A distant destination remains visible above the nacelles, below the caption and to the right of the ship',()=>{
  for(const i of ids)for(const aspect of [4/3,1.6,16/9,21/9]){
    const {point,camera}=projection(i,.002,aspect)
    const craft=new V().project(camera)
    assert.ok(point.y>.255&&point.y<.76&&point.x>.1&&point.x<.67,JSON.stringify({point,i,aspect}))
    assert.ok(point.x>craft.x+.29)
  }
})
test('No exterior rig discontinuity across the transition from a small disc to a nearby horizon',()=>{
  for(const i of ids){
    let previous
    for(let step=1;step<=1350;step++){
      const {pose}=projection(i,step/1000,16/9)
      if(previous)for(const k of ['az','elevation','bank'])assert.ok(Math.abs(pose[k]-previous[k])<.0013)
      previous=pose
    }
  }
})

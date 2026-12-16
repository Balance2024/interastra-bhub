import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V,PerspectiveCamera,Quaternion,Frustum,Matrix4} from 'three'
import {angles} from '../src/attitude.ts'
import {chase,exteriorDistance,setExterior,sight} from '../src/pointing.ts'
import {center,bodies,epoch,ids} from '../src/system.ts'

const t=Date.UTC(2026,11,13,4,59)/1000-epoch
function projection(i,angle,aspect){
  const position=center(i,t).add(new V(1,2,-3).setLength(bodies[i].radius/Math.sin(angle)))
  const pose=chase(position,i,t)
  const q=sight(position,i,t)
  const camera=new PerspectiveCamera(55,aspect,.32,1e13)
  setExterior(camera,{...pose,distance:exteriorDistance},1,q)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  const line=center(i,t).sub(position).normalize().applyQuaternion(q.invert())
  // Sky is drawn at the camera origin. Only orientation and angular
  // radius enter the projected sightline. No close-up substitution.
  const point=line.multiplyScalar(1e6).add(camera.position).project(camera)
  return {pose,point,camera}
}
test('The default flight distance leaves room to turn the hull end over end',()=>{
  for(const aspect of [4/3,1.6,16/9,21/9])for(const shoulder of [0,1,1.6])for(const bank of [-.17,0,.17]){
    const camera=new PerspectiveCamera(55,aspect,.32,160)
    const view={az:.4,elevation:.2,bank,shoulder,distance:exteriorDistance,exteriorFrame:angles(.7,.1)}
    setExterior(camera,view,1,angles(1,1,1))
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    // The outer edges of the two engine bells sweep just under 19 m.
    for(const plane of frustum.planes)assert.ok(plane.distanceToPoint(new V())>19)
  }
})
test('Manual turns keep the exterior camera at the same world offset and bearing, including after a full roll',()=>{
  const camera=new PerspectiveCamera(55,1.6,.32,160)
  const initial=angles(.39,-.2,1.56)
  for(const shoulder of [0,1,1.6]){
    const view={az:-.48,elevation:.36,bank:-.07,distance:46,shoulder}
    setExterior(camera,view,1,initial)
    const offset=camera.position.clone().applyQuaternion(initial)
    const bearing=initial.clone().multiply(camera.quaternion)
    const fov=camera.fov
    view.exteriorFrame=initial.clone()
    for(const turn of [new Quaternion(),angles(.5,0),angles(0,Math.PI/2),angles(0,0,Math.PI/2),angles(0,0,Math.PI*2),angles(-2,-1.4,2.9)]){
      const ship=initial.clone().multiply(turn)
      setExterior(camera,view,1,ship)
      assert.ok(offset.distanceTo(camera.position.clone().applyQuaternion(ship))<1e-10)
      assert.ok(bearing.angleTo(ship.clone().multiply(camera.quaternion))<1e-7)
      assert.equal(camera.fov,fov)
      assert.deepEqual(view.exteriorFrame,initial)
      assert.deepEqual(ship,initial.clone().multiply(turn))
    }
  }
})
test('Exterior drag and zoom keep their own controls when the ship turns beneath the camera',()=>{
  const camera=new PerspectiveCamera(55,1.6,.32,160)
  const ship=angles(1.2,-.4,1.9)
  const view={az:.7,elevation:.12,bank:0,distance:45,shoulder:0,exteriorFrame:angles(.2,.4)}
  setExterior(camera,view,1,ship)
  const start=camera.quaternion.clone(),range=camera.position.length()
  view.az+=.8
  setExterior(camera,view,1,ship)
  assert.ok(Math.abs(start.angleTo(camera.quaternion)-.8)<1e-7)
  const dragged=camera.quaternion.clone()
  view.distance-=10
  setExterior(camera,view,1,ship)
  assert.ok(camera.position.length()<range)
  assert.ok(dragged.angleTo(camera.quaternion)<1e-7)
  assert.ok(camera.getWorldDirection(new V()).angleTo(camera.position.clone().negate())<1e-7)
})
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

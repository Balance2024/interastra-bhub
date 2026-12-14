import {Euler, Matrix4, Quaternion, Vector3 as V} from 'three'
import {active,bodies,center,basis} from './system.ts'
const terrain=active.solar?(await import('./geography.ts')).terrain:undefined
const profile=active.solar?undefined:await import('./universe/opening.ts')

export const north = new V(0,1,0)
export function orientation(forward:V,up=north){
  return new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(new V(),forward,up))
}
export const localEarth = new V(.046,-.824,-.565).normalize()
export const localSun = new V(-.704,.128,-1).normalize()
export function initialPose(t:number){
  if(profile){
    const {radial,tangent}=profile.opening(t)
    return {radial,tangent,rotation:orientation(tangent,radial),storm:new V()}
  }
  const sun=center(active.root,t).normalize()
  const frame=orientation(sun).multiply(orientation(localSun).invert())
  // Choose an initial orbital plane about the Sun-Earth line. Prefer a
  // mid-latitude ocean vista, keeping the ephemeris and axial spin untouched.
  const surface=basis(active.home,t).quaternion.clone().invert()
  const r=bodies[active.home].radius
  const camera=localEarth.clone().multiplyScalar(-r-bodies[active.home].altitude)
  const surfacePoint=(ray:V)=>{
    const a=camera.dot(ray),d=a*a-camera.lengthSq()+r*r
    return d>=0&&a<0?camera.clone().addScaledVector(ray,-a-Math.sqrt(d)).normalize():null
  }
  const cloudPoint=surfacePoint(new V(.308,.071,-1).normalize())!
  const waters:V[]=[],lights:V[]=[]
  // The pilot sees the sunward limb. A camera abeam of the bow also sees
  // the night hemisphere. Sample the genuine coastlines in both sightlines.
  const bow=angles(-2.347,-.589,.109)
  for(const x of [-.5,-.412,-.32,-.22,-.122,-.011,.123,.252]){
    for(const y of [-.301,-.251,-.179,-.108,-.041]){
      const spot=surfacePoint(new V(x,y,-1).normalize().applyQuaternion(bow))
      if(spot)lights.push(spot)
    }
  }
  for(const u of [-.65,-.522,-.354,-.191,-.088,.069,.193,.283,.351,.439,.532,.645]){
    for(const v of [-.048,.008,.058,.108,.152]){
      const spot=surfacePoint(new V(u,v,-1).normalize())
      if(spot)waters.push(spot)
    }
  }
  const rotation=new Quaternion(),storm=new V(),work=new V()
  let best=-Infinity
  for(let k=0;k<360;k++){
    const q=new Quaternion().setFromAxisAngle(sun,Math.PI*k/180).multiply(frame)
    const projected=surface.clone().multiply(q)
    const n=cloudPoint.clone().applyQuaternion(projected)
    if(Math.abs(n.y)>.62||!(terrain!(n.x,n.y,n.z)&128))continue
    let water=0,city=0
    for(const p of waters){
      const {x,y,z}=work.copy(p).applyQuaternion(projected)
      if(terrain!(x,y,z)&128)water++
    }
    for(const p of lights){
      const {x,y,z}=work.copy(p).applyQuaternion(projected)
      city+=Math.sqrt(terrain!(x,y,z)&127)
    }
    const score=city*.331+water*1.35-27*Math.abs(Math.abs(n.y)-.371)-Math.max(0,waters.length*.865-water)*1.83
    if(score>best){best=score;rotation.copy(q);storm.copy(n)}
  }
  if(!Number.isFinite(best)){rotation.copy(frame);storm.copy(cloudPoint).applyQuaternion(frame).applyQuaternion(surface)}
  const radial=localEarth.clone().negate().applyQuaternion(rotation)
  // Cross the terminator obliquely. The long dawn travels up the open
  // glazing even when the pilot watches the entire boarding pass.
  const tangent=sun.clone().projectOnPlane(radial).normalize().applyAxisAngle(radial,-1.104)
  return {radial,tangent,rotation,storm}
}
export function angles(yaw:number,pitch:number,roll=0){
  return new Quaternion().setFromEuler(new Euler(pitch,yaw,roll,'YXZ'))
}

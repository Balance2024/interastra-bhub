import * as T from 'three'
import {extent,solarDisk} from './eclipse.ts'
import type {ImpactSample} from './event.ts'

// Coefficients of the rotating Earth ellipsoid at the draw origin.
export const groundClip=`
uniform vec4 earthPlane,earthCurve;
float heightAboveGround(vec3 offset){
  float polar=dot(earthCurve.xyz,offset);
  return dot(earthPlane,vec4(offset,1.))+earthCurve.w*(dot(offset,offset)+polar*polar);
}
`

// Parallel projection of the actual cuts onto a plane facing the Sun.
// Red stores coverage and green stores the closest sunward surface.
// Mipmaps let the penumbra broaden with height above the receiver.
export const eclipse=solarDisk+`
uniform mat3 towardSun;
float eclipsed(vec3 p){
  if(age>3.||sun.y<-.09)return 0.;
  return occultation(towardSun*(p-body))*smoothstep(-.025,.056,sun.y);
}
`

export function solarMask(){
  const map=new T.WebGLRenderTarget(512,512,{format:T.RGFormat,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const right=new T.Vector3(),high=new T.Vector3()
  const frame=new T.Matrix3(),project=new T.Matrix3()
  const rotate=new T.Matrix4(),pivot=new T.Vector3()
  const plane=new T.Vector4(),curve=new T.Vector4()
  const units={value:1}
  const material=new T.ShaderMaterial({
    uniforms:{project:{value:project},pivot:{value:pivot},earthPlane:{value:plane},earthCurve:{value:curve},units},
    toneMapped:false,
    vertexShader:`
      uniform mat3 project;
      uniform vec3 pivot;
      uniform float units;
      varying vec3 relative;
      varying float depth;
      void main(){
        vec3 offset=(modelMatrix*vec4(position,1.)).xyz-pivot;
        relative=offset*units;
        vec3 p=project*offset;
        gl_Position=vec4(2.*p.xy,-2.*p.z,1.);
        depth=.5+p.z;
      }`,
    fragmentShader:`
      ${groundClip}
      varying vec3 relative;
      varying float depth;
      void main(){
        if(heightAboveGround(relative)<0.)discard;
        gl_FragColor=vec4(1.,depth,0.,1.);
      }`
  })
  let compiled=false
  function cast(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera,s:ImpactSample,origin:T.Vector3,scale:number){
    const sun=s.sunlight
    if(compiled&&(sun.y<-.09||s.age>3))return
    right.set(0,1,0)
    if(Math.abs(sun.y)>.99)right.set(1,0,0)
    right.cross(sun).normalize()
    high.crossVectors(sun,right)
    frame.set(right.x,right.y,right.z,high.x,high.y,high.z,sun.x,sun.y,sun.z)
    s.surfaceForm(s.rock,plane,curve)
    units.value=1/scale
    pivot.copy(s.rock).sub(origin).applyQuaternion(s.toWorld).multiplyScalar(scale)
    project.setFromMatrix4(rotate.makeRotationFromQuaternion(s.toLocal)).premultiply(frame)
      .multiplyScalar(1/(extent*scale))
    renderer.setRenderTarget(map)
    renderer.clear()
    scene.overrideMaterial=material
    renderer.render(scene,camera)
    scene.overrideMaterial=null
    compiled=true
  }
  return {cast,uniforms:{silhouettes:{value:map.texture},towardSun:{value:frame}},
    dispose(){map.dispose();material.dispose()}}
}

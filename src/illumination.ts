import {MathUtils as M,Vector3 as V,type Quaternion} from 'three'
import {bodies,center} from './system.ts'

// Visible fraction of an extended, uniformly bright circular light source.
// Work in solar radii so contacts remain well conditioned far from the Sun.
export function visibleDisc(separation:number,source:number,blocker:number){
  if(separation>=source+blocker)return 1
  if(separation<=Math.abs(source-blocker))return Math.max(0,1-(blocker/source)**2)
  const d=separation/source,r=blocker/source
  const a=M.clamp((d*d+1-r*r)/(2*d),-1,1)
  const b=M.clamp((d-a)/r,-1,1)
  return M.clamp(1-(Math.acos(a)+r*r*Math.acos(b)-d*Math.sqrt(1-a*a))/Math.PI,0,1)
}
export function illuminatedPhase(angle:number){
  return M.clamp((Math.sin(angle)+(Math.PI-angle)*Math.cos(angle))/Math.PI,0,1)
}
// Both source positions are in kilometres relative to the body, rotated
// into its texture frame. The intersecting cone is evaluated per fragment.
export function pairLight(i:number,t:number,inverse:Quaternion){
  const moon=center(1,t)
  const sun=center(2,t)
  const phase=i===1?illuminatedPhase(moon.angleTo(sun))*(384400/moon.length())**2:0
  const caster=i===1?moon.clone().negate():moon
  if(i===1)sun.sub(moon)
  const margin=Math.asin(bodies[2].radius/sun.length())+Math.asin((bodies[0].equator+bodies[1].radius+100)/moon.length())
  return {eclipse:sun.angleTo(caster)<margin,phase,sun:sun.applyQuaternion(inverse),caster:caster.applyQuaternion(inverse)}
}

export const pairShader=`
uniform vec3 pairSun;
uniform vec3 pairCaster;
uniform bool conjunction;
uniform float phaseLight;
float directBeam(vec3 site,float radius){
  if(!conjunction)return 1.;
  vec3 sunAxis=pairSun-site,nearAxis=pairCaster-site;
  float lightAngle=695700./length(sunAxis);
  // For sub-degree arcs the chord length is stable even at totality.
  float d=length(normalize(sunAxis)-normalize(nearAxis))/lightAngle;
  float r=radius/length(nearAxis)/lightAngle;
  if(d>=1.+r)return 1.;
  if(d<=abs(1.-r))return max(0.,1.-r*r);
  float a=clamp((d*d+1.-r*r)/max(.000001,2.*d),-1.,1.);
  float b=clamp((d-a)/r,-1.,1.);
  float loss=acos(a)+r*r*acos(b)-d*sqrt(max(0.,1.-a*a));
  return clamp(1.-loss*.318309886,0.,1.);
}
`

// Screen-space exposure is compressed for the cabin and hull. At 1 AU the
// key is unfiltered. Closer in the glass filter cuts the maximum and beyond
// Earth an adapted exposure preserves the contrast of the outer planets.
export function directLight(distanceAU:number){
  const inverse=1/Math.max(.0001,distanceAU*distanceAU)
  return inverse>=1?1+.21*(1-1/inverse):Math.pow(inverse,.235)
}

// The on-board shadow uses the very same three incidence channels as
// ringIce(). Integrate a finite solar disc to avoid flashing narrow gaps
// on a fast crossing. No texture readback from the GPU is required.
const disc=Array.from({length:64},(_,i)=>{
  const r=Math.sqrt((i+.5)/64),az=2.39996323*i
  return [Math.cos(az)*r,Math.sin(az)*r]
})
export function ringScreen(eye:V,source:V,angular:number,data:Uint8ClampedArray){
  const n=data.length/4
  if(!n||eye.length()>4e6)return 1
  const d=eye.dot(source)
  if(d>0||eye.clone().addScaledVector(source,-d).length()>142600+angular*eye.length())return 1
  const u=new V(Math.abs(source.y)<.998?0:1,Math.abs(source.y)<.998?1:0,0).cross(source).setLength(angular)
  const v=source.clone().cross(u)
  let sum=0
  for(const [x,y] of disc){
    const h=source.y+x*u.y+y*v.y
    if(h===0)continue
    const t=-eye.y/h
    if(t<=0)continue
    const km=Math.hypot(eye.x+t*(source.x+x*u.x+y*v.x),eye.z+t*(source.z+x*u.z+y*v.z))
    if(km<72000||km>=142500)continue
    const a=4*Math.min(n-1,Math.floor(n*(km-72000)/70500))
    const k=Math.abs(h)
    const normal=M.lerp(data[a],data[a+1],M.clamp((1-k)*1.51515,0,1))
    sum+=M.lerp(normal,data[a+2],M.clamp((.34-k)*3.876,0,1))
  }
  return 1-sum/(255*disc.length)
}

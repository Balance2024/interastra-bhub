import {Matrix3,Matrix4,Quaternion,Vector3 as V} from 'three'
import {active,au,basis,bodies,center,motion} from './system.ts'
import type {Flight} from './flight.ts'

// The navball shows a hemisphere through the bow. Right and up always
// mean the ship's right and up, even when the pilot turns their head.
// Match the reference used by assisted flight at the local capture boundary.
export function manualReference(f:Flight,i=f.nearest){
  const up=f.position.clone().sub(center(i,f.t))
  // A validated parking level can round a few centimetres outside the
  // computed limit. Its anchor still defines the observer's local frame.
  const range=up.length(),local=f.anchor?.body===i||range<=bodies[i].captureRadius
  const velocity=f.velocity.clone()
  let north:V
  if(local){
    up.normalize()
    const axis=basis(i,f.t)
    north=axis.pole.projectOnPlane(up)
    if(north.lengthSq()<1e-10)north=new V(1,0,0).applyQuaternion(axis.quaternion).projectOnPlane(up)
    north.normalize()
    velocity.sub(motion(i,f.t))
  }else{
    up.set(0,1,0)
    north=new V(1,0,0)
  }
  const east=north.clone().cross(up).normalize()
  const solarDistance=active.solar?f.position.distanceTo(center(active.root,f.t))/au:f.position.length()/au
  return {local,north,east,up,velocity,solarDistance}
}
export function dialAttitude(ref:ReturnType<typeof manualReference>,attitude:Quaternion){
  const {east:x,up:y,north:z,velocity}=ref
  const rotation=new Matrix3().set(x.x,x.y,x.z,y.x,y.y,y.z,z.x,z.y,z.z)
    .multiply(new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(attitude)))
  const travel=velocity.clone().applyQuaternion(attitude.clone().invert())
  if(travel.length()<.0005)travel.setScalar(0)
  else travel.normalize()
  return {rotation,travel}
}

export const attitudeShader=`
uniform bool manual;
uniform mat3 attitude;
uniform vec3 travel;
float travelCue(vec2 q,float aft){
  float ring=line(length(q)-17.,2.7);
  float arms=line(q.y,2.4)*step(17.,abs(q.x))*step(abs(q.x),35.);
  float tail=line(q.x,2.4)*step(17.,q.y)*step(q.y,35.);
  float crossbar=line(abs(q.x)-abs(q.y),2.5)*step(length(q),18.);
  return max(max(arms,tail),max(ring,crossbar*aft));
}
vec3 ball(vec3 base,vec2 p,float radius,float a){
  // Orthographic attitude sphere, in local east, altitude and north.
  const float R=185.;
  vec2 uv=p/R;
  vec3 forward=vec3(uv,-sqrt(max(0.,1.-dot(uv,uv))));
  vec3 ref=attitude*forward;
  float lat=asin(clamp(ref.y,-1.,1.));
  float lon=atan(ref.x,ref.z);
  float edge=1.-smoothstep(.82,1.,radius/R);
  float parallels=line(sin(lat*6.)*30.,1.03);
  float meridians=line(sin(lon*6.)*30.,1.03)*smoothstep(.02,.51,length(ref.xz));
  float horizon=line(ref.y*R,2.75);
  vec3 blue=vec3(.138,.351,.503),ochre=vec3(.517,.282,.143);
  vec3 c=mix(ochre,blue,smoothstep(-.01,.01,ref.y))*(.75-.34*forward.z);
  c+=vec3(.127,.147,.168)*max(meridians,parallels)*edge;
  c+=vec3(.645,.65,.63)*horizon;
  // The axial tick points at local north or ecliptic longitude zero.
  c+=vec3(.38,.415,.38)*line(ref.x*R,2.25)*step(0.,ref.z)*edge;
  c+=vec3(.02,.056,.08)*exp(-abs(radius-R)*.055);
  c=mix(base,c,1.-smoothstep(R-1.,R+1.,radius));
  c+=vec3(.459,.56,.627)*line(radius-R-6.,1.44);
  float ticks=line(sin(12.*a)*15.,2.45)*line(radius-205.,8.);
  c+=vec3(.624,.648,.635)*ticks;
  // Fixed miniature wings mark the bow. The amber circle indicates
  // velocity. When moving aft, a crossed circle marks the opposite vector.
  float tips=line(p.y,3.9)*step(38.,abs(p.x))*step(abs(p.x),87.);
  float chevron=line(p.y+.63*abs(p.x),3.2)*step(abs(p.x),28.);
  float wings=max(tips,chevron);
  c=mix(c,vec3(.986,.964,.876),wings);
  vec2 tip=travel.xy*R;
  float cue=travelCue(p-tip,0.)*smoothstep(-.04,.07,-travel.z);
  float reverse=travelCue(p+tip,1.)*smoothstep(-.04,.07,travel.z);
  c=mix(c,vec3(1.27,.724,.206),max(cue,reverse)*step(.5,length(travel)));
  return c;
}
`

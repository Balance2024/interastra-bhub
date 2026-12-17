import {Matrix3,Matrix4,Quaternion,Vector3 as V,Vector4,MathUtils as M} from 'three'
import {orientation,angles} from '../attitude.ts'
import {active,basis,bodies,center} from '../system.ts'
import {stateInOrbit,type Orbit} from '../navigation.ts'
import type {Flight} from '../flight.ts'
import {leadingPoint,radius,touchdown,type Section} from './fracture.ts'

// Fictional encounter, not an ephemeris entry. All distances are in km.
// Epoch is the first point of contact between a tumbling piece and Earth.
export {radius}
export const lead=43
export const upperAir=165
export const aftermath=68

// Radius of the air front, measured as a chord in the weather frame.
// A decelerating visual model, independent of the slower debris curtain.
export function waveRadius(age:number){
  const t=Math.max(0,age)
  return 23.7*t*(1+.043*t)**-.55
}

export function canWatch(f:Flight){
  return active.solar&&!!f.anchor&&f.anchor.body===active.home&&!f.trip&&
    f.anchor.radius-bodies[active.home].radius<=1000
}
export function phase(t:number,height:number){
  if(t< -5.46&&height>upperAir)return 'Approach'
  if(t< -5.46)return 'Entry'
  if(t<0)return 'Breakup'
  if(t<4)return 'Contact'
  if(t<21)return 'Vapor plume'
  if(t<44)return 'Ejecta'
  return 'Aftermath'
}
export function timecode(t:number){
  const n=Math.ceil(Math.max(0,-t))+Math.floor(Math.max(0,t))
  return 'T'+(t<0?'−':'+')+String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
}

// Find an oblique view of the near hemisphere from the pilot's actual
// orbit. Favour cross-track sites so the flight carries us around the
// plume. Keep the sun out of the direct line of sight at contact.
export function encounter(orbit:Orbit,start:number,pieces:Section[]){
  const earth=bodies[orbit.body]
  // Higher observers need more time between the flyby and contact.
  // Keep a single physical clock through the atmosphere.
  const altitude=orbit.radius-earth.radius
  const extra=Math.max(0,altitude-450)
  const runIn=lead+Math.round(extra/18.5)
  const high=M.smoothstep(extra,0,550)
  const epoch=start+runIn
  const {position,velocity}=stateInOrbit(orbit,epoch)
  const sun=center(active.root,epoch).normalize()
  const straight=position.clone().normalize()
  const cross=velocity.clone().cross(straight).normalize()
  const axis=basis(orbit.body,epoch).quaternion
  const toEarth=axis.clone().invert()
  // Place the fictional strike just aft of the beam. As the ship
  // advances, even the low pass gains room to see the near edge of
  // the expanding front. The orbit, phase and altitude stay untouched.
  const along=velocity.clone().normalize()
  // A more distant site keeps the limb in the shot as altitude grows.
  const arc=(834+166*M.smoothstep(altitude,250,450)+.80*extra)/earth.radius
  let best=-Infinity
  const normal=new V()
  for(const sign of [-1,1]){
    for(let k=-6;k<=6;k++){
      const side=cross.clone().multiplyScalar(sign).applyAxisAngle(straight,k*.075)
      if(side.dot(along)>-.28)continue
      const n=straight.clone().multiplyScalar(Math.cos(arc)).addScaledVector(side,Math.sin(arc))
      const forward=side.clone().multiplyScalar(earth.radius*arc).addScaledVector(straight,-altitude).normalize()
      const glint=sun.dot(forward)
      const score=1.8*n.dot(sun)-.48*Math.abs(glint-.16)-1.8*M.smoothstep(glint,.68,.95)-.003*k*k
      if(score>best){normal.copy(n);best=score}
    }
  }
  const radial=normal.clone().applyQuaternion(toEarth)
  const site=radial.clone().multiplyScalar(earth.radius/radial.clone().divide(earth.figure).length())
  const up=site.clone().divide(earth.figure).divide(earth.figure).normalize()
  const toward=position.clone().applyQuaternion(toEarth).sub(site).projectOnPlane(up).normalize()
  const right=up.clone().cross(toward)
  const local=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right,up,toward))
  const atContact=axis.clone().multiply(local)
  const crossSpeed=velocity.dot(right.clone().applyQuaternion(axis))
  const side=Math.sign(crossSpeed)||1
  const impactAt=site.clone().applyQuaternion(axis)
  // Fix the miss distance at the pass, independently of the range
  // to the strike. In the encounter frame the reference observer is
  // still travelling at orbital velocity. The lateral vector must be
  // perpendicular to the rock's motion relative to that observer.
  const passAt=start+2.76+1.16*high
  const span=epoch-passAt
  const observer=stateInOrbit(orbit,passAt)
  const inv=atContact.clone().invert()
  const slope=observer.position.sub(impactAt).applyQuaternion(inv)
  const drift=observer.velocity.applyQuaternion(inv)
  const closing=slope.clone().negate().addScaledVector(drift,-span)
  const passing=new V(-side*16.45,-2.65,0).applyQuaternion(orientation(closing))
  const approach=slope.add(passing)
  const gravity=earth.mu/site.lengthSq()
  const lift=normal.clone().applyQuaternion(inv).multiplyScalar(-.5*gravity*span*span)
  const inbound=lift.clone().sub(approach).multiplyScalar(1/span)
  // The leading point depends on the incoming angle, which itself
  // depends on the point of contact. Iterate to sub-metre agreement.
  const contact=new V()
  for(let i=0;i<8;i++){
    const tip=leadingPoint(pieces,side,inbound).negate()
    const shift=tip.distanceToSquared(contact)
    contact.copy(tip)
    inbound.copy(contact).add(lift).sub(approach).multiplyScalar(1/span)
    if(shift<1e-16)break
  }
  const speed=Math.round(inbound.length()*10)/10
  const strike=site.clone().applyQuaternion(axis).add(contact.clone().applyQuaternion(atContact))
  const incoming=inbound.clone().applyQuaternion(atContact)
  const earthCentre=site.clone().negate().applyQuaternion(local.clone().invert())
  const pole=new V(0,1,0).applyQuaternion(local.clone().invert())
  // Signed implicit ellipsoid, expanded around the tangent point to
  // avoid subtracting two nearly equal squared planet radii.
  const bulge=(earth.figure.x/earth.figure.y)**2-1
  const scale=-2*(earthCentre.y+bulge*pole.y*earthCentre.dot(pole))
  function surface(p:V){
    const lat=p.dot(pole)
    return (p.lengthSq()-2*p.dot(earthCentre)+bulge*lat*(lat-2*earthCentre.dot(pole)))/scale
  }
  // A daylight study uses one distant light for the scene, anchored
  // in inertial space. The observer and the Earth continue on their orbit.
  // As the sight line steepens, keep the ship's eclipse and send
  // the shadow obliquely across the visible day side.
  const daySun=orbit.pass==='aurora'?undefined:new V(-side*M.lerp(.57,.425,high),M.lerp(.31,.318,high),.8)
    .normalize().applyQuaternion(atContact)
  const origin=new V(),rock=new V(),toWorld=new Quaternion(),toLocal=new Quaternion()
  // The renderers work with small world-space offsets v around a
  // fragment or the incoming body. Expand surface(p + size*v) / size
  // exactly there. This keeps the clip at the same height for a
  // compressed shard and for its independently projected shadow.
  const gradient=new V(),polar=new V()
  function surfaceForm(p:V,plane:Vector4,curve:Vector4,size=1){
    gradient.copy(p).sub(earthCentre)
    gradient.addScaledVector(pole,bulge*gradient.dot(pole)).multiplyScalar(2/scale).applyQuaternion(toWorld)
    polar.copy(pole).applyQuaternion(toWorld).multiplyScalar(Math.sqrt(bulge))
    plane.set(gradient.x,gradient.y,gradient.z,surface(p)/size)
    curve.set(polar.x,polar.y,polar.z,size/scale)
  }
  const focus=new V(),sunlight=new V(),direction=new Quaternion(),source=new V(),emitter=new V()
  // World weather and the close effects share a single expanding front.
  // Use the scaled ellipsoid in both frames, including at high latitudes.
  const wave=new Vector4(),cloudWave=new Vector4(),waveCentre=new V()
  const downrange=new V(inbound.x,0,inbound.z).normalize().applyQuaternion(local)
  const earthToSite=local.clone().invert()
  const cloudTrack=downrange.clone().divide(earth.figure).normalize()
  const waveTrack=cloudTrack.clone().applyQuaternion(earthToSite)
  const weatherFrame=new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(local))
  // Evaluate the same incoming trajectory at arbitrary offsets to find
  // each detached mass's contact, including Earth's rotation under it.
  function path(age:number,out:V){
    const spin=basis(orbit.body,epoch+age).quaternion
    return out.copy(strike).addScaledVector(incoming,age).addScaledVector(normal,-.5*gravity*age*age)
      .applyQuaternion(spin.invert()).sub(site).applyQuaternion(local.clone().invert())
  }
  // Keep T+0 at the first physical touch. Render the excavation in a
  // parallel frame centred on the largest section's own landing point.
  // The inertial trajectory stays put. Solve once per showing and use
  // this same contact table for the meshes, light, plume and sound.
  const track={inbound,side,path,surface}
  const sites=pieces.map(piece=>touchdown(piece,track))
  const crater=new V().copy(sites[0])
  for(const point of sites)point.set(point.x-crater.x,point.y-crater.y,point.z-crater.z,point.w)
  contact.sub(crater)
  earthCentre.sub(crater)
  site.add(crater.applyQuaternion(local))
  const main=sites[0].w
  const siteRange=position.distanceTo(site.clone().applyQuaternion(axis))
  const entryEnd=path(main,new V())
  const offset=new V()
  const sample={
    epoch,site,side,origin,rock,toWorld,toLocal,focus,sunlight,daySun,direction,inbound,earthCentre,pole,source,path,contact,surface,surfaceForm,
    sites,main,entryEnd,siteRange,emitter,wave,cloudWave,waveTrack,cloudTrack,weatherFrame,
    runIn,age:-runIn,diameter:radius*2,speed,transmission:1,altitude:0,flash:0,entry:0,phase:'',time:''
  }
  function update(t:number,observer:V,motion:number){
    const age=sample.age=t-epoch
    const spin=basis(orbit.body,t).quaternion
    toWorld.copy(spin).multiply(local)
    toLocal.copy(toWorld).invert()
    focus.copy(site).applyQuaternion(spin)
    origin.copy(observer).sub(focus).applyQuaternion(toLocal)
    const a=Math.min(age,9)
    rock.copy(strike).addScaledVector(incoming,a)
      .addScaledVector(normal,-.5*gravity*a*a).sub(focus).applyQuaternion(toLocal)
    sunlight.copy(daySun??sun).applyQuaternion(toLocal)
    // The same alignment can briefly eclipse the ship before the
    // rock enters the glass. Use its equivalent disc for the hull key.
    // Allow half an exposure at flyby speed as the limb sweeps past.
    offset.subVectors(rock,origin)
    const depth=offset.dot(sunlight)
    const edge=Math.max(0,depth)*.00465+.24
    const separation=offset.addScaledVector(sunlight,-depth).length()
    sample.transmission=depth>0?M.smoothstep(separation,radius-edge,radius+edge):1
    // Convert the quadratic height proxy to a distance. The ellipsoid
    // test itself stays exact for contact and clipping.
    const gap=surface(rock)-surface(contact)
    sample.altitude=2*gap/(1+Math.sqrt(1+2*gap/earth.radius))
    const elapsed=age-main
    const air=1-M.smoothstep(sample.altitude,18,upperAir)
    sample.entry=(air*(1.85-.85*air))*(1-M.smoothstep(elapsed,-.26,.66))
    sample.flash=M.smoothstep(elapsed,.24,.76)*Math.exp(-Math.max(0,elapsed-.76)*2.1)
    // Follow the heating of the air below the head, then the light
    // rising out of the crater. Share the source with the hull, local
    // vapour, lens and global weather in its 6371 km spherical frame.
    emitter.copy(rock).multiplyScalar(1-M.smootherstep(elapsed,-1.22,0))
    if(elapsed>0){
      const t=elapsed,h=(1-Math.exp(-2*t))*(radius+6.4*t*(1+.054*t)**-.76)
      emitter.set(inbound.x*.069*t,h,inbound.z*.069*t)
    }
    source.copy(emitter).applyQuaternion(local).add(site).divide(earth.figure).multiplyScalar(6371/earth.radius)
    const r=waveRadius(elapsed)
    waveCentre.copy(site).addScaledVector(downrange,.065*r).divide(earth.figure).setLength(6371)
    cloudWave.set(waveCentre.x,waveCentre.y,waveCentre.z,r)
    waveCentre.applyQuaternion(earthToSite)
    wave.set(waveCentre.x,waveCentre.y,waveCentre.z,r)
    sample.phase=phase(age,sample.altitude)
    sample.time=timecode(age)
    // Keep the impact low in the glass to leave space for vertical
    // expansion. The exterior boom is aimed a little higher than the bow.
    const look=new V(0,74*M.smoothstep(age,0,67),0)
    const open=M.smootherstep(age,0,21)
    look.sub(origin).normalize()
    const pitch=.132-.007*M.smoothstep(age,5,50)
    const yaw=-side*.156*(1-open)
    direction.copy(toWorld).multiply(orientation(look)).multiply(angles(yaw,-pitch,side*motion*.028))
    return sample
  }
  return {epoch,update}
}
export type ImpactSample=ReturnType<ReturnType<typeof encounter>['update']>

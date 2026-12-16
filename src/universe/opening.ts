import {Vector3 as V} from 'three'
import {active,bodies,planeAxis,basis,sunward} from '../system.ts'
import {geology,circulation} from '../surfaces/fields.ts'
import {parameters} from '../surfaces/parameters.ts'

// Select a daylight sightline from a bounded set of physically equivalent
// initial planes. This never changes weather, spin, epoch or surface data.
// The sampler evaluates a few points of the author’s own field. Texture
// generation stays in the surface workers.
function coast(i:number,t:number,light:V,east:V,r:number){
  const b=bodies[i],p=parameters(b.source!)
  if(!p.wet||p.height||p.albedo||r>1.7*b.radius||light.lengthSq()===0)return
  const shape=geology(p),sky=p.clouds&&!p.cloudMap?circulation(p):undefined
  const data={elevation:0,roughness:0,pigment:0,weather:0,veil:0}
  // A coarse quantile is sufficient for selecting the view. The full,
  // equal-area survey in the generator determines the actual coastline.
  const samples=new Float32Array(384)
  for(let k=0;k<samples.length;k++){
    const y=(k+.5)*2/samples.length-1,w=Math.sqrt(1-y*y),a=2.39996322973*k
    shape(w*Math.cos(a),y,w*Math.sin(a),data)
    samples[k]=data.elevation
  }
  const level=p.seaLevel??samples.sort()[Math.min(samples.length-1,Math.floor(p.ocean*samples.length))]
  const inv=basis(i,t).quaternion.invert(),n=new V()
  const limit=Math.acos(b.radius/r)
  const angle=Math.PI/2+.055
  const wind=2*Math.PI*(t%(p.cloudPeriod*3600))/(p.cloudPeriod*3600)
  const spin=new V(0,1,0)
  let best=-Infinity
  const radial=new V(),tangent=new V()
  for(let k=0;k<64;k++){
    const across=east.clone().applyAxisAngle(light,2*Math.PI*k/64)
    const up=across.multiplyScalar(Math.sin(angle)).addScaledVector(light,-Math.cos(angle))
    const along=light.clone().projectOnPlane(up).normalize().applyAxisAngle(up,-.55)
    const side=along.clone().cross(up)
    let water=0,clouds=0,near=0
    for(const x of [-.94,-.63,-.28,0,.4,.79]){
      for(const y of [.09,.24,.46,.72]){
        n.copy(up).addScaledVector(along,y*limit).addScaledVector(side,x*limit*(.22+.64*y)).normalize().applyQuaternion(inv)
        shape(n.x,n.y,n.z,data)
        if(data.elevation<level)water++
        if(Math.abs(data.elevation-level)<.018)near++
        if(sky){
          n.applyAxisAngle(spin,-wind)
          sky(n.x,n.y,n.z,data)
          if(data.weather>.445+.392*(.5-p.clouds))clouds++
        }
      }
    }
    const merit=-1.3*Math.abs(water-19)-.72*Math.abs(clouds-6)+.43*near-4*Math.abs(up.y)
    if(merit>best){best=merit;radial.copy(up);tangent.copy(along)}
  }
  return {radial,tangent}
}

export function opening(t:number,i=active.home,radius?:number){
  const b=bodies[i],pole=planeAxis(i,t)
  const light=sunward(i,t)
  const east=pole.clone().cross(light)
  if(east.lengthSq()<1e-6)east.crossVectors(pole,Math.abs(pole.x)<.9?new V(1,0,0):new V(0,1,0))
  east.normalize()
  const water=coast(i,t,light,east,radius??b.radius+b.heights[active.source!.entry.level??b.preferred])
  if(water)return water
  // The diffuse Gaia panorama is still visible far from Hipparcos's
  // neighbourhood. Choose an orbit looking through its richer lanes.
  if(b.hole){
    const radial=new V(.29,.586,-.756).projectOnPlane(pole)
    if(radial.lengthSq()<1e-6)radial.copy(east)
    radial.normalize().addScaledVector(pole,.163).normalize()
    return {radial,tangent:pole.clone().cross(radial).normalize()}
  }
  const radial=
    b.rings?east.multiplyScalar(.71).addScaledVector(light,.65).addScaledVector(pole,pole.dot(light)>=0?.44:-.44).normalize():
    east.multiplyScalar(.9).addScaledVector(light,.44).normalize()
  const tangent=pole.clone().cross(radial).normalize()
  if(!b.rings&&!b.hole&&light.lengthSq())tangent.copy(light).projectOnPlane(radial).normalize().applyAxisAngle(radial,-.63)
  return {radial,tangent}
}

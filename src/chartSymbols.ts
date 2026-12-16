import * as T from 'three'
import {active,basis,bodies,bodyIndex,diskAxis} from './system.ts'
import {identifierSeed,random} from './surfaces/parameters.ts'
import {ringProfile} from './surfaces/rings.ts'
import type {ChartLens} from './chartLens.ts'

// A thin, prefiltered strip is sufficient on both instruments. The
// physical renderer owns its own detailed material. A black-hole symbol
// depicts a shadow contour and a schematic disk, never a solid surface.
const ribbons=new WeakMap<typeof bodies[number],ReturnType<typeof makeRibbon>>()
function makeRibbon(i:number){
  const b=bodies[i],r=b.rings,d=b.source?.disk
  if(b.slot!==undefined||(!r&&!d))return
  const color=new T.Color(r?.color??d!.color).convertLinearToSRGB()
  const inner=r?r.innerKm/b.radius:1.09
  const outer=r?r.outerKm/b.radius:1.74
  const width=1024
  const seed=b.source?.seed??identifierSeed(b.source?.id??b.id)
  const radial=r?ringProfile(r,seed,width).data:new Uint8Array(width*4)
  if(d)for(let j=0;j<width;j++){
    const u=(j+.5)/width
    const emission=Math.round(232*Math.exp(-u*2.2))
    radial.set([emission,emission,243,128],j*4)
  }
  const map=new T.DataTexture(radial,width,1)
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter
  map.generateMipmaps=true;map.needsUpdate=true
  const rotation=new T.Euler(0,0,0,'YXZ')
  if(d){
    const normal=diskAxis(i).applyQuaternion(basis(i,0).quaternion.invert())
    rotation.setFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),normal))
  }
  const tilt=T.MathUtils.degToRad(r?.tiltDeg??0)
  function orient(spin:number){
    if(d)return rotation
    rotation.x=tilt-Math.PI/2
    rotation.y=-spin
    return rotation
  }
  return {inner,outer,color,map,orient}
}
export function ribbon(i:number){
  const body=bodies[i]
  if(!ribbons.has(body))ribbons.set(body,makeRibbon(i))
  return ribbons.get(body)
}
export function chartRings(i:number,parent:T.Mesh){
  const strip=ribbon(i)
  if(!strip)return
  const {inner,outer,color,map}=strip
  const mesh=new T.Mesh(new T.RingGeometry(inner,outer,192),new T.ShaderMaterial({
    uniforms:{tint:{value:color},profile:{value:map},bounds:{value:new T.Vector2(inner,outer)}},
    transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true,
    vertexShader:`
      varying vec2 xy;
      varying vec3 eye;
      void main(){
        xy=position.xy;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        eye=(mv.xyz*mat3(modelViewMatrix));
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec2 xy;
      varying vec3 eye;
      uniform vec2 bounds;
      uniform sampler2D profile;
      uniform vec3 tint;
      void main(){
        float u=(length(xy)-bounds.x)/(bounds.y-bounds.x);
        vec4 p=texture2D(profile,vec2(u,.5));
        float a=mix(p.r,p.g,clamp((1./max(.14,abs(normalize(eye).z))-1.)/6.14,0.,1.));
        gl_FragColor=vec4(tint*(.49+.88*p.b),a);
      }`
  }))
  parent.add(mesh)
  return (spin:number)=>mesh.quaternion.setFromEuler(strip.orient(spin))
}

// Indicate the extent of a diffuse belt in its own orbital plane. These
// are samples of the annulus, not named objects or navigation targets.
export function chartBelts(view:ChartLens){
  const belts=[]
  for(const band of active.source?.belts??[]){
    const parent=band.parent==='@binary'?undefined:bodyIndex(active.id+'.'+band.parent)
    if(parent===undefined?view.focus!==undefined:!view.included.has(parent))continue
    const inner=view.radiusAt(parent,band.innerKm),outer=view.radiusAt(parent,band.outerKm)
    if(outer-inner<.005)continue
    const rng=random(band.seed)
    const transform=new T.Euler(T.MathUtils.degToRad(band.inclinationDeg??0),T.MathUtils.degToRad(band.nodeDeg??0),0,'YXZ')
    const points=Array.from({length:Math.min(1100,band.count)},()=>{
      const radius=T.MathUtils.lerp(inner,outer,rng()),angle=rng()*2*Math.PI
      return new T.Vector3(radius*Math.cos(angle),radius*.04*(rng()+rng()-1),-radius*Math.sin(angle)).applyEuler(transform)
    })
    const geometry=new T.BufferGeometry().setFromPoints(points)
    const material=new T.PointsMaterial({size:1.2,color:band.color,sizeAttenuation:false,depthWrite:false,opacity:.24,transparent:true})
    const dust=new T.Points(geometry,material)
    dust.userData={parent,belt:true}
    belts.push(dust)
  }
  return belts
}

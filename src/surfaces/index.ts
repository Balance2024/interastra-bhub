import * as T from 'three'
import type {CelestialBody} from '../universe/schema.ts'
import {rad,reliefKm,tau} from '../universe/physics.ts'
import {cache} from './cache.ts'
import {globeVS} from './common.ts'
import {shadowUniforms,stageShadows,type ShadowCone} from './occultation.ts'
import {haloFS,haloVS} from './air.ts'
import {cloudLayer} from './cloudLayer.ts'
import {giantFS,starFS} from './fluids.ts'
import {filteredSpectrum} from './magnetism.ts'
import {prominences} from './prominences.ts'
import {rockFS} from './rock.ts'
import {ringProfile,ringVS,ringFS,thicknessKm} from './rings.ts'
import {random,rgb} from './parameters.ts'

export type SurfaceFrame={
  t:number
  position:T.Vector3
  orientation:T.Quaternion
  spinRad:number
  radius:number
  angular:number
  figure:T.Vector3
  lights:{direction:T.Vector3,color:T.Color,irradiance:number,shadow?:ShadowCone}[]
  preload:boolean
  camera:T.PerspectiveCamera
  height:number
  cloudSamples?:number
}

const V=T.Vector3
const X=new V(1,0,0),Y=new V(0,1,0)

// Position only. Share one mesh per resolution across all bodies, with shared
// vertices across the seam and single vertices at the two geographic poles.
function globeGeometry(width:number){
  const rings=(width>>1)-1
  const n=width*rings+2
  const points=new Float32Array(3*n)
  const indices=n>65535?new Uint32Array(6*width*rings):new Uint16Array(6*width*rings)
  let j=0
  points[1]=1
  points[3*n-2]=-1
  const ca=new Float64Array(width),sa=ca.slice()
  for(let i=0;i<width;i++){
    const angle=tau*i/width
    ca[i]=Math.cos(angle);sa[i]=-Math.sin(angle)
  }
  for(let y=0;y<rings;y++){
    const theta=(y+1)*tau/width,s=Math.sin(theta),h=Math.cos(theta)
    for(let i=0;i<width;i++){
      const a=1+y*width+i,b=i===width-1?a+1-width:a+1
      points[3*a]=ca[i]*s;points[3*a+1]=h;points[3*a+2]=sa[i]*s
      indices[j++]=y===0?0:a-width;indices[j++]=a;indices[j++]=b
      if(y===rings-1){
        indices[j++]=a;indices[j++]=n-1;indices[j++]=b
      }else{
        indices[j++]=a;indices[j++]=b+width;indices[j++]=b
      }
    }
  }
  const mesh=new T.BufferGeometry()
  mesh.setAttribute('position',new T.BufferAttribute(points,3))
  mesh.setIndex(new T.BufferAttribute(indices,1))
  // The vertex program grows the body to fit the supplied figure and relief.
  mesh.boundingSphere=new T.Sphere(new V(),1.42)
  return mesh
}

function strip(b:CelestialBody,seed:number){
  const {data,width}=b.rings?ringProfile(b.rings,seed):{data:new Uint8Array(4),width:1}
  const t=new T.DataTexture(data,width,1)
  t.minFilter=T.LinearMipmapLinearFilter
  t.magFilter=T.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true
  return t
}

export function createSurfaces(scene:T.Scene,definitions:CelestialBody[],files:Map<string,ArrayBuffer>){
  const store=cache(definitions,files),sky=cloudLayer()
  const geometries=new Map<number,T.BufferGeometry>()
  function sphere(width:number){
    if(!geometries.has(width))geometries.set(width,globeGeometry(width))
    return geometries.get(width)!
  }
  const layers=store.entries.map(({params:p,uniforms},i)=>{
    const b=definitions[i]
    if(b.type==='black-hole')return
    const r=b.rings,radius=b.radiusKm!
    const rng=random(p.seed^0xc162be9a)
    const top=p.clouds>0?Math.min(.009,.15*p.airHeight):0
    const spectrum=p.star?filteredSpectrum(p.ground):null
    const u={
      ...uniforms,...shadowUniforms(),
      ...(spectrum?{
        laneColor:{value:new V(...spectrum.lane)},grainColor:{value:new V(...spectrum.granule)},hotColor:{value:new V(...spectrum.hot)}
      }:{}),
      eye:{value:new V()},figure:{value:new V(1,1,1)},relief:{value:reliefKm(b)/radius},
      seed:{value:new V(rng(),rng(),rng())},scale:{value:p.scale},detailScale:{value:Math.sqrt(p.scale)},
      ground:{value:new V(...p.ground)},highland:{value:new V(...p.highland)},accent:{value:new V(...p.accent)},
      oceanColor:{value:new V(...p.water)},iceColor:{value:new V(...p.iceTint)},iceCoverage:{value:p.ice},
      craters:{value:p.craters},ejecta:{value:p.ejecta},mountains:{value:p.mountains},reflectivity:{value:p.reflectivity},lava:{value:Number(p.lava>0)},
      airHeight:{value:p.airHeight},airTint:{value:new V(...p.air)},sunsetTint:{value:new V(...p.sunset)},
      density:{value:p.density},haze:{value:p.haze},cloudTop:{value:top},cloudSteps:{value:8},
      cloudLight:{value:null},cloudShadows:{value:null},cloudPixel:{value:new T.Vector2()},cloudRatio:{value:1},
      cloudCover:{value:null},cloudTexel:{value:new T.Vector2()},
      wind:{value:new Float32Array(4)},sourceDirection:{value:[new V(),new V()]},sourceColor:{value:[new V(),new V()]},
      suns:{value:0},storms:{value:p.storms},bands:{value:p.bands},phase:{value:0},
      iceGiant:{value:Number(p.icy)},angular:{value:0},
      ringAxis:{value:new V()},ringBand:{value:r?new T.Vector2(r.innerKm/radius,r.outerKm/radius):new T.Vector2()},
      thickness:{value:r?thicknessKm(radius,r)/radius:0},slabHeight:{value:0},coverage:{value:1},
      turn:{value:new T.Matrix3()},tint:{value:r?new V(...rgb(r.color)):new V()},belt:{value:strip(b,p.seed)}
    }
    const globe=new T.Mesh(sphere(48),new T.ShaderMaterial({
      uniforms:u,vertexShader:globeVS,fragmentShader:p.gas?giantFS:p.star?starFS:rockFS
    }))
    globe.name='Interastra · '+b.id
    globe.visible=false
    scene.add(globe)
    const halo=p.airHeight>0&&p.density>0?new T.Mesh(sphere(160),new T.ShaderMaterial({
      uniforms:u,vertexShader:haloVS,fragmentShader:haloFS,
      side:T.BackSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending
    })):null
    if(halo){
      halo.renderOrder=2
      globe.add(halo)
    }
    const loops=p.star?prominences(p.seed,u):null
    if(loops)globe.add(loops)
    const ring=r?new T.Mesh(new T.CylinderGeometry(u.ringBand.value.y,u.ringBand.value.y,1,1024,1),new T.ShaderMaterial({
      uniforms:u,vertexShader:ringVS,fragmentShader:ringFS,
      transparent:true,depthWrite:false,side:T.FrontSide
    })):null
    if(ring){ring.renderOrder=3;globe.add(ring)}
    return {globe,halo,loops,ring,p,u,radius,tilt:(r?.tiltDeg??0)*rad}
  })

  // The lens pass owns compact objects and skips their surface updates. A
  // black hole can occupy any registry slot, including the last one.
  let lastMaterial=layers.length-1
  while(lastMaterial>=0&&!layers[lastMaterial])lastMaterial--
  const inv=new T.Quaternion(),rotation=new T.Matrix4()
  function update(i:number,f:SurfaceFrame){
    const layer=layers[i]
    if(!layer)return
    const pixels=f.angular*f.height/Math.tan(.5*rad*f.camera.fov)
    store.request(i,pixels,f.preload)
    if(i===lastMaterial)store.schedule()
    const {globe,halo,loops,ring,p,u,tilt}=layer
    globe.visible=pixels*Math.max(1,u.ringBand.value.y)>.46
    if(!globe.visible)return
    globe.position.copy(f.position)
    globe.quaternion.copy(f.orientation)
    globe.scale.setScalar(f.radius)
    const tessellation=pixels<90?48:pixels<410?160:pixels>1090&&u.relief.value>0?768:384
    globe.geometry=sphere(tessellation)
    if(loops)loops.visible=f.angular>.039
    if(halo){
      halo.visible=pixels>19
      halo.geometry=sphere(Math.min(tessellation,384))
    }
    inv.copy(f.orientation).invert()
    u.eye.value.copy(f.position).negate().applyQuaternion(inv).divideScalar(f.radius)
    u.figure.value.copy(f.figure)
    u.angular.value=f.angular
    u.cloudSteps.value=Math.min(f.cloudSamples??9,pixels>900?9:pixels>390?7:pixels>129?5:3)

    // Clouds move relative to the ground. Bound the angle on the CPU so a
    // jump by many years does not quantize convection or the weather drift.
    const period=p.cloudPeriod*3600
    const angle=period?tau*((f.t%period)/period):0
    const wind=u.wind.value
    wind[0]=wind[3]=Math.cos(angle)
    wind[1]=Math.sin(angle);wind[2]=-wind[1]
    u.phase.value=(f.t/(p.star?163:9600))%tau

    u.suns.value=Math.min(2,f.lights.length)
    // A compressive exposure keeps distant, dim planets legible. The
    // relative strength of the two sources is retained as they change phase.
    let total=0
    for(let k=0;k<u.suns.value;k++)total+=Math.max(0,f.lights[k].irradiance)
    const flux=total/1361
    const exposure=flux>1?1+.22*(1-1/flux):Math.pow(flux,.118)
    for(let k=0;k<u.suns.value;k++){
      const {direction,color,irradiance}=f.lights[k]
      const power=total>0?exposure*Math.sqrt(Math.max(0,irradiance)/total):0
      stageShadows(u,k,f.lights[k].shadow,layer.radius,inv)
      u.sourceDirection.value[k].copy(direction).applyQuaternion(inv).normalize()
      u.sourceColor.value[k].set(color.r,color.g,color.b).multiplyScalar(power)
    }
    if(ring){
      // Preserve the ring plane in the non-spinning equatorial frame.
      u.ringAxis.value.copy(Y).applyAxisAngle(X,tilt).applyAxisAngle(Y,-f.spinRad)
      ring.quaternion.setFromUnitVectors(Y,u.ringAxis.value)
      const outer=u.ringBand.value.y,thickness=u.thickness.value
      const span=2*Math.abs(u.eye.value.dot(u.ringAxis.value))*f.angular*outer
      // Keep a faint antialiased trace for a subpixel edge-on belt.
      const pixel=2/Math.max(.46,pixels)
      const filter=1-T.MathUtils.smoothstep(span,0,4*pixel)
      const height=Math.max(.00001,thickness,.94*filter*pixel)
      u.slabHeight.value=ring.scale.y=height
      u.coverage.value=Math.min(1,Math.max(thickness>0 ? .49:0,(span+thickness)/height))
      u.turn.value.setFromMatrix4(rotation.makeRotationFromQuaternion(ring.quaternion).scale(ring.scale))
    }
  }
  function prepareClouds(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,target:T.WebGLRenderTarget|undefined,budget:number,hull?:T.Texture){
    let largest=.39,index=-1
    if(budget)for(let i=0;i<layers.length;i++){
      const layer=layers[i]
      if(!layer?.globe.visible||layer.p.gas||layer.p.star||!layer.u.cloudTop.value||!layer.u.charted.value)continue
      if(layer.u.angular.value>largest){index=i;largest=layer.u.angular.value}
    }
    sky.render(renderer,camera,target,budget,layers[index]?.globe,hull)
  }
  // Distance changes can leave a previously uploaded mesh unattached.
  // Reset the GPU listeners for every cached width, preserving its CPU data.
  function unbind(){
    sky.dispose();store.unbind()
    for(const geometry of geometries.values())geometry.dispose()
  }
  function dispose(){
    sky.dispose();store.dispose()
    for(const l of layers){
      if(!l)continue
      scene.remove(l.globe)
      l.globe.material.dispose()
      l.halo?.material.dispose()
      l.loops?.geometry.dispose()
      l.loops?.material.dispose()
      l.ring?.geometry.dispose()
      l.ring?.material.dispose()
      l.u.belt.value.dispose()
    }
    for(const g of geometries.values())g.dispose()
  }
  function ready(i:number){
    const entry=store.entries[i]
    if(entry.failure)throw Error('Cannot generate the arrival surface.')
    return !layers[i]||!!entry.coarse
  }
  return {tex:store.entries.map(e=>e.tex) as T.Texture[],ready,update,prepareClouds,unbind,dispose}
}

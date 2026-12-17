import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'
import type {world} from '../solWorld.ts'
import type {ImpactSample} from './event.ts'
import {stone,type AsteroidShape} from './stone.ts'
import {volume} from './field.ts'
import {rotation} from './fracture.ts'
import {volume as weatherNoise} from '../surfaces/detail.ts'
import {light,lens} from './light.ts'
import {ejecta} from './ejecta.ts'
import {fragments} from './fragments.ts'

export type WeatherLayers=ReturnType<typeof world>['weatherLayers']

function noiseField(){
  const dim=128
  const buffer=new Uint8Array(dim**3*4)
  let seed=293101
  for(let k=0;k<buffer.length;k++){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5
    buffer[k]=seed&255
  }
  return tiledField(buffer,dim)
}
// Periodic nearest-cell distances and gradients. Packing the gradient
// lets the high-resolution billows scatter light without six additional
// texture fetches for finite differences at every step of every ray.
function eddies(){
  const dim=64,bytes=new Uint8Array(dim**3*4)
  let seed=6923
  const next=()=>.08+.84*(seed=seed*16807%2147483647)/2147483647
  const lattice=Float32Array.from({length:8*8*8*3},next)
  for(let z=0;z<dim;z++)for(let y=0;y<dim;y++)for(let x=0;x<dim;x++){
    const px=(x+.5)/8,py=(y+.5)/8,pz=(z+.5)/8
    const i=x>>3,j=y>>3,k=z>>3
    let d2=2,dx=0,dy=0,dz=0
    for(let a=k-1;a<=k+1;a++)for(let b=j-1;b<=j+1;b++)for(let c=i-1;c<=i+1;c++){
      const n=3*((c&7)+8*(b&7)+64*(a&7))
      const u=px-c-lattice[n],v=py-b-lattice[n+1],w=pz-a-lattice[n+2]
      const q=u*u+v*v+w*w
      if(q<d2){d2=q;dx=u;dy=v;dz=w}
    }
    const d=Math.sqrt(d2)
    const scale=127/Math.max(.12,d)
    const off=4*(x+dim*(y+dim*z))
    bytes[off]=128+dx*scale
    bytes[off+1]=128+dy*scale
    bytes[off+2]=128+dz*scale
    bytes[off+3]=Math.min(255,d*255)
  }
  return tiledField(bytes,dim)
}
function tiledField(bytes:Uint8Array,dim:number){
  const tex=new T.Data3DTexture(bytes,dim,dim,dim)
  tex.wrapR=tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=tex.needsUpdate=true
  return tex
}
const vertexShader='varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}'
export function impactRender(renderer:T.WebGLRenderer,sample:ImpactSample,shape:AsteroidShape,layers:WeatherLayers){
  const hdr=renderer.extensions.has('EXT_color_buffer_float')
  const field=noiseField(),asteroid=stone(field,shape)
  const cells=eddies()
  cells.minFilter=T.LinearFilter
  cells.generateMipmaps=false
  const weather=weatherNoise()
  const clouds=tiledField(weather.data,weather.width)
  const type=hdr?T.HalfFloatType:T.UnsignedByteType
  function gasTarget(){
    const target=new T.WebGLRenderTarget(1,1,{type,depthBuffer:false,count:2})
    target.textures[1].type=T.UnsignedByteType
    return target
  }
  let fog=gasTarget(),back=gasTarget()
  let frame=0
  const image=new T.WebGLRenderTarget(1,1,{
    type,depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter
  })
  const uniforms={
    ...asteroid.cover,clouds:layers.clouds,motion:layers.motion,storm:layers.storm,
    stormMap:layers.stormMap,weather:layers.weather,
    mist:{value:clouds},weatherFrame:{value:sample.weatherFrame},
    field:{value:field},cells:{value:cells},sky:{value:new T.FramebufferTexture(1,1)},
    toSite:{value:new T.Matrix3()},projection:{value:new T.Vector2()},size:{value:new T.Vector2()},
    eye:{value:new T.Vector3()},centre:{value:sample.earthCentre},pole:{value:sample.pole},airWave:{value:sample.wave},
    waveTrack:{value:sample.waveTrack},
    radii:{value:Float32Array.from(shape.pieces,p=>p.r)},
    heads:{value:asteroid.heads},tails:{value:asteroid.tails},sites:{value:sample.sites},bounds:{value:asteroid.bounds},
    sun:{value:sample.sunlight},emitter:{value:sample.emitter},entryEnd:{value:sample.entryEnd},body:{value:sample.rock},inbound:{value:sample.inbound},
    side:{value:sample.side},age:{value:0},entry:{value:0},flash:{value:0},
    packedHDR:{value:hdr?0:1},detail:{value:1},shutter:{value:0},
    volume:{value:fog.texture},airPath:{value:fog.textures[1]},image:{value:image.texture},
    history:{value:null as T.Texture|null},lastProjection:{value:new T.Vector2()},
    lastToSite:{value:new T.Matrix3()},lastEye:{value:new T.Vector3()},lastBody:{value:new T.Vector3()},
    previousSpin:{value:new T.Matrix3()},lastAge:{value:-1000},lastWave:{value:0},jitterPhase:{value:0}
  }
  function quad(fragmentShader:string){
    return new FullScreenQuad(new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,
      depthWrite:false,depthTest:false,toneMapped:false}))
  }
  const cloud=quad(volume),shade=quad(light),finish=quad(lens)
  const streaks=ejecta(uniforms),pieces=fragments(uniforms)
  const now=new T.Quaternion(),then=new T.Quaternion(),spin=new T.Matrix4()
  // Render the mesh from the Sun before lighting the planet. This way
  // each cloud sample and the sea see the current rotating silhouette.
  const local=new T.Matrix3(),caster=new T.Vector3()
  function prepare(camera:T.PerspectiveCamera,scale:number,detail:0|1|2,offset:T.Vector3){
    const target=renderer.getRenderTarget()
    const {width,height}=target??renderer.domElement
    camera.updateMatrixWorld()
    // Keep the optical centre on the actual seat or exterior boom.
    const eye=uniforms.eye.value.copy(offset).applyQuaternion(sample.toLocal).add(sample.origin)
    asteroid.render(renderer,camera,sample,eye,scale,width,height,detail)
    const shadow=layers.shadow
    shadow.silhouettes.value=asteroid.cover.silhouettes.value
    local.copy(sample.weatherFrame).transpose()
    shadow.shadowFrame.value.multiplyMatrices(asteroid.cover.towardSun.value,local)
    caster.subVectors(sample.rock,sample.earthCentre).applyMatrix3(sample.weatherFrame)
    const visible=1-T.MathUtils.smoothstep(sample.age-sample.main,0,.38)
    shadow.caster.value.set(caster.x,caster.y,caster.z,sample.sunlight.y<-.09?0:visible)
  }
  function paint(camera:T.PerspectiveCamera,detail:0|1|2,motion:number){
    const target=renderer.getRenderTarget()
    const {width,height}=target??renderer.domElement
    const u=uniforms
    const old=u.sky.value
    if(old.image.width!==width||old.image.height!==height){
      old.dispose()
      // The pre-created WebGL context has an opaque RGB back buffer.
      // Copy just the three channels we sample, including during view blends.
      u.sky.value=new T.FramebufferTexture(width,height)
      u.sky.value.format=T.RGBFormat
      u.sky.value.internalFormat='RGB8'
      u.sky.value.minFilter=u.sky.value.magFilter=T.LinearFilter
    }
    // Reserve the densest volume for an explicit High detail selection.
    // The full-resolution ship, Moon, surface and ejecta are independent.
    const pixels=detail===2?2960000:detail===1?1480000:510000
    const ratio=Math.min(1,Math.sqrt(pixels/(width*height)))
    fog.setSize(Math.ceil(width*ratio),Math.ceil(height*ratio))
    const valid=back.width===fog.width&&back.height===fog.height&&frame>0
    if(!valid)u.lastAge.value=-1000
    u.history.value=valid?back.texture:null
    u.volume.value=fog.texture
    u.airPath.value=fog.textures[1]
    u.jitterPhase.value=frame++*.618033989%1
    image.setSize(width,height)
    u.detail.value=detail
    u.shutter.value=detail?motion/60:0
    if(sample.age< -18&&u.shutter.value){
      rotation(sample.age,sample.side,now)
      rotation(u.lastAge.value,sample.side,then)
      u.previousSpin.value.setFromMatrix4(spin.makeRotationFromQuaternion(then.multiply(now.invert())))
    }
    const fov=Math.tan(camera.fov*Math.PI/360)
    u.size.value.set(width,height)
    u.projection.value.set(fov*camera.aspect,fov)
    u.toSite.value.setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(sample.toLocal.clone().multiply(camera.quaternion)))
    u.age.value=sample.age
    u.flash.value=sample.flash*(.048+.952*motion)
    u.entry.value=sample.entry
    renderer.copyFramebufferToTexture(u.sky.value)
    renderer.setRenderTarget(fog)
    cloud.render(renderer)
    renderer.setRenderTarget(image)
    shade.render(renderer)
    pieces.render(renderer,camera)
    streaks.render(renderer,camera)
    renderer.setRenderTarget(target)
    finish.render(renderer)
    u.lastEye.value.copy(u.eye.value)
    u.lastBody.value.copy(u.body.value)
    u.lastProjection.value.copy(u.projection.value)
    u.lastToSite.value.copy(u.toSite.value)
    u.lastAge.value=sample.age
    u.lastWave.value=sample.wave.w
    const temp=fog
    fog=back
    back=temp
  }
  function dispose(){
    for(const pass of [cloud,shade,finish]){
      pass.material.dispose()
      pass.dispose()
    }
    asteroid.dispose()
    streaks.dispose()
    pieces.dispose()
    cells.dispose()
    field.dispose()
    clouds.dispose()
    uniforms.sky.value.dispose()
    image.dispose()
    fog.dispose()
    back.dispose()
  }
  function restart(next:ImpactSample){
    frame=0
    sample=next
    uniforms.centre.value=next.earthCentre
    uniforms.pole.value=next.pole
    uniforms.airWave.value=next.wave
    uniforms.waveTrack.value=next.waveTrack
    uniforms.weatherFrame.value=next.weatherFrame
    uniforms.sun.value=next.sunlight
    uniforms.emitter.value=next.emitter
    uniforms.entryEnd.value=next.entryEnd
    uniforms.body.value=next.rock
    uniforms.inbound.value=next.inbound
    uniforms.side.value=next.side
    uniforms.sites.value=next.sites
  }
  return {prepare,paint,dispose,clouds,restart}
}

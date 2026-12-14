import * as T from 'three'
import {common,globeVS} from './common.ts'
import {air,clouds} from './air.ts'
import {ringSample} from './rings.ts'

// Reproject the same displaced mesh for this eye, at this instant. Keep the
// ray spacing and derivative-based detail tied to the final framebuffer.
// The resolve happens before atmospheric extinction and highlight compression.
const fragmentShader=common+ringSample+air+clouds+`
uniform float cloudRatio;
uniform sampler2D cloudCover;
uniform vec2 cloudTexel;
// The resolve interpolates adjacent samples. Keep a border around glazing,
// antialiased frames and every visible gap in the full-resolution hull.
bool hidden(){
  if(cloudTexel.x==0.)return false;
  vec2 uv=gl_FragCoord.xy*cloudTexel;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    if(textureLod(cloudCover,uv+vec2(x,y)*cloudTexel*1.15,0.).a<.9999)return false;
  }
  return true;
}
layout(location=1) out highp vec2 occlusion;
void main(){
  vec3 n=normalize(local);
  float datum=elevation(mapped(field,n));
  vec3 site=n*figure+n*displacement(datum);
  placeLights(site);
  float footprint=cloudRatio*sqrt(length(dFdx(n))*length(dFdy(n)));
  if(hidden())discard;
  float lod=log2(max(1e-8,footprint)*float(textureSize(field,0).x)/TAU);
  float detail=max(-6.35,lod+.14);
  gl_FragColor=integrateClouds(vec3(0.),n,normalize(eye-site),detail);
  // One shadow per sun. Outside the mesh, zero leaves the light unchanged.
  vec3 up=normalize(n/figure);
  vec2 shade=vec2(0.);
  for(int j=0;j<2;j++){
    if(j>=suns)break;
    vec3 l=sunDirection[j];
    shade[j]=1.-weatherShadow(n,l,dot(up,l),detail);
  }
  occlusion=shade;
}`

type Globe=T.Mesh<T.BufferGeometry,T.ShaderMaterial>

export function cloudLayer(){
  // The second slot prevents alternating reallocations during a dissolve.
  const buffers=[0,1].map(()=>{
    const target=new T.WebGLRenderTarget(1,1,{count:2,type:T.HalfFloatType})
    const shadows=target.textures[1]
    shadows.format=T.RGFormat
    shadows.type=T.UnsignedByteType
    return target
  })
  const views=new Map<Globe,Globe>()
  const color=new T.Color()
  let previous:Globe|undefined
  function release(){
    if(!previous)return
    const u=previous.material.uniforms
    u.cloudPixel.value.set(0,0)
    u.cloudLight.value=u.cloudShadows.value=null
    previous=undefined
  }
  function render(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,output:T.WebGLRenderTarget|undefined,
      budget:number,globe?:Globe,hull?:T.Texture){
    release()
    if(!globe||!budget||!renderer.extensions.has('EXT_color_buffer_float'))return
    const {width,height}=output??renderer.domElement
    if(output)budget=Math.min(budget,width*height*.25)
    if(width*height<=budget)return
    const ratio=Math.sqrt(budget/(width*height))
    const target=buffers[Number(!!output)]
    target.setSize(Math.max(1,Math.round(width*ratio)),Math.max(1,Math.round(height*ratio)))
    const u=globe.material.uniforms
    let layer=views.get(globe)
    if(!layer){
      const material=new T.ShaderMaterial({uniforms:u,vertexShader:globeVS,fragmentShader})
      views.set(globe,layer=new T.Mesh(globe.geometry,material))
    }
    layer.geometry=globe.geometry
    layer.position.copy(globe.position)
    layer.quaternion.copy(globe.quaternion)
    layer.scale.copy(globe.scale)
    u.cloudRatio.value=ratio
    u.cloudCover.value=hull??null
    u.cloudTexel.value.set(hull?1/target.width:0,hull?1/target.height:0)
    const old=renderer.getRenderTarget()
    renderer.getClearColor(color)
    const alpha=renderer.getClearAlpha()
    try{
      renderer.setRenderTarget(target)
      renderer.setClearColor(0,1)
      renderer.clear()
      renderer.render(layer,camera)
    }finally{
      u.cloudCover.value=null
      renderer.setRenderTarget(old)
      renderer.setClearColor(color,alpha)
    }
    u.cloudLight.value=target.texture
    u.cloudShadows.value=target.textures[1]
    u.cloudPixel.value.set(1/width,1/height)
    previous=globe
  }
  function dispose(){
    release()
    for(const view of views.values())view.material.dispose()
    views.clear()
    for(const target of buffers)target.dispose()
  }
  return {render,dispose}
}

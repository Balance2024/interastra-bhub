import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'

const vert=`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`
const horizontal=`
varying vec2 v;
uniform sampler2D frame;
uniform vec2 stride;
uniform bool extract;
void main(){
  vec3 total=vec3(0.);
  for(int i=-6;i<=6;i++){
    float x=float(i);
    vec3 value=texture2D(frame,v+stride*x).rgb;
    if(extract){
      float y=max(value.r,max(value.g,value.b));
      value*=smoothstep(1.13,2.82,y);
    }
    total+=min(value,vec3(18.))*.172*exp(-x*x*.093);
  }
  gl_FragColor=vec4(total,1.);
}`
const resolve=`
varying vec2 v;
uniform sampler2D frame;
uniform sampler2D depthMap;
uniform sampler2D lightGlow;
uniform sampler2D broadGlow;
uniform vec2 screen;
uniform vec2 proj;
uniform vec2 clip;
uniform float radius;
uniform float lens;
uniform float intensity;
uniform bool ambient;
float linearDepth(vec2 uv){
  float d=texture2D(depthMap,uv).x;
  return clip.x*clip.y/(clip.y-d*(clip.y-clip.x));
}
vec3 sampleView(vec2 uv){
  float d=linearDepth(uv);
  return vec3((uv*2.-1.)*proj*d,-d);
}
float random(vec2 p){
  return fract(52.982*fract(.06711056*p.x+.00583715*p.y));
}
float occlusion(vec2 uv){
  vec3 a=sampleView(uv);
  vec3 normal=normalize(cross(dFdx(a),dFdy(a)));
  float projected=clamp(-radius/a.z, .014,.14);
  float scale=projected/proj.y*.5;
  float maxR=-a.z*projected;
  float angle=random(gl_FragCoord.xy)*6.28318;
  vec2 dir=vec2(cos(angle),sin(angle));
  float sum=0.;
  for(int i=0;i<14;++i){
    float k=(float(i)+.69)/14.;
    vec2 off=vec2(screen.y/screen.x,1.)*dir*(k*k*scale+1.33/screen.y);
    vec3 delta=sampleView(clamp(uv+off,vec2(.0005),vec2(.9995)))-a;
    float len=length(delta);
    sum+=(1.-smoothstep(.22*maxR,maxR,len))*max(0.,dot(delta,normal)/max(len,.00001)-.085);
    dir=mat2(-.73737,-.67549,.67549,-.73737)*dir;
  }
  return max(.3,1.-sum*(radius<.2?.233:.192));
}
vec3 grade(vec3 c){
  c=max(vec3(0.),c*lens);
  // Bring up low exterior values gently while retaining the hot core
  // of an engine and the sunlit ceramic highlights. Leave cabin alone.
  if(radius>.2)c*=1.+.54*exp(-7.83*max(c.r,max(c.g,c.b)));
  vec3 response=(c*(2.23*c+.126))/(c*(2.14*c+.68)+.192);
  vec3 mapped=pow(clamp(response,0.,1.),vec3(.4545));
  return mix(mapped,vec3(dot(mapped,vec3(.212,.716,.072))),.055);
}
void main(){
  vec4 color=texture2D(frame,v);
  vec3 glow=texture2D(lightGlow,v).rgb*.057+texture2D(broadGlow,v).rgb*.127;
  float alpha=color.a;
  vec3 c=vec3(0.);
  if(alpha>.0001){
    // Thin coatings over clear sky leave no opaque surface in the depth buffer.
    float ao=ambient&&texture2D(depthMap,v).x<.99999?occlusion(v):1.;
    c=grade(color.rgb/max(alpha,.01)*ao);
    c*=1.-.039*dot(v-.5,v-.5);
    c+=(random(gl_FragCoord.xy*1.7)-.5)*.015;
  }
  glow=vec3(1.)-exp(-glow*intensity);
  gl_FragColor=vec4(c*alpha+glow,alpha);
}`
const fullscreen=(source:string,uniforms:Record<string,T.IUniform>,blend=false)=>new FullScreenQuad(new T.ShaderMaterial({
  vertexShader:vert,fragmentShader:source,uniforms,depthTest:false,depthWrite:false,
  transparent:blend,premultipliedAlpha:blend,toneMapped:false
}))
export function optics(renderer:T.WebGLRenderer,secondary=false){
  const support=renderer.extensions.has('EXT_color_buffer_float')
  const type=support?T.HalfFloatType:T.UnsignedByteType
  const scene=new T.WebGLRenderTarget(1,1,{type,samples:secondary?0:4,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)})
  const buffers=Array.from({length:4},()=>new T.WebGLRenderTarget(1,1,{type,depthBuffer:false}))
  const kernel={frame:{value:scene.texture},stride:{value:new T.Vector2()},extract:{value:true}}
  const params={
    frame:{value:scene.texture},depthMap:{value:scene.depthTexture},
    lightGlow:{value:buffers[1].texture},broadGlow:{value:buffers[3].texture},
    screen:{value:new T.Vector2()},proj:{value:new T.Vector2()},clip:{value:new T.Vector2()},
    radius:{value:.095},lens:{value:1},intensity:{value:1},ambient:{value:true}
  }
  const blur=fullscreen(horizontal,kernel),output=fullscreen(resolve,params,true)
  const black=new T.Color(0x000000),spaceColor=new T.Color(0x02050b)
  // Resolve the ship before the planets. A completely opaque cabin pixel
  // can reject the sky and volumetric samples by early depth testing. Keep
  // the partially covered MSAA edges and transparent glazing unmasked.
  const coverage=new FullScreenQuad(new T.ShaderMaterial({
    uniforms:{frame:{value:scene.texture}},depthTest:true,depthWrite:true,colorWrite:false,
    vertexShader:'void main(){gl_Position=vec4(position.xy,-1.,1.);}',
    fragmentShader:`uniform sampler2D frame;
      void main(){
        if(texelFetch(frame,ivec2(gl_FragCoord.xy),0).a<.9999)discard;
        gl_FragColor=vec4(0.);
      }`
  }))
  function sky(drawSky:(hull?:T.Texture)=>void,masked:boolean,target:T.WebGLRenderTarget|null){
    renderer.setRenderTarget(target);renderer.setClearColor(spaceColor,1);renderer.clear()
    if(masked)coverage.render(renderer)
    drawSky(masked?scene.texture:undefined)
  }
  let width=0,height=0
  function resize(w:number,h:number){
    if(w===width&&h===height)return
    width=w;height=h
    scene.setSize(w,h)
    if(scene.depthTexture){scene.depthTexture.image.width=w;scene.depthTexture.image.height=h}
    for(let n=0;n<4;n++)buffers[n].setSize(Math.max(1,w>>(n<2?2:3)),Math.max(1,h>>(n<2?2:3)))
    params.screen.value.set(w,h)
  }
  function composite(craft:T.Scene,eye:T.PerspectiveCamera,inside:boolean,drawSky:(hull?:T.Texture)=>void,target:T.WebGLRenderTarget|null=null,mask=true){
    if(!support){
      sky(drawSky,false,target)
      renderer.clearDepth()
      renderer.render(craft,eye)
      return
    }
    renderer.setRenderTarget(scene);renderer.setClearColor(black,0);renderer.clear()
    renderer.render(craft,eye)
    for(let i=0;i<4;i++){
      const offset=(i<2?height/570:height/160)
      kernel.frame.value=i===0?scene.texture:buffers[i-1].texture
      kernel.stride.value.set(i%2?0:offset/width,i%2?offset/height:0)
      kernel.extract.value=i===0
      renderer.setRenderTarget(buffers[i])
      blur.render(renderer)
    }
    const tan=Math.tan(eye.fov*Math.PI/360)
    params.proj.value.set(eye.aspect*tan,tan)
    params.clip.value.set(eye.near,eye.far)
    params.radius.value=inside?.126:1.54
    params.lens.value=inside?.93:.85
    params.intensity.value=inside?.91:.758
    sky(drawSky,mask,target)
    output.render(renderer)
  }
  function unbind(){
    scene.dispose()
    for(const b of buffers)b.dispose()
    // Postprocess quads sit outside the scene graphs traversed on loss.
    for(const pass of [blur,output,coverage]){pass.material.dispose();pass.dispose()}
  }
  return {resize,composite,unbind}
}

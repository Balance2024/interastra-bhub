import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'

// Synthetic auroral ovals. Sample the volume in the same rotating ellipsoid
// coordinates as the Earth surface. Distances below are physical kilometres.
// The narrow folds lie along an approximate, tilted dipole. No observations
// of present-day solar activity are used.
const vertex=`
uniform mat3 cameraToPlanet;
uniform vec2 halfSpan;
uniform vec3 figure;
varying vec3 ray;
void main(){
  ray=(cameraToPlanet*vec3(position.xy*halfSpan,-1.))/figure;
  gl_Position=vec4(position.xy,0.,1.);
}`

const fragment=`
uniform vec3 eyeLocal;
uniform vec3 localSun;
uniform highp sampler3D mist;
uniform vec4 drift;
uniform float visibility;
varying vec3 ray;
const vec3 pole=vec3(.047606,.987143,.152584);
float bell(float x){return exp2(-1.443*x*x);}
vec3 glow(vec3 p,vec3 d,float stride){
  float r=length(p);
  float h=r-6371.;
  if(h<86.||h>286.)return vec3(0.);
  vec3 n=p/r;
  float mag=dot(n,pole);
  float latitude=abs(mag);
  if(latitude<.818||latitude>.992)return vec3(0.);
  float inc=dot(n,localSun);
  float night=1.-smoothstep(-.28,-.024,inc);
  if(night<.002)return vec3(0.);
  // The oval is displaced towards magnetic midnight. Distance along
  // a field line has a small poleward lean at these latitudes.
  vec3 along=normalize(n-pole*mag);
  vec3 x=along*vec3(.447,.28,.447)+vec3(.37,sign(mag)*.315,.68);
  vec4 broad=textureLod(mist,x+drift.xyx,1.);
  float midnight=dot(along,localSun);
  float y=(latitude-.937)*17080.-118.*midnight-(h-115.)*.173;
  float wave=sin(13.15*along.x+6.27*along.z+drift.w*4.)+.72*sin(18.62*along.z+drift.y*8.);
  float arc=y+362.*(broad.b-.5)+59.*(broad.a-.5)+wave*108.;
  if(abs(arc)>462.)return vec3(0.);
  // Warp azimuth and latitude together. This lets several sheets fold back
  // over one another, with fine rays brightening and fading along each fold.
  vec3 folded=x*4.6+vec3(.00051*arc,.00024*arc,.00045*arc)+drift.yzw;
  vec4 middle=textureLod(mist,folded,0.);
  vec4 fine=textureLod(mist,12.14*folded+drift.wxy,0.);
  float curve=arc+169.*(middle.b-.5)+61.*(middle.a-.5);
  float trail=curve-144.-194.*(middle.b-.5);
  float filterWidth=stride*.47*abs(dot(d,pole)-dot(d,n)*mag)*2.56;
  vec3 widths=vec3(22.,14.,10.);
  vec3 spread=sqrt(widths*widths+filterWidth*filterWidth);
  vec3 q=vec3(curve,trail,curve+109.+102.*(middle.r-.5))/spread;
  float folds=dot(widths/spread*exp2(-q*q*1.443),vec3(1.19,.53,.56));
  float arcLight=smoothstep(.127,.814,broad.r*.48+broad.a*.22+middle.b*.43+.16*wave);
  float flux=(.23+1.3*arcLight)*smoothstep(.2,.79,broad.b-.33*midnight);
  float filaments=.138+1.17*fine.b+.57*fine.a;
  float diffuse=.128*bell(arc/152.)+.024*bell(arc/274.);
  float power=(folds*filaments+diffuse)*flux*night;
  float base=99.+18.*(broad.b-.5)+7.*(fine.b-.5);
  float green=smoothstep(base-5.,base+12.,h)*exp(-max(0.,h-base-12.)*.0248);
  vec3 rgb=vec3(.137,1.12,.442)*green;
  rgb+=vec3(.116,.025,.079)*bell((h-209.)/54.);
  rgb+=vec3(.048,.049,.204)*bell((h-base-4.)/7.);
  return rgb*power;
}
void main(){
  vec3 d=normalize(ray);
  float a=-dot(d,eyeLocal);
  vec3 tangent=eyeLocal+d*a;
  float dist2=dot(tangent,tangent);
  float shell=6658.*6658.-dist2;
  if(shell<=0.)discard;
  float edge=sqrt(shell);
  float begin=max(0.,a-edge);
  float end=a+edge;
  float rock=6371.*6371.-dist2;
  if(rock>=0.)end=min(end,a-sqrt(rock));
  if(end<=begin)discard;
  vec3 p=eyeLocal+d*begin;
  vec3 q=eyeLocal+d*end;
  // Conservative latitude and daylight rejection before sampling. Both
  // dot products are linear along a ray up to radial normalization.
  if(max(abs(dot(p,pole)),abs(dot(q,pole)))<5278.||
     min(dot(p,localSun),dot(q,localSun))>0.)discard;
  int steps=int(clamp(ceil((end-begin)/9.),16.,96.));
  float stride=(end-begin)/float(steps);
  vec3 seed=fract(vec3(gl_FragCoord.xyx)*vec3(.1031,.103,.0973));
  seed+=dot(seed,seed.yzx+33.33);
  float jitter=fract((seed.x+seed.y)*seed.z);
  vec3 light=vec3(0.);
  for(int i=0;i<96;i++){
    if(i>=steps)break;
    light+=glow(p+d*((float(i)+jitter)*stride),d,stride);
  }
  float weight=.891+1.25*abs(dot(normalize(p),d));
  light=1.-exp(-light*stride*weight*vec3(.00391,.00354,.00467));
  gl_FragColor=vec4(light*visibility,1.);
}`

export function polarLights(earth:T.Mesh<T.SphereGeometry,T.ShaderMaterial>){
  const {figure,localSun,mist,toLocal}=earth.material.uniforms
  const eyeLocal={value:new T.Vector3()},drift={value:new T.Vector4()},visibility={value:1}
  const halfSpan={value:new T.Vector2()},cameraToPlanet={value:new T.Matrix3()}
  const screen=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
  const shade=new FullScreenQuad(new T.ShaderMaterial({
    uniforms:{eyeLocal,localSun,mist,drift,figure,visibility,halfSpan,cameraToPlanet},
    vertexShader:vertex,fragmentShader:fragment,depthTest:false,depthWrite:false
  }))
  // The glows are optically soft. Reconstruct them in a separate pass,
  // leaving every star, terrain sample and instrument at full resolution.
  const size={value:new T.Vector2()}
  const blend=new FullScreenQuad(new T.ShaderMaterial({
    uniforms:{light:{value:screen.texture},size},
    vertexShader:`varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,-.9996,1.);}`,
    fragmentShader:`varying vec2 st;
      uniform sampler2D light;uniform vec2 size;
      void main(){
        vec2 d=size*.69;
        vec3 c=texture2D(light,st).rgb*.37;
        c+=.1575*(texture2D(light,st+d).rgb+texture2D(light,st-d).rgb+
          texture2D(light,st+vec2(-d.x,d.y)).rgb+texture2D(light,st+vec2(d.x,-d.y)).rgb);
        gl_FragColor=vec4(c,1.);
      }`,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  const mat=new T.Matrix4(),source=new T.Color()
  let visible=false
  function update(position:T.Vector3,t:number){
    const r=position.length()
    visibility.value=1-T.MathUtils.smoothstep(r,14900,28000)
    visible=visibility.value>0
    if(!visible)return
    const eye=eyeLocal.value.copy(position).negate().applyMatrix3(toLocal.value).divide(figure.value)
    const horizon=Math.acos(Math.min(1,6371/eye.length()))+.298
    const magnetic=Math.abs(eye.x*.047606+eye.y*.987143+eye.z*.152584)/eye.length()
    if(magnetic<Math.sin(.958-horizon)&&horizon<.958){visible=false;return}
    if(eye.dot(localSun.value)/eye.length()>Math.sin(horizon)&&horizon<1.57){visible=false;return}
    drift.value.set(.043*Math.sin(t*.0021),.058*Math.cos(t*.0017),.13*Math.cos(t*.0057),.23*Math.sin(t*.014))
  }
  function composite(render:T.WebGLRenderer,camera:T.PerspectiveCamera){
    if(!visible)return
    const {width,height}=render.domElement
    const ratio=Math.min(.72,Math.sqrt(1230000/(width*height)))
    const w=Math.ceil(ratio*width),h=Math.ceil(ratio*height)
    screen.setSize(w,h);size.value.set(1/w,1/h)
    cameraToPlanet.value.setFromMatrix4(mat.makeRotationFromQuaternion(camera.quaternion)).premultiply(toLocal.value)
    const tan=Math.tan(camera.fov*Math.PI/360)
    halfSpan.value.set(camera.aspect*tan,tan)
    const target=render.getRenderTarget(),alpha=render.getClearAlpha()
    render.getClearColor(source)
    render.setRenderTarget(screen);render.setClearColor(0,1);render.clear()
    shade.render(render)
    render.setRenderTarget(target);render.setClearColor(source,alpha)
    blend.render(render)
  }
  function unbind(){
    screen.dispose()
    for(const pass of [shade,blend]){pass.dispose();pass.material.dispose()}
  }
  return {update,composite,unbind}
}

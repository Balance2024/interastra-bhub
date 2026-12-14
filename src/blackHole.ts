import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'
import type {BodyRecord} from './universe/registry.ts'
import {critical,farRay,rayTable,rayColumns,rayRows,raySweep} from './universe/bending.ts'
import {orbitSeconds} from './universe/physics.ts'
import type {createSky} from './sky.ts'

// Full-screen observer, before glass and ship. A ray samples the actual
// offscreen view if its source is on camera. Beyond the frustum there is
// still the all-sky Gaia field. Opaque foreground fragments are protected.
const fragment=`
varying vec2 screenUV;
uniform sampler2D sceneImage,depthImage,paths,field,grain;
uniform mat3 eye,north;
uniform vec3 focus,pole,east,accent;
uniform vec2 apertureScale,clip,edges,wind;
uniform float u0,aperture,visibility,diskVisibility,depthLimit,emission,pixelAngle;
const float PI=3.14159265359;
const float bc=${critical};
const float farB=${farRay}.0;

float lookup(float x,float row){
  vec2 pair=texture2D(paths,vec2(x,(row+.5)/float(textureSize(paths,0).y))).rg;
  return dot(pair,vec2(65280.,255.))/65535.;
}
// Deflection occupies a single row. Interpolate decoded values at high
// precision so normalized-channel filtering cannot quantize a large bend.
float deflection(float x){
  float col=clamp(x*${rayColumns}.0-.5,0.,${rayColumns-1}.0);
  int i=int(col);
  vec2 a=texelFetch(paths,ivec2(i,0),0).rg;
  vec2 b=texelFetch(paths,ivec2(min(i+1,${rayColumns-1}),0),0).rg;
  vec2 scale=vec2(65280.,255.)/65535.;
  float angle=mix(dot(a,scale),dot(b,scale),fract(col));
  return angle*angle*${raySweep-Math.PI};
}
float depth(vec2 uv){
  float d=texture2D(depthImage,uv).x;
  vec2 p=(uv*2.-1.)*apertureScale;
  return sqrt(1.+dot(p,p))*clip.x*clip.y/(clip.y-d*(clip.y-clip.x));
}
vec3 sky(vec3 dir){
  vec3 d=north*dir;
  vec2 st=vec2(.5-atan(d.y,d.x)*.15915494,.5+asin(clamp(d.z,-1.,1.))*.31830989);
  float stars=textureLod(field,st,.3).r,haze=textureLod(field,st,3.).r;
  vec3 ice=mix(vec3(.65,.79,1.),vec3(1.,.843,.679),smoothstep(.27,.89,haze));
  float q=.68*stars+.32*haze;
  float beam=q*q*.37+stars*.016;
  return vec3(.004,.007,.013)+ice*aperture*beam/(1.+2.87*max(0.,aperture-.706)*beam);
}
vec3 backdrop(vec3 ray){
  vec3 p=ray*eye;
  if(p.z<-.01){
    vec2 uv=.5-.5*p.xy/(p.z*apertureScale);
    vec2 edge=.5-abs(uv-.5);
    float edgeD=min(edge.x,edge.y);
    if(edgeD>0.&&depth(uv)>depthLimit){
      vec3 c=texture2D(sceneImage,uv).rgb;
      if(edgeD>.014)return c;
      return mix(sky(ray),c,smoothstep(0.,.014,edgeD));
    }
  }
  return sky(ray);
}

// Emission is illustrative. Advect radial filaments with two rotating
// layers, smoothly renewing the pattern so no streak shears indefinitely.
// Each layer uses the local circular period. Gravitational reddening and
// line-of-sight velocity provide a qualitative blueshift asymmetry only.
float pattern(vec2 st,float width){
  // A whole turn advances each channel by its exact horizontal period.
  // This also holds for the generated mip levels around the ±π cut.
  float cloud=textureLod(grain,st*vec2(8.,4.6)/256.,0.).r-.5;
  float y=st.y*23.+2.4*cloud+1.2*textureLod(grain,st*vec2(32.,8.28)/256.,0.).g;
  vec2 q=vec2(st.x,y)/256.;
  float a=textureLod(grain,q*vec2(32.,2.9),width).g;
  float b=textureLod(grain,q*vec2(128.,5.6),width+.5).b;
  float c=textureLod(grain,q*vec2(256.,11.5),width+.8).a;
  float z=.33*cloud+.26*a+.43*b+.31*c;
  return max(.1,.5+1.31*(z-.5));
}
vec4 disk(float column,float phiObs,float phi,vec3 side,float b){
  float u=lookup(column,1.+(phiObs+phi)*${rayRows/raySweep});
  if(u<=0.)return vec4(0.);
  float r=1./u;
  float f=(r-edges.x)/(edges.y-edges.x);
  if(f<0.||f>1.)return vec4(0.);
  vec3 radial=side*sin(phi)-focus*cos(phi);
  vec3 velocity=cross(pole,radial);
  float azimuth=atan(dot(velocity,east),dot(radial,east))/(2.*PI);
  float phase=pow(u*edges.x,1.5);
  float swirl=azimuth-.57*log(r);
  float width=max(0.,log2(40.*pixelAngle/(u0*max(r,.1))));
  float layers=mix(pattern(vec2(swirl+wind.x*phase,r/edges.x),width),
                   pattern(vec2(swirl+(wind.x-1.)*phase,r/edges.x),width),
                   smoothstep(.0,1.,wind.x));
  float ratio=clamp(dot(cross(-focus,side),pole)*b*u*sqrt(1.-u),-1.,1.);
  float shift=sqrt(1.-1.5*u)/(1.+ratio*sqrt(.5*u/(1.-u)));
  float energy=pow(shift,2.03)*pow(edges.x*u,1.37);
  float profile=smoothstep(0.,.045,f)*(1.-smoothstep(.69,1.,f));
  float weave=.85+.15*sin(82.*log(r)+6.*layers);
  float radiance=emission*energy*profile*weave*(.49+8.4*layers*layers);
  vec3 hue=mix(accent*accent,vec3(1.,.984,.895),clamp(shift*(.32-.29*f)*(.59+layers),0.,1.));
  vec3 color=1.-exp(-hue*radiance);
  return vec4(color,.86*sqrt(profile));
}
// Grazing lines of sight can travel through gas without ever crossing
// the midplane. The signed height relative to radius along a ray is
// a*sin(phi)-t*cos(phi). Intersect a narrow conical layer with the inward
// segment of the light path and evaluate the visible column at its middle.
// Fade to the thin-sheet solution outside the grazing range.
vec4 grazing(vec4 plane,float x,float obs,float root,vec3 side,float b,float st,float t){
  const float thickness=.004;
  float near=PI*lookup(x,${rayRows+2}.0)-obs;
  float far=PI*lookup(x,${rayRows+3}.0)-obs;
  if(far<=near)return plane;
  float middle=.5*(near+far);
  float angle=middle+mod(root-middle+PI*.5,PI)-PI*.5;
  float slope=length(vec2(dot(side,pole),t));
  float footprint=.68*pixelAngle*abs(sin(middle))/st;
  float width=thickness+footprint;
  float separation=abs(sin(angle-clamp(angle,near,far)))*slope;
  float limit=asin(min(1.,width/max(1.e-8,slope)));
  float first=max(near,angle-limit),last=min(far,angle+limit);
  if(slope<width){first=near;last=far;}
  if(last<=first)return plane;
  vec4 column=disk(x,obs,.5*(first+last),side,b);
  float weight=(1.-smoothstep(.009,.036,abs(t)))*min(1.,thickness/max(footprint,1.e-8));
  weight*=1.-smoothstep(max(0.,thickness-footprint),width,separation);
  weight*=smoothstep(0.,min(.027,.5*(far-near)),last-first);
  if(root>=near&&root<=far)return mix(plane,column,weight);
  return column*weight+(1.-column.a*weight)*plane;
}
void main(){
  vec3 original=texture2D(sceneImage,screenUV).rgb;
  vec3 ray=eye*normalize(vec3((2.*screenUV-1.)*apertureScale,-1.));
  float ct=dot(ray,focus);
  if(ct<.13||depth(screenUV)<depthLimit){gl_FragColor=vec4(original,emission>0.?0.:1.);return;}
  vec3 transverse=ray-focus*ct;
  float st=max(1.e-8,length(transverse));
  vec3 side=transverse/st;
  float theta=atan(st,ct);
  float b=st/(u0*sqrt(1.-u0));
  if(visibility<=0.&&b>=edges.y+1.7){gl_FragColor=vec4(original,0.);return;}
  float x=b<bc?.5-.5*pow(max(0.,1.-b/bc),1./3.):.5+.5*pow(max(0.,(b-bc)/(farB-bc)),1./3.);
  // Series for the incoming angle from infinity to this observer. u0
  // cannot exceed 1/20. Use the limit of the integral at small angles.
  float integral=theta<.03?theta*theta*theta/3.:.5*(theta-st*ct);
  float chord=st*st/(1.+ct);
  float phiObs=theta+chord/b+1.875*integral/(b*b)+(4./3.)*chord*chord*(2.+ct)/(b*b*b);
  float bend=b>farB?2./b+2.945243/(b*b):deflection(x);
  float direction=phiObs-bend;
  float blur=pixelAngle*.55/(u0*sqrt(1.-u0));
  vec3 image=vec3(0.);
  if(visibility>0.&&b>=bc-blur)image=backdrop(focus*cos(direction)+side*sin(direction))*smoothstep(bc-blur,bc+blur,b);
  image=mix(original,image,visibility);
  float scatter=0.;
  if(emission>0.&&b<edges.y+1.7){
    float tilt=dot(focus,pole);
    float crossAngle=mod(atan(tilt==0.?1.e-8:tilt,dot(side,pole))+PI,PI);
    vec4 direct=disk(x,phiObs,crossAngle,side,b);
    if(abs(tilt)<.036)direct=grazing(direct,x,phiObs,crossAngle,side,b,st,tilt);
    vec4 second=disk(x,phiObs,crossAngle+PI,side,b);
    vec4 third=disk(x,phiObs,crossAngle+2.*PI,side,b);
    vec3 glow=direct.rgb+(1.-direct.a)*(second.rgb+(1.-second.a)*third.rgb);
    image=mix(image,glow+(1.-direct.a)*(1.-second.a)*(1.-third.a)*image,diskVisibility);
    scatter=.37*glow.r+.47*glow.g+.16*glow.b;
  }
  gl_FragColor=vec4(mix(original,image,smoothstep(.13,.41,ct)),emission>0.?scatter*diskVisibility:1.);
}`

// The aperture diffuses some of the plasma's light onto nearby pixels.
// The alpha channel isolates actual disk emission from the lensed sky.
const diffusion=`
varying vec2 screenUV;
uniform sampler2D rays;
uniform vec3 accent;
uniform vec2 uvStep;
uniform float zoom;
float blur(float size){
  float level=clamp(size+zoom,0.,8.);
  vec2 stepUV=uvStep*exp2(level)*.67;
  return .25*(textureLod(rays,screenUV+stepUV,level).a+
              textureLod(rays,screenUV-stepUV,level).a+
              textureLod(rays,screenUV+vec2(stepUV.x,-stepUV.y),level).a+
              textureLod(rays,screenUV-vec2(stepUV.x,-stepUV.y),level).a);
}
void main(){
  vec3 c=textureLod(rays,screenUV,0.).rgb;
  float glow=.23*blur(2.)+.37*blur(4.)+.52*blur(5.45)+.57*blur(7.);
  vec3 veil=(1.-exp(-.71*glow*accent*accent));
  gl_FragColor=vec4(c+(1.-c)*veil,1.);
}`

function turbulence(){
  const bytes=new Uint8Array(256*256*4)
  let bits=0x55bb0099
  for(const [k,period] of [8,32,128,256].entries())for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    const i=(256*y+x)*4+k
    if(x>=period)bytes[i]=bytes[i-4*period]
    else{
      bits^=bits<<13;bits^=bits>>>17;bits^=bits<<5
      bytes[i]=bits&255
    }
  }
  const tex=new T.DataTexture(bytes,256,256,T.RGBAFormat)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=true;tex.needsUpdate=true
  return tex
}

export function blackHole(body:BodyRecord,pole:T.Vector3,sky:Pick<ReturnType<typeof createSky>,'aperture'|'field'|'north'>){
  const disk=body.source!.disk
  const east=new T.Vector3(1,0,0).projectOnPlane(pole)
  if(east.lengthSq()<.001)east.set(0,0,1).projectOnPlane(pole)
  const period=orbitSeconds(body.mu,body.radius*(disk?.innerRs??3))
  const paths=new T.DataTexture(rayTable(disk),rayColumns,rayRows+(disk?4:2),T.RGFormat)
  paths.minFilter=paths.magFilter=T.LinearFilter;paths.needsUpdate=true
  const grain=turbulence()
  const target=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)})
  const params={
    sceneImage:{value:target.texture},depthImage:{value:target.depthTexture},
    paths:{value:paths},grain:{value:grain},
    field:sky.field,north:sky.north,aperture:sky.aperture,
    u0:{value:0},eye:{value:new T.Matrix3()},focus:{value:new T.Vector3()},
    pole:{value:pole},east:{value:east.normalize()},
    accent:{value:new T.Color(body.color).convertLinearToSRGB()},
    edges:{value:new T.Vector2(disk?.innerRs??0,disk?.outerRs??0)},
    wind:{value:new T.Vector2()},emission:{value:disk?.brightness??0},
    clip:{value:new T.Vector2()},apertureScale:{value:new T.Vector2()},
    visibility:{value:0},diskVisibility:{value:0},depthLimit:{value:0},pixelAngle:{value:0}
  }
  const quad=new FullScreenQuad(new T.ShaderMaterial({uniforms:params,depthWrite:false,toneMapped:false,
    vertexShader:'varying vec2 screenUV;void main(){screenUV=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:fragment
  }))
  const rays=disk?new T.WebGLRenderTarget(1,1,{
    depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter
  }):undefined
  const uvStep={value:new T.Vector2()},zoom={value:0}
  const diffuse=rays?new FullScreenQuad(new T.ShaderMaterial({
    uniforms:{rays:{value:rays.texture},accent:params.accent,uvStep,zoom},
    depthWrite:false,toneMapped:false,vertexShader:(quad.material as T.ShaderMaterial).vertexShader,fragmentShader:diffusion
  })):undefined
  const direction=new T.Vector3()
  function update(delta:T.Vector3,rank:number,t:number){
    params.u0.value=body.radius/delta.length()
    params.depthLimit.value=rank?320*(1+(rank-.4)*1.65):0
    params.focus.value.copy(delta).normalize()
    params.wind.value.x=(t/period)%1
    if(params.wind.value.x<0)params.wind.value.x++
  }
  function render(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.PerspectiveCamera){
    const dest=renderer.getRenderTarget()
    const width=dest?.width??renderer.domElement.width,height=dest?.height??renderer.domElement.height
    const tan=Math.tan(camera.fov*Math.PI/360)
    params.pixelAngle.value=2*tan/height
    // A broad luminous disk can be resolved when the shadow is far
    // smaller than one pixel. Fade the two independently.
    const scale=params.u0.value/params.pixelAngle.value
    params.visibility.value=T.MathUtils.smoothstep(scale*critical,.24,1.05)
    params.diskVisibility.value=disk?T.MathUtils.smoothstep(scale*disk.outerRs,.45,1.8):0
    const halfDiagonal=Math.atan(tan*Math.hypot(camera.aspect,1))
    if(!(params.visibility.value||params.diskVisibility.value)||camera.getWorldDirection(direction).angleTo(params.focus.value)>1.45+halfDiagonal){
      renderer.render(scene,camera);return
    }
    params.clip.value.set(camera.near,camera.far)
    params.apertureScale.value.set(tan*camera.aspect,tan)
    params.eye.value.setFromMatrix4(camera.matrixWorld)
    target.setSize(width,height)
    if(target.depthTexture){target.depthTexture.image.width=width;target.depthTexture.image.height=height}
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.render(scene,camera)
    if(rays&&diffuse){
      rays.setSize(width,height)
      renderer.setRenderTarget(rays)
      quad.render(renderer)
      renderer.setRenderTarget(dest)
      uvStep.value.set(1/width,1/height)
      zoom.value=Math.log2(Math.max(1,params.u0.value/params.pixelAngle.value)/46)
      diffuse.render(renderer)
    }else{
      renderer.setRenderTarget(dest)
      quad.render(renderer)
    }
  }
  function dispose(){
    rays?.dispose();diffuse?.material.dispose();diffuse?.dispose()
    target.dispose();grain.dispose();paths.dispose();quad.material.dispose();quad.dispose()
  }
  return {update,render,dispose}
}

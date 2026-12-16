import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'
import type {Gate} from './course.ts'

export type LensFrame={
  gate:Gate,offset:T.Vector3,sky:T.Texture,age:number,phase:number,motion:number
}

// Both passes work on direction vectors from the current seat or exterior
// boom. The ship is composited afterwards, so no part of it gets stretched.
const shader=`
varying vec2 uv0;
uniform sampler2D localSky,farSky,grain;
uniform vec3 centre,rightAxis,upAxis,normalAxis;
uniform mat3 toShip;
uniform vec2 aperture;
uniform float radius,age,phase,movement,liftAxis;

mat2 turn(float a){
  float s=sin(a),c=cos(a);
  return mat2(c,s,-s,c);
}
float field(vec2 p){return texture2D(grain,p/256.).x;}
float clouds(vec2 p){
  mat2 spin=mat2(1.72,1.28,-1.28,1.72);
  float n=.5*field(p);
  p=spin*p;n+=.26*field(p);
  p=spin*p;n+=.15*field(p);
  return n+.09*field(spin*p);
}
float bell(float x){return exp(-x*x);}
float line(float x){return 1./(1.+x*x);}
float hash(float p){
  vec3 a=fract(vec3(p)*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
vec3 fringe(sampler2D map,vec2 at,vec2 edge){
  return vec3(texture2D(map,at+edge).r,texture2D(map,at).g,texture2D(map,at-edge).b);
}

// The mouth has a finite, physical plane. Optical deflection outside the
// rim produces secondary arcs of the *local* horizon; the inner sky comes
// from the other system's camera. Coordinates are in aperture radii.
vec3 mouth(vec3 dir,vec3 background,float clock){
  float facing=dot(dir,normalAxis),z=dot(centre,normalAxis);
  float inside=1.-smoothstep(.87,1.,length(centre-normalAxis*z)/radius);
  float fill=inside*(1.-smoothstep(.0,.61,abs(z)/radius));
  vec3 approaching=texture2D(farSky,.5+.47*dir.xy).rgb;
  if(z*facing<=0.)return mix(background,approaching,fill);
  vec3 contact=dir*(z/facing)-centre;
  vec2 p=vec2(dot(contact,rightAxis),dot(contact,upAxis))/radius;
  float charge=mix(1.,smoothstep(.0,1.15,age),movement);
  float ring=.007+charge+.052*movement*bell((age-1.16)*5.5);
  float r=length(p)/ring;
  if(r>2.2)return mix(background,approaching,fill);
  vec2 a=p/max(length(p),.0001);
  vec2 tangent=vec2(-a.y,a.x);
  float drift=clock*.17;
  vec2 q=turn(drift)*a;
  float eddies=clouds(q*3.51+vec2(-drift,drift));
  float pulse=field(8.*q+drift);
  float edge=r-1.+.008*(eddies-.5);
  float width=clamp(fwidth(r),.001,.035);
  float side=smoothstep(-.8,.78,1.23*a.x-.62*a.y+.65*(eddies-.5));
  vec3 ice=vec3(.24,.72,1.);
  vec3 fire=vec3(1.,.56,.24);
  vec3 tint=mix(ice,fire,side);
  vec2 origin=.5-.5*centre.xy/(min(centre.z,-.01)*aperture);
  vec2 delta=uv0-origin;
  float bend=exp(-max(0.,edge)*6.1);
  vec2 reflected=origin+turn(-.19*bend)*(delta*(1.-1.78*bend));
  vec3 outside=fringe(localSky,reflected,delta*.037*bend);
  outside=mix(background,outside,1.-smoothstep(1.34,1.91,r));
  // Winding the view at the critical radius gives the second, inverted
  // silhouette of a far planet. Keep the centre optically quiet.
  float rho=min(1.,r);
  float warp=pow(rho,5.);
  vec2 farUV=.5+turn(.33*warp)*a*(.452*rho+.135*sin(3.14159*rho)-.55*warp*warp);
  farUV+=.011*warp*(eddies-.5)*tangent;
  vec3 interior=fringe(farSky,farUV,a*(.001+.013*warp));
  interior=mix(interior,interior*vec3(.64,.82,1.08)+vec3(.01,.03,.07),smoothstep(.35,1.,r));
  float caustic=pow(rho,7.)*(1.-smoothstep(.96,1.,r));
  interior+=tint*caustic*(.35+.53*pulse);
  vec3 color=mix(interior,outside,smoothstep(-width,width,edge));
  float wisps=clouds(q*vec2(7.,5.)+edge*43.+vec2(drift*4.,-drift));
  float power=.52+.81*eddies+.41*pulse;
  float halo=exp(-abs(edge)*4.)*(.034+.39*pow(wisps,2.5));
  halo+=.36*line(edge*20.)+.21*line((edge-.026)*68.);
  // Uneven luminous filaments orbit at slightly different rates.
  for(int i=0;i<5;i++){
    float k=float(i);
    vec2 b=turn((.19+.073*k)*clock+k*1.79)*a;
    float offset=.029+.044*k+.045*b.x+.026*sin(b.y*5.+k);
    float thread=edge-offset+.046*(field(6.*b+3.3*k)-.5);
    float lengthFade=smoothstep(-.2,.8,b.y+.34*field(12.*b));
    halo+=lengthFade*(.15+.28*wisps)*line(thread/(.002+.48*width+.0007*k));
  }
  vec3 shine=tint*halo*power;
  shine+=mix(tint,vec3(1.),.69)*line(edge/max(.005,.78*width))*(1.48+1.52*wisps);
  float bead=dot(a,vec2(cos(clock*.51),sin(clock*.51)));
  shine+=tint*line(9.*edge)*(.63*pow(max(0.,bead),39.)+.38*pow(max(0.,-bead),90.));
  shine+=tint*bell((r-1.-.85*fract(clock*.24))*36.)*.075*(1.-smoothstep(1.,1.8,r))*movement;
  return mix(mix(background,color+shine,smoothstep(.0,.12,ring)),approaching,fill);
}

float streaks(float angle,float depth,float laneCount,float slide){
  float lane=(angle/6.2831853+.5)*laneCount;
  float index=floor(lane);
  float speed=.57+.53*hash(index+7.3);
  float distance=fract(depth*.17+slide*speed+hash(index*3.73))-.5;
  float at=fract(lane)-.2-.6*hash(index+9.);
  float x=at/(.018+.063*hash(index+.94));
  float body=exp(-x*x)*smoothstep(-.147,0.,distance)*(1.-smoothstep(.0,.024,distance));
  return body*pow(hash(index+1.64),3.);
}
// Ray/cylinder intersections along an accelerating, curved throat. Multiple
// shells have independent angular structure, longitudinal speed and depth.
vec3 throat(vec3 ray,vec3 beyond,float u){
  float plunge=smoothstep(0.,.21,u)*(1.-smoothstep(.73,1.,u));
  float travel=movement*(u*4.+u*u*5.);
  float forward=-ray.z;
  vec2 axis=movement*plunge*vec2(.15*sin(6.28*u),liftAxis-.062*sin(10.*u));
  vec2 p=ray.xy-axis*forward;
  float radial=length(p);
  vec2 a=p/max(.00001,radial);
  float depth=forward/max(.023,radial);
  float focus=clamp(.5+.5*forward,0.,1.);
  float angle=atan(a.y,a.x);
  float vanish=smoothstep(.028,.14,radial);
  vec3 dark=vec3(.006,.012,.039);
  vec3 light=vec3(.32,.78,1.);
  vec3 amber=vec3(1.,.51,.22);
  vec3 col=dark;
  float pitch=travel*.19;
  for(int i=0;i<4;i++){
    float k=float(i);
    float z=depth*(1.+k*.46);
    vec2 winding=turn(.088*z+.72*k+pitch)*a;
    vec2 samplePoint=vec2(13.*k+.48*z+travel*2.1,winding.x*5.3+winding.y*3.9);
    float w=clouds(samplePoint);
    float fall=field(winding*2.3+vec2(.32*travel,k));
    vec2 striation=turn(w*.18)*winding;
    float fibres=clouds(striation*(18.+9.*k)+vec2(.7*z+3.*travel,5.1*k));
    float ion=pow(max(0.,.66*w+.42*fall+.47*fibres-.42),2.);
    float filament=line(47.*(fibres-.43+.21*(w-.5)));
    float strands=.028+.75*ion+.49*filament*w*fall;
    float ripples=field(vec2(13.*k,2.7*z+9.*travel));
    strands*=.4+1.12*ripples*ripples;
    vec3 shade=mix(mix(vec3(.32,.15,.76),light,fall),amber,smoothstep(.32,.86,winding.x+.55*fall-.29));
    col+=shade*strands*(.57+.5*focus);
  }
  float sparks=streaks(angle,depth,263.,1.31*travel)+streaks(angle,depth*1.27,119.,2.13*travel);
  col+=vec3(.78,.91,1.)*sparks*(.49+plunge)*smoothstep(.04,.31,radial);
  col*=.4+.6*vanish;
  col=col*(.55+1.35*col);
  float exitSize=.018+.09*(1.-plunge)+1.48*smoothstep(.61,1.,u);
  float d=radial-exitSize;
  float visible=smoothstep(.51,.82,u)*smoothstep(.05,.51,forward);
  col+=light*(.17*line(5.*radial)+.21*line(9.*d))+.29*amber*line(3.*d)*visible;
  col+=mix(light,vec3(1.),.63)*line(d/(.005+.036*exitSize))*(.35+.98*visible);
  col+=vec3(.29,.49,.8)*bell(26.*radial);
  col=mix(col,beyond,visible*(1.-smoothstep(-.18,.016,d)));
  float lift=bell((u-.108)*16.)+.74*bell((u-.877)*18.);
  col+=movement*lift*vec3(.35,.53,.69)*(.28+.67*focus);
  return col;
}
void main(){
  vec3 ray=normalize(vec3((2.*uv0-1.)*aperture,-1.));
  vec3 bg=texture2D(localSky,uv0).rgb;
  if(phase<0.){
    gl_FragColor=vec4(mouth(ray,bg,age*movement),1.);
    return;
  }
  float u=phase;
  float enter=smoothstep(0.,.157,u);
  float leave=smoothstep(.81,1.,u);
  vec3 from=texture2D(farSky,.5+.47*ray.xy).rgb;
  vec3 next=u<.5?from:bg;
  vec3 color=throat(toShip*ray,next,u);
  color=mix(from,color,enter);
  color=mix(color,bg,leave);
  vec3 quiet=mix(from,vec3(.018,.055,.078),smoothstep(0.,.45,u));
  quiet=mix(quiet,bg,smoothstep(.55,1.,u));
  gl_FragColor=vec4(mix(quiet,color,movement),1.);
}`

function noise(){
  const bytes=new Uint8Array(256*256)
  let seed=7291
  for(let i=0;i<bytes.length;i++)bytes[i]=(seed=seed*16807%2147483647)&255
  const texture=new T.DataTexture(bytes,256,256,T.RedFormat)
  texture.minFilter=T.LinearMipMapLinearFilter;texture.magFilter=T.LinearFilter
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}

export function wormholeLens(renderer:T.WebGLRenderer){
  const params={
    localSky:{value:null as T.FramebufferTexture|null},farSky:{value:null as T.Texture|null},grain:{value:noise()},
    centre:{value:new T.Vector3()},rightAxis:{value:new T.Vector3()},upAxis:{value:new T.Vector3()},normalAxis:{value:new T.Vector3()},
    toShip:{value:new T.Matrix3()},aperture:{value:new T.Vector2()},
    radius:{value:0},age:{value:0},phase:{value:0},movement:{value:1},liftAxis:{value:0}
  }
  const shaderPass=new FullScreenQuad(new T.ShaderMaterial({
    uniforms:params,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:shader
  }))
  function paint(frame:LensFrame,eye:T.PerspectiveCamera,camera:T.PerspectiveCamera,attitude:T.Quaternion,seat:boolean){
    const {gate,offset,sky,age,phase,motion}=frame
    const {width,height}=renderer.getRenderTarget()??renderer.domElement
    const local=params.localSky.value
    if(!local||local.image.width!==width||local.image.height!==height){
      local?.dispose()
      const copy=new T.FramebufferTexture(width,height)
      copy.minFilter=copy.magFilter=T.LinearFilter
      params.localSky.value=copy
    }
    renderer.copyFramebufferToTexture(params.localSky.value!)
    params.farSky.value=sky
    const inv=camera.quaternion.clone().invert()
    params.centre.value.copy(offset).addScaledVector(eye.position.clone().applyQuaternion(attitude),-.001).applyQuaternion(inv)
    const normal=params.normalAxis.value.copy(gate.normal).applyQuaternion(inv)
    const right=params.rightAxis.value.copy(gate.up).applyQuaternion(inv).crossVectors(normal,params.rightAxis.value).normalize()
    params.upAxis.value.crossVectors(right,normal).normalize()
    params.toShip.value.setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(eye.quaternion))
    params.aperture.value.set(eye.aspect,1).multiplyScalar(Math.tan(eye.fov*Math.PI/360))
    params.radius.value=gate.radius
    params.age.value=age
    params.phase.value=phase
    params.movement.value=motion
    params.liftAxis.value=seat?.198:.028
    shaderPass.render(renderer)
  }
  function release(){
    params.localSky.value?.dispose()
    params.localSky.value=null
    params.farSky.value=null
  }
  function dispose(){
    release()
    params.grain.value.dispose()
    shaderPass.material.dispose()
    shaderPass.dispose()
  }
  return {paint,release,dispose}
}

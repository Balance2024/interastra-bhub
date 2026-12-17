import * as T from 'three'
import {blocks} from './fracture.ts'
import {atmosphere} from './field.ts'
import {spall} from './spall.ts'
import {throughDeck} from './descent.ts'

// Bright shock layers on the separated masses, streamers of ablating
// material and much smaller debris. All are attached to the actual cuts.
const vertex=`
attribute vec4 particle;
uniform vec4 heads[${blocks}],tails[${blocks}],sites[${blocks}];
uniform vec3 bounds[${blocks}];
uniform vec3 eye,inbound;
uniform mat3 toSite;
uniform vec2 projection,size;
uniform float age,entry;
varying vec3 location;
varying vec4 gas;
varying vec4 tag;
varying float envelope;
void main(){
  int id=int(particle.x);
  vec4 piece=heads[id],drift=tails[id];
  float r=piece.w;
  envelope=r;
  float since=age-sites[id].w;
  float seed=particle.y,k=particle.z,kind=particle.w;
  float split=smoothstep(.0,.88,drift.w);
  float alive=split*(1.-smoothstep(.0,.52,since));
  float s=position.y;
  vec3 axis=normalize(inbound-drift.xyz);
  vec3 sight=piece.xyz-eye;
  vec3 across=normalize(cross(sight,axis));
  vec3 normal=cross(axis,across);
  float pixel=length(sight)*2.*projection.y/size.y;
  float theta=seed*131.76;
  vec3 side=across*cos(theta)+normal*sin(theta);
  float speed=length(inbound-drift.xyz);
  float scale=max(r,.28);
  float width,reach,travel,opacity;
  vec3 origin=piece.xyz;
  if(kind<1.5){
    vec3 outline=bounds[id];
    float shoulder=max(.72*scale,outline.x);
    float nose=max(.53*scale,outline.y);
    origin+=across*outline.z;
    // More samples around the head than in the thinning tail.
    reach=min(21.+scale*18.,speed*drift.w);
    travel=mix(-1.76*nose,reach,s*s);
    float d=max(0.,travel);
    float fold=.12*scale*sin(.121*d+.29*age+theta)+.033*scale*cos(.42*d+age);
    vec3 start=origin-axis*travel;
    // The track converges back towards the common fragment cloud.
    start-=drift.xyz*(.026*d*smoothstep(.41,1.,s));
    float edge=smoothstep(0.,scale*2.,d);
    start+=across*fold*edge;
    opacity=alive;
    if(kind<.5){
      width=shoulder*2.1+.086*d;
    }else{
      float launch=1.57*seed;
      float motion=max(0.,drift.w-launch);
      float radius=shoulder*(.79+.54*k);
      float plume=motion*speed*(.81+.54*cos(seed*78.1));
      opacity*=smoothstep(.0,.46,motion)*(.76+.24*sin(age*5.+theta));
      opacity*=1.-smoothstep(.62,1.,d/max(1.,plume));
      start+=side*radius*(1.+edge*(.16+seed*.36));
      start+=across*d*.037*sin(theta*.37+age*.36);
      width=(.036+.12*k)*scale+.008*d;
    }
    opacity*=min(1.,width/max(.01,pixel));
    location=start+across*position.x*max(pixel,width);
    gas=vec4(position.x,travel/(travel>0.?scale:nose),s,width/shoulder);
  }else{
    // Gravel is released progressively. Drag makes the smallest grains
    // fall behind their parent, and an individual trail disappears as
    // its source is consumed. There is no debris field before breakup.
    float delay=1.62*seed;
    float t=drift.w-delay;
    float life=.49+4.19*k;
    opacity=smoothstep(0.,.34,t)*(1.-smoothstep(.39*life,life,t))*(1.-smoothstep(.0,1.18,since));
    vec3 delta=side*(scale*.84+max(t,0.)*(1.39+6.81*seed));
    float drag=t*(3.8+15.*abs(sin(17.13*theta)))*(.66+.34*t);
    reach=(1.64+9.07*k*k)*min(1.,max(0.,t)*1.5);
    travel=drag+reach*s;
    width=.057+.217*k*k*k;
    opacity*=min(1.,width/(pixel*.54));
    location=origin+delta-axis*travel+across*position.x*max(.92*pixel,width);
    gas=vec4(position.x,0.,s,k);
  }
  vec3 q=(location-eye)*toSite;
  tag=vec4(seed,k,kind,opacity);
  gl_Position=drift.w<=0.||since>1.18?vec4(-3.,0.,0.,1.):vec4(q.xy/projection,0.,-q.z);
}`

const fragment=atmosphere+throughDeck+`
varying vec3 location;
varying vec4 gas;
varying vec4 tag;
varying float envelope;
uniform vec2 size;
uniform float packedHDR;
void main(){
  if(tag.w<.001)discard;
  float height=heightAt(location);
  if(height<0.||height>139.)discard;
  vec3 ray=location-eye;
  float dist=length(ray);
  if(ground(ray/dist)<dist)discard;
  float visible=stoneRange(gl_FragCoord.xy/size)-dist;
  float x=gas.x,y=gas.y,s=gas.z,w=gas.w;
  float seed=tag.x,k=tag.y,kind=tag.z;
  // The near side of the hot sheath passes in front of the
  // windward lip. Opaque rubble conceals the far side.
  float chord=kind<.5?1.12*envelope*sqrt(max(0.,1.36-x*x*w*w-sq(min(0.,y)))):0.;
  float transmission=.33*smoothstep(-1.-chord,.86,visible)+.67*smoothstep(-1.,.5,visible);
  transmission*=transmissionAt(gl_FragCoord.xy/size,height);
  if(transmission<.004)discard;
  float hot=1.-smoothstep(32.,99.,height);
  float a=transmission*tag.w*(.37+.63*hot)*smoothstep(0.,1.97,height);
  vec3 light;
  if(kind<1.5){
    vec3 uv=vec3(x*w*1.7,y*.37+age*2.11,seed*55.);
    vec4 broad=noise4(uv),fine=noise4(uv*4.87+1.51*broad.brg);
    vec4 grit=noise4(uv*15.31+fine.grb);
    float f=dot(vec3(broad.g,fine.r,grit.b)-.5,vec3(.78,.52,.32));
    float down=max(0.,y);
    float fade=1.-smoothstep(.3,1.,s);
    if(kind<.5){
      float normal=length(vec2(x*w*(.934+.096*seed),min(0.,y+.23*x*sin(17.*seed))));
      float edge=normal+.489*f+down*.139*f+.141*sin(1.7*y+seed*28.)*x;
      float skin=g((edge-1.017)/(.128+down*.071));
      float glow=g((edge-.895)/(.406+down*.062));
      float tip=1.-smoothstep(-.74,.67,y);
      float jet=smoothstep(.41,.82,.4*fine.b+.31*grit.a+.31*broad.r+.41*f);
      float profile=exp(-.215*down)*fade*(1.-smoothstep(.66,1.,abs(x)))*smoothstep(-1.754,-1.386,y);
      vec3 bow=mix(vec3(1.21,1.96,3.34),vec3(3.16,1.64,.59),.58*k+.41*hot)*skin*(.39+tip*1.71);
      bow+=vec3(1.,.49,.14)*glow*(.31+2.24*tip);
      float rock=1.-smoothstep(.62,1.017,normal);
      float trailing=smoothstep(-.29,1.9,y);
      vec3 wake=thermal(.8+.36*hot+.7*jet+f*.5)*(skin*.42+glow*.52)*trailing;
      // A small broken plate cannot sustain the parent body's bow.
      // Leave streaks along the slipstream and a ragged, thin nose.
      float filaments=smoothstep(.22,.81,.48*grit.g+.33*broad.b+.34*fine.g);
      float strength=mix(.26,1.,smoothstep(2.1,6.1,envelope));
      light=(bow*strength*(.31+filaments)+wake*vec3(.92,.49,.21))*profile;
      light*=(.087+.092*fine.r+.214*jet)*(1.-rock*(1.-trailing));
    }else{
      float edge=g(x*1.84)*(1.-smoothstep(.77,1.,abs(x)));
      float strands=smoothstep(.0,.71,grit.r+.21*broad.b+.37*f);
      float profile=smoothstep(-.64,.54,y)*fade*exp(-down*(.09+.071*k));
      light=thermal(.76+.45*hot+.57*strands)*vec3(1.61,.73,.33)*edge*profile*(.001+.047*strands);
    }
  }else{
    float profile=smoothstep(.0,.18,s)*(1.-smoothstep(.08,1.,s))*g(x*1.82);
    light=thermal(1.04+.83*k+.23*hot-.77*s)*profile*(.093+.133*k);
    light+=vec3(.27,.28,.32)*profile*g((s-.16)*8.);
  }
  light*=a*(.63+.41*seed+.18*sin(4.*age+26.*seed));
  if(packedHDR>.5)light=sqrt(light*.03125)*.33;
  gl_FragColor=vec4(light,1.);
}`

export function fragments(uniforms:Record<string,T.IUniform>){
  const streams=new T.InstancedBufferGeometry()
  const ribbon=new T.PlaneGeometry(2,1,1,27).translate(0,.5,0)
  streams.setAttribute('position',ribbon.getAttribute('position'))
  streams.setIndex(ribbon.index)
  let seed=9019
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  const data=[]
  for(let i=0;i<blocks;i++){
    for(let j=0;j<52;j++){
      data.push(i,random(),random(),j===0?0:j<9?1:2)
    }
  }
  streams.setAttribute('particle',new T.InstancedBufferAttribute(new Float32Array(data),4))
  streams.instanceCount=data.length/4
  const mat=new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,toneMapped:false,
    depthWrite:false,depthTest:false,side:T.DoubleSide,forceSinglePass:true,
    transparent:true,blending:T.AdditiveBlending})
  const mesh=new T.Mesh(streams,mat)
  mesh.frustumCulled=false
  const scene=new T.Scene().add(mesh)
  const clearSpall=spall(scene,uniforms)
  let primed=false
  return {
    render(renderer:T.WebGLRenderer,camera:T.Camera){
      // Compile during the opening turn, before anything breaks away.
      if(!primed||uniforms.age.value> -9.12&&uniforms.age.value<7)renderer.render(scene,camera)
      primed=true
    },
    dispose(){clearSpall();mat.dispose();streams.dispose()}
  }
}

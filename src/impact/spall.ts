import * as T from 'three'
import {blocks} from './fracture.ts'
import {atmosphere} from './field.ts'
import {throughDeck} from './descent.ts'

// Sub-kilometre chips stripped from the larger fragments. Both the
// tumbling chip and the incandescent slipstream sample the same path.
// Positions are in the site frame, independent of the observing camera.
const vertex=`
uniform vec4 heads[${blocks}],tails[${blocks}],sites[${blocks}];
uniform float radii[${blocks}],age;
uniform vec3 eye,inbound,sun;
uniform mat3 toSite;
uniform vec2 projection,size;
attribute vec4 launch;
varying vec3 point;
varying vec4 uvw;
varying vec3 shade;
void main(){
  int id=int(launch.x);
  float theta=launch.y,r=launch.z;
  float t=tails[id].w-launch.w;
  float cool=age-sites[id].w;
  float duration=1.75+4.83*r;
  if(t<=0.||t>=duration||cool>.4){
    gl_Position=vec4(-3.,0.,0.,1.);
    return;
  }
  vec3 axis=normalize(inbound-tails[id].xyz);
  vec3 east=normalize(cross(vec3(0,1,0),axis)),north=cross(axis,east);
  vec3 side=cos(theta)*east+sin(theta)*north;
  float seed=fract(theta*17.735);
  float tau=2.51+13.8*r;
  // Fast at release, slowing as each chip loses momentum to the air.
  float v=exp(-t/tau);
  float travel=tau*(1.-v);
  float throwSpeed=.48+1.16*seed;
  float along=length(inbound-tails[id].xyz);
  vec3 centre=heads[id].xyz+side*(.94*radii[id]+throwSpeed*travel)-axis*along*(t-travel);
  vec3 velocity=normalize(axis*along+side*throwSpeed);
  vec3 look=normalize(eye-centre);
  vec3 across=normalize(cross(velocity,look));
  float px=length(eye-centre)*2.*projection.y/size.y;
  float life=smoothstep(.01,.29,t)*(1.-smoothstep(.56*duration,duration,t))*(1.-smoothstep(-.15,.4,cool));
  float radius=r*(1.-.62*pow(t/duration,3.));
  float scale=max(px*.64,radius);
  float effective=min(1.,radius/scale);
#ifdef VAPOUR
  float s=position.y*position.y;
  float span=min(1.08*along*travel,6.+58.*radius+23.*seed);
  float dist=mix(-radius*2.75,span,s);
  float width=max(1.91*px,4.78*radius+.107*abs(dist));
  float meander=sin(1.4*dist+theta+.78*age)*.17+sin(.35*dist-.61*t)*.32;
  vec3 path=centre-velocity*dist+side*meander*s;
  path+=side*(.069*dist*s*sin(theta+.23*age));
  point=path+across*position.x*width;
  uvw=vec4(position.x*width/radius,dist/radius,s,life*effective);
  shade=vec3(seed,v,theta);
#else
  float a=theta+t*(.58+seed*2.4);
  vec3 front=cos(a)*axis+sin(a)*side,edge=cross(axis,side),up=cross(front,edge);
  mat3 basis=mat3(front,edge,up);
  vec3 ratio=vec3(.58+.42*seed,1.34,.83);
  vec3 q=position*ratio;
  q.x+=.21*q.z-.13*abs(q.y);
  point=centre+basis*q*scale;
  vec3 face=normalize(basis*(normal/ratio));
  uvw=vec4(dot(face,velocity),max(0.,dot(face,sun)),seed,life*effective);
  shade=vec3(dot(velocity,normalize(point-centre)),v,dot(face,look));
#endif
  vec3 p=(point-eye)*toSite;
  gl_Position=vec4(p.xy/projection,0.,-p.z);
}`

const fragment=atmosphere+throughDeck+`
uniform float packedHDR;
uniform vec2 size;
varying vec3 point;
varying vec4 uvw;
varying vec3 shade;
void main(){
  vec3 sight=point-eye;
  float dist=length(sight),alt=heightAt(point);
  vec3 d=sight/dist;
  if(alt<0.||alt>105.||ground(d)<dist)discard;
  float life=uvw.w*smoothstep(.0,4.,alt)*(1.-smoothstep(80.,105.,alt));
  life*=transmissionAt(gl_FragCoord.xy/size,alt);
  if(life<.01)discard;
  if(dist>stoneRange(gl_FragCoord.xy/size))discard;
  float energy=shade.y*(1.-smoothstep(19.,122.,alt));
#ifdef VAPOUR
  float x=uvw.x,y=uvw.y;
  float arc=length(vec2(x,min(y,0.)));
  float wake=smoothstep(-.32,1.03,y);
  float s=uvw.z;
  vec4 a=noise4(vec3(shade.z*13.,x*.63,y*.163-age*3.6));
  vec4 b=noise4(vec3(shade.z*21.,x*1.83,y*.625-age*6.7)+1.77*a.grb);
  float pattern=.64*a.r+.46*b.b;
  arc+=3.2*(pattern-.5)*smoothstep(.0,.36,s);
  float edge=arc+.46*(pattern-.45);
  float bow=g((edge-1.26)/(.404+.45*s))*(1.-smoothstep(.0,4.,y));
  float trail=g(edge/(.55+3.04*s))*wake*exp(-s*4.26);
  float glow=g(edge/(1.91+5.63*s))*exp(-s*6.2);
  float temp=.72+.84*energy+.31*shade.x+.39*pattern;
  float flicker=smoothstep(.24,.81,.43*b.g+.71*a.g);
  vec3 tip=thermal(temp)*vec3(1.,.77,.56)+vec3(.26,.61,1.04)*energy;
  vec3 gas=tip*(.46*bow+.054*glow);
  gas+=thermal(temp-.28*s)*vec3(.76,.429,.16)*(.14+1.11*flicker)*trail;
  gas*=life*(1.-smoothstep(.49,1.,s))*(.178+.39*energy)*smoothstep(-2.74,-1.91,y);
  if(packedHDR>.5)gas=sqrt(gas*.03125)*.26;
  gl_FragColor=vec4(gas,1.);
#else
  float lip=smoothstep(.11,.79,shade.x+.27*uvw.x);
  vec3 rock=vec3(.047,.027,.026)+vec3(.18,.13,.08)*uvw.y;
  float heat=sat(energy*1.67)*(.18+.31*uvw.z+.51*lip+.32*sat(uvw.x));
  rock+=thermal(heat)*vec3(1.,.73,.57);
  if(packedHDR>.5)rock=sqrt(rock*.03125);
  gl_FragColor=vec4(rock,life*(.34+.44*uvw.z));
#endif
}`

export function spall(scene:T.Scene,uniforms:Record<string,T.IUniform>){
  let seed=19422
  const next=()=>(seed=seed*16807%2147483647)/2147483647
  const chips=[]
  for(let id=0;id<blocks;id++){
    // Small clusters burst from a newly exposed face at slightly
    // different angles and speeds. Only the largest resolve as solids.
    for(let i=0;i<4;i++){
      const angle=next()*2*Math.PI,delay=1.49*next()**2
      for(let j=0;j<=i;j++){
        const r=(j===0?.39+.35*next():.13+.21*next())
        chips.push(id,angle+.86*(next()-.5),r,delay+.38*next())
      }
    }
  }
  const launch=new T.InstancedBufferAttribute(new Float32Array(chips),4)
  function layer(base:T.BufferGeometry,vapour:boolean){
    const geometry=new T.InstancedBufferGeometry()
    geometry.setAttribute('position',base.getAttribute('position'))
    if(base.hasAttribute('normal'))geometry.setAttribute('normal',base.getAttribute('normal'))
    geometry.setAttribute('launch',launch)
    geometry.instanceCount=chips.length/4
    geometry.setIndex(base.index)
    const material=new T.ShaderMaterial({uniforms,defines:vapour?{VAPOUR:1}:{},
      vertexShader:vertex,fragmentShader:fragment,depthTest:false,depthWrite:false,
      blending:vapour?T.AdditiveBlending:T.NormalBlending,transparent:true,toneMapped:false,
      side:vapour?T.DoubleSide:T.FrontSide,forceSinglePass:true})
    const mesh=new T.Mesh(geometry,material)
    mesh.frustumCulled=false
    mesh.renderOrder=vapour?1:2
    scene.add(mesh)
    return ()=>{geometry.dispose();material.dispose()}
  }
  const trails=layer(new T.PlaneGeometry(2,1,1,14).translate(0,.5,0),true)
  const solids=layer(new T.IcosahedronGeometry(1,0),false)
  return ()=>{trails();solids()}
}

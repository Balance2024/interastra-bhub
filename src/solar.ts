import * as T from 'three'
import {Vector3 as V} from 'three'

// A synthetic magnetic field tied to the star's rotational frame. Each
// bipolar region has two footpoints, an axis, an arc height and a tilt.
// Angles are heliographic degrees, lengths in units of the Sun's radius.
const regions=[
  [-19,26,67,.082,.154,-.33,.013],
  [110,6,-41,.058,.061,.42,.008],
  [26,21,-12,.046,.038,.06,.019],
  [65,-9,16,.049,.072,-.22,.009],
  [-112,-21,36,.075,.11,.29,.011],
  [161,-9,5,.057,.048,-.21,.017],
  [-55,-35,-22,.029,.069,.076,.007],
  [88,14,25,.039,.054,.12,.006],
  [-161,26,-7,.043,.036,-.19,.015]
].map(([lon,lat,tilt,width,altitude,bow,spot])=>{
  const rad=Math.PI/180
  const n=new V().setFromSphericalCoords(1,(90-lat)*rad,(lon+90)*rad)
  const e=new V(n.z,0,-n.x).normalize().applyAxisAngle(n,tilt*rad)
  return {n,e,c:n.clone().cross(e),width,altitude,bow,spot}
})
export const footpoints=regions.flatMap(({n,e,width,spot})=>[-1,1].map(sign=>{
  const p=n.clone().addScaledVector(e,sign*width).normalize()
  return new T.Vector4(p.x,p.y,p.z,spot*(sign===1?.58:1))
}))

// The visible colour is a filtered, high-contrast rendition. Varying the
// local viewing angle reveals the dark limb without changing angular size.
export const solarFS=`
varying vec2 st;
varying vec3 N;
varying vec3 E;
varying vec3 L;
uniform sampler2D tex;
uniform sampler2D scatter;
uniform float time;
uniform vec4 spots[${footpoints.length}];
float field(vec2 uv){return texture2D(scatter,uv/512.).r-.5;}
float noise(vec2 uv){
  return field(uv)*.58+field(uv.yx*2.13)*.37+field(uv*5.3)*.22+field(uv.yx*11.7)*.18;
}
float sat(float x){return clamp(x,0.,1.);}
void main(){
  vec3 l=normalize(L);
  float mu=sat(dot(normalize(E),normalize(N)));
  float t=time;
  vec3 flow=vec3(sin(t+l.z*3.),cos(2.*t+l.y*11.),cos(t+l.x*9.));
  // Overlapping charts on the sphere avoid both longitude seams and
  // pinched poles. Distort first, then evaluate the finer convection.
  vec2 p=vec2(l.x-l.z*.643,l.y+l.x*.417);
  vec2 q=vec2(l.z+l.y*.365,l.x-l.y*.86);
  float a=noise(p*21.1+flow.xy*.047);
  float b=noise(q*35.8-flow.zy*.055);
  vec2 ridge=vec2(a,b);
  float shear=noise(p*97.3+ridge*3.9);
  float cells=noise(q*153.7-ridge*2.56+shear*1.43);
  float turbulence=noise(vec2(p.y+q.y*.76,q.x-p.x*.3)*379.+ridge*3.72+cells*2.7);
  float grain=field(p*564.+flow.xz*.35+shear*.71)+field(q*751.+flow.yz*.51+cells*.55);
  float granules=1.-smoothstep(.08,.48,abs(grain));
  vec3 albedo=texture2D(tex,st).rgb;
  float map=dot(albedo,vec3(.29,.57,.14));
  map=mix(map,.61+.41*a,smoothstep(.914,.999,abs(l.y)));
  float m=9.;
  float plage=0.;
  for(int i=0;i<${footpoints.length};i++){
    vec4 point=spots[i];
    vec3 off=l-point.xyz;
    float d=dot(off,off);
    m=min(m,d/(point.w*point.w));
    plage=max(plage,1.-smoothstep(0.,.006+point.w*.36,d));
  }
  float dist=sqrt(m)+.32*noise(q*146.)+.147*field(p*511.);
  float umbra=1.-smoothstep(.42,.60,dist);
  float penumbra=1.-smoothstep(.75,1.29,dist);
  float fibrils=sin(4.1*dist+12.8*shear+4.*sin(16.*b))*turbulence+.39;
  float light=.329+.392*map+.207*a+.114*b+.171*shear+.151*cells+.172*turbulence+.073*(granules-.66);
  light+=plage*(.126+.113*fibrils+.25*turbulence);
  light-=.214*penumbra+.289*umbra;
  light*=.714+.286*pow(mu,.61);
  float network=smoothstep(.17,.451,abs(shear*.63+cells*.71+turbulence*.56));
  vec3 c=mix(vec3(.306,.028,.007),vec3(1.,.408,.044),smoothstep(.06,.55,light));
  c=mix(c,vec3(1.124,.945,.533),smoothstep(.39,.84,light));
  c+=vec3(.092,.096,.041)*network*(1.-penumbra);
  c*=.947+.053*granules;
  c*=1.-.441*umbra;
  c+=vec3(.39,.127,.033)*pow(1.-mu,9.)*(.691+.54*network);
  gl_FragColor=vec4(c,1.);
}`

const loopVS=`
attribute vec3 tangent;
attribute vec3 up;
attribute vec4 trace;
attribute vec3 bend;
uniform float time;
varying vec4 cloud;
void main(){
  float u=trace.x;
  float phase=trace.w;
  vec3 sweep=normalize(cross(tangent,up)+vec3(.00001));
  float t=time;
  vec3 flicker=bend*sin(t+phase*.066)+sweep*.0012*cos(2.*t+u*11.+phase);
  vec3 point=position+flicker*sin(u*3.14159265);
  vec3 eye=(modelViewMatrix*vec4(point,1.)).xyz;
  vec3 along=mat3(modelViewMatrix)*tangent;
  vec3 across=normalize(cross(eye,along)+vec3(.000001));
  float mu=-dot(normalize(eye),normalize(mat3(modelViewMatrix)*up));
  float size=length(modelViewMatrix[0].xyz);
  float f=trace.z*size;
  vec3 stroke=eye+across*f*trace.y;
  cloud=vec4(u,trace.y,phase,1.-smoothstep(.13,.67,mu)*.866);
  gl_Position=projectionMatrix*vec4(stroke,1.);
}`
const loopFS=`
uniform float time;
uniform sampler2D scatter;
uniform float strength;
varying vec4 cloud;
void main(){
  float seed=cloud.z;
  float u=cloud.x;
  float core=exp(-cloud.y*cloud.y*23.);
  float halo=exp(-cloud.y*cloud.y*4.)*.42;
  float wave=sin(seed+2.*time-19.*u);
  float flux=texture2D(scatter,vec2(71.*u+.913*wave,seed+sin(time)*.71)/512.).r;
  float flare=.71+.39*sin(seed*.082+time*2.+u*6.)+.186*wave;
  float plasma=(core+halo)*cloud.w*(.189+.97*flux*flux)*strength*flare;
  vec3 color=mix(vec3(1.,.204,.042),vec3(1.13,.739,.25),flux*core);
  gl_FragColor=vec4(color,plasma);
}`

// Ribbon edges face the observer. Their three-dimensional centre lines,
// winding and polarities stay fixed in the Sun's frame, including on the
// far side where the sphere itself occludes the emitting plasma.
function loopGeometry(){
  let seed=741351
  const random=()=>((seed=seed*16807%2147483647)/2147483647-.5)
  const attributes:Record<string,number[]>={position:[],tangent:[],up:[],trace:[],bend:[]}
  const indices:number[]=[]
  for(const {n,e,c,width,altitude,bow} of regions){
    for(let i=0;i<38;i++){
      const s=2*random(),a=1+s*.174+.37*random(),h=.889+s*.236+.371*random()-(i%4===0?.344:0)
      const start=attributes.position.length/3
      const phase=613*random()
      const scale=(i%6===0?.021:.0041)+.0071*(random()+.5)
      const wind=.013*random(),current=.026*random()
      const bend=e.clone().multiplyScalar(wind*.52).addScaledVector(c,current*.27)
      function trace(u:number){
        const x=Math.PI*u,y=Math.max(0,Math.sin(x))
        const arc=Math.pow(y,1.17),lift=altitude*h*arc*(1.+.103*Math.cos(x)+.088*Math.sin(3.7*x+phase*.097))
        const crosswind=current+lift*bow+Math.cos(x*2.3+phase)*.0037+.0071*s
        const kink=lift*(.058*Math.sin(6.4*x+phase)+.022*Math.sin(11.*x+.47*phase))
        return n.clone().addScaledVector(e,width*a*Math.cos(x)*(.742+.393*arc)+wind+lift*(.273+.132*s))
          .addScaledVector(c,crosswind+kink).normalize().multiplyScalar(.998+lift+kink)
      }
      const steps=64
      for(let j=0;j<=steps;j++){
        const u=j/steps,p=trace(u),up=p.clone().normalize(),d=trace(u+.001).sub(trace(u-.001)).normalize()
        for(const edge of [-1,1]){
          attributes.position.push(...p.toArray())
          attributes.tangent.push(...d.toArray())
          attributes.up.push(...up.toArray())
          attributes.trace.push(u,edge,scale*(1.2+.17*Math.sin(u*32+phase)),phase)
          attributes.bend.push(...bend.toArray())
        }
        if(j<steps){
          const base=start+2*j
          indices.push(base,base+2,base+1,base+1,base+2,base+3)
        }
      }
    }
  }
  const geometry=new T.BufferGeometry()
  for(const [name,data] of Object.entries(attributes))
    geometry.setAttribute(name,new T.Float32BufferAttribute(data,name==='trace'?4:3))
  geometry.setIndex(indices)
  return geometry
}
export function prominences(star:T.Object3D,scatter:T.Texture,time:{value:number}){
  const strength={value:0}
  let field:T.Mesh|undefined
  return (angle:number)=>{
    const visible=angle>.016
    if(visible&&!field){
      field=new T.Mesh(loopGeometry(),new T.ShaderMaterial({
        uniforms:{strength,scatter:{value:scatter},time},vertexShader:loopVS,fragmentShader:loopFS,
        side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,blending:T.AdditiveBlending
      }))
      field.renderOrder=3
      star.add(field)
    }
    if(field){
      field.visible=visible
      strength.value=.207*T.MathUtils.smoothstep(angle,.016,.12)
    }
  }
}

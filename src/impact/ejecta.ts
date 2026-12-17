import * as T from 'three'
import {atmosphere} from './field.ts'
import {blocks} from './fracture.ts'

// Sparse, fast ejecta are too fine for the plume's kilometre-scale
// integration grid. Resolve the velocity distribution along each
// filament on the GPU. All vertices use the same origin and flight age.
function streams(){
  const geo=new T.InstancedBufferGeometry()
  const segments=8
  const strip=[],index=[]
  for(let i=0;i<=segments;i++){
    strip.push(-1,i/segments,0,1,i/segments,0)
    if(i<segments){
      const j=2*i
      index.push(j,j+1,j+2,j+2,j+1,j+3)
    }
  }
  geo.setIndex(index)
  geo.setAttribute('position',new T.Float32BufferAttribute(strip,3))
  let seed=3531
  const next=()=>(seed=seed*16807%2147483647)/2147483647
  const spread=()=>(next()+next()+next()-1.5)
  const jets=[],paths=[]
  // Dense fans resolve into progressively narrower hot seams and then
  // into cooling beads. Group fragments by the same launch azimuth.
  const groups=Array.from({length:106},(_,n)=>{
    const phi=(n+next()*.96)*Math.PI*2/106
    const elev=.237+.876*next()
    return {phi,elev,speed:3.32+6.69*next()**2.69,time:next()*2.18,fan:.006+.084*next()**2}
  })
  for(let layer=0;layer<3;layer++){
    const total=[347,1610,14340][layer]
    for(let k=0;k<total;k++){
      const group=groups[k%groups.length]
      const tilt=spread()*group.fan
      const phi=group.phi+tilt
      const angle=group.elev+spread()*(.023+group.fan)
      const delay=group.time+next()**2*3.45
      const speed=group.speed*(.82+.29*next()+.17*spread())*(layer===2?.77+.55*next():1)
      const width=[3.41+8.2*next(),.17+1.01*next(),.064+.23*next()**4][layer]
      const length=[.48+.41*next(),.061+.446*next()**1.51,.001+.011*next()**4][layer]
      const r=next()
      paths.push(phi,angle,speed,delay)
      jets.push(width,length,layer,r)
    }
  }
  geo.setAttribute('route',new T.InstancedBufferAttribute(new Float32Array(paths),4))
  geo.setAttribute('grain',new T.InstancedBufferAttribute(new Float32Array(jets),4))
  geo.instanceCount=jets.length/4
  return geo
}
const vertexShader=`
attribute vec4 route,grain;
uniform float age,side;
uniform vec4 sites[${blocks}];
uniform float radii[${blocks}];
uniform mat3 toSite;
uniform vec2 projection,size;
uniform vec3 eye,inbound;
varying vec3 p;
varying vec4 attributes;
varying vec2 span;
varying float life;
void main(){
  if(age<0.){gl_Position=vec4(-3.,0.,0.,1.);return;}
  float along=position.y;
  // Some of the ballistic fans originate at separate contacts downrange.
  // Their timing tracks each irregular, spinning piece's ground hit.
  int id=int(mod(float(gl_InstanceID),37.));
  vec4 site=sites[0];
  float mass=1.;
  if(id<${blocks}){
    site=sites[id];
    mass=pow(radii[id]/radii[0],.47);
  }
  float elapsed=max(0.,age-site.w-route.w*mass);
  float fine=step(1.5,grain.z);
  float path=1.-grain.y*(1.-along);
  float angle=route.y+(1.-path)*.25;
  vec3 e=vec3(sin(route.x)*side,0.,cos(route.x));
  vec3 dir=vec3(e.x*cos(angle),sin(angle),e.z*cos(angle));
  vec3 flow=normalize(vec3(inbound.x,0.,inbound.z));
  float rate=route.z*(1.+.18*dot(flow,e));
  vec3 vel=dir*rate+flow*(1.29+grain.w*.77);
  // Slower matter comes off the widening excavation lip a little later.
  float t=max(.0,elapsed-(1.-path)*(2.+route.w));
  float radius=5.1+3.7*route.w+9.*(1.-path);
  vec3 centre=site.xyz+(e*radius+vel*(path*t))*mass;
  centre.y+=3.-.004896*t*t;
  vec3 aim=centre-eye;
  float px=length(aim)*2.*projection.y/size.y;
  float width=grain.x*mix((.57+t*.025)*(1.32-along*.99),1.,fine);
  vec3 across=normalize(cross(aim,vel));
  p=centre+across*position.x*max(width,.83*px);
  p+=fine*normalize(vel)*px*(along-.5)*1.18;
  vec3 v=(p-eye)*toSite;
  gl_Position=vec4(v.xy/projection,0.,-v.z);
  span=position.xy;
  // The fastest molten sheets break up into streams of dense drops.
  // Larger clumps cool more slowly than spray travelling alongside them.
  float fast=smoothstep(4.9,9.4,rate*mass);
  float melt=fast*smoothstep(.34,.97,grain.w)*smoothstep(8.,31.,t);
  float retained=mix(1.-.61*smoothstep(43.,79.,t),.48+.52*smoothstep(.071,.184,grain.x),fine);
  melt*=retained;
  attributes=vec4(melt,grain.yzw);
  float coverage=min(1.,width/(px*.7));
  life=smoothstep(.0,1.2,t)*coverage*(1.-smoothstep(33.+32.*melt,84.+57.*melt,t));
}`
const fragmentShader=atmosphere+`
varying vec3 p;
varying vec4 attributes;
varying vec2 span;
varying float life;
uniform float packedHDR;
void main(){
  float x=abs(span.x),h=span.y,k=attributes.w;
  float fine=step(1.5,attributes.z);
  if(life<.003||heightAt(p)<0.)discard;
  vec3 delta=p-eye;
  float distance=length(delta);
  vec3 d=delta/distance;
  if(ground(d)<distance)discard;
  // Attenuate material crossing the far side of the vapour column.
  // The thick leading curtain extinguishes low streaks on our side too.
  float r=front(blastAge()),v=rise(blastAge());
  vec3 core=vec3(.128*side*r,.44*v,-.135*r);
  vec2 cap=sphere(d,core,.546*r);
  float depth=max(0.,min(distance,cap.y)-max(0.,cap.x));
  float opacity=life*exp(-depth*12./r)*smoothstep(.46,.91,length(p)/r);
  if(opacity<.003)discard;
  float edge=max(0.,1.-x*x);
  vec4 col=noise4(vec3(h*11.,span.x*2.2,k*82.66));
  vec4 pebble=noise4(vec3(h*57.,span.x*7.,k*37.78));
  float pieces=dot(vec3(col.x,pebble.a,pebble.g),vec3(.47,.34,.19));
  float cool=smoothstep(2.,46.,age);
  float melt=attributes.x;
  float temp=.71+.46*k+.31*pieces-(.64-.344*melt)*cool-.24*h;
  float opacityProfile=smoothstep(.0,.38,h)*(1.-smoothstep(.61,1.,h));
  float seed=attributes.z;
  vec3 lit;
  if(seed<.5){
    float mask=1.-smoothstep(.21,.88,x+.48*(.49-pieces));
    opacity*=.38*mask*opacityProfile*smoothstep(.21,.74,pieces+.09*col.g);
    lit=vec3(.015,.012,.011)+thermal(.62*temp)*(.18+.57*col.b);
  }else if(seed<1.5){
    opacity*=sq(edge)*opacityProfile*smoothstep(.35,.73,pieces)*(.5-.34*cool+.29*melt);
    lit=thermal(temp+.17*col.r)*(.28+.53*pebble.g);
  }else{
    opacity*=edge*(1.-smoothstep(.59,1.,h))*smoothstep(.0,.57,h);
    lit=thermal(temp+.26+.26*k)*(.21+1.37*k*k*k+.68*melt);
  }
  if(packedHDR>.5)lit=sqrt(lit*.03125);
  gl_FragColor=vec4(lit,sat(opacity));
}`
export function ejecta(uniforms:Record<string,T.IUniform>){
  const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
    depthWrite:false,depthTest:false,transparent:true,toneMapped:false,
    side:T.DoubleSide,forceSinglePass:true})
  const mesh=new T.Mesh(streams(),material)
  mesh.frustumCulled=false
  const scene=new T.Scene().add(mesh)
  let primed=false
  return {
    render(renderer:T.WebGLRenderer,camera:T.Camera){
      // Prime the particle buffers before the first contact.
      if(!primed||uniforms.age.value>0)renderer.render(scene,camera)
      primed=true
    },
    dispose(){mesh.geometry.dispose();material.dispose()}
  }
}

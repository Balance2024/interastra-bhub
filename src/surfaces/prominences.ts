import * as T from 'three'
import {magneticRegions} from './magnetism.ts'
import {random} from './parameters.ts'

// As in the trusted Solar renderer, the observer-facing section of each
// filament stays narrow while its path remains three-dimensional. An
// instanced arc fits many strands without a full per-body vertex stream.
function filaments(seed:number){
  const rng=random(seed^0x9a42cb)
  const points:number[]=[],indices:number[]=[]
  const axis:number[]=[],tangent:number[]=[],trace:number[]=[],sway:number[]=[]
  const segments=48
  for(let j=0;j<=segments;j++){
    const q=j*2
    points.push(j/segments,-1,0,j/segments,1,0)
    if(j<segments)indices.push(q,q+1,q+2,q+2,q+1,q+3)
  }
  for(const region of magneticRegions(seed)){
    for(let k=0;k<31;k++){
      axis.push(...region.n)
      tangent.push(...region.e)
      const spread=.52+rng()*.91
      const size=k%7===0 ? .018+.01*rng():.0031+.0052*rng()
      trace.push(region.width*(.84+.29*rng()),region.height*spread,size,60*rng())
      sway.push(region.bend+.22*(rng()-.5),.044*(rng()-.5),.62+rng(),rng()-.5)
    }
  }
  const g=new T.InstancedBufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  for(const [key,values,stride] of [['axis',axis,3],['tangentAxis',tangent,3],['trace',trace,4],['sway',sway,4]] as const){
    g.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(values),stride))
  }
  g.instanceCount=axis.length/3
  g.boundingSphere=new T.Sphere(new T.Vector3(),1.39)
  return g
}
const loopVS=`
uniform vec3 figure;
uniform float phase;
attribute vec3 axis,tangentAxis;
attribute vec4 trace,sway;
varying vec4 ray;
vec3 arc(float u,vec3 across){
  float t=clamp(u,0.,1.)*3.14159265359;
  float h=sin(t);
  float halfWidth=trace.x*cos(t);
  float wave=sin(phase*2.+trace.w+t*3.);
  float kink=.081*sin(6.*t+trace.w+.7*phase)+.039*sin(11.*t+trace.w*.43);
  float billow=trace.y*(.984+.083*wave+kink);
  halfWidth=halfWidth*(1.+.16*h)+trace.y*h*(.214+.19*sway.w);
  float fan=sway.y+h*sway.x*trace.y+h*sway.w*.016*sin(phase+t*4.+trace.w);
  fan+=trace.y*h*kink;
  vec3 dir=normalize(axis+halfWidth*tangentAxis+across*fan);
  return dir*(figure+h*billow-.0017);
}
void main(){
  float u=position.x;
  vec3 across=cross(axis,tangentAxis);
  vec3 p=arc(u,across);
  vec3 d=arc(u+.001,across)-arc(u-.001,across);
  vec3 center=(modelViewMatrix*vec4(p,1.)).xyz;
  vec3 facing=normalize(cross(center,mat3(modelViewMatrix)*d)+vec3(.00000001));
  float width=length(modelViewMatrix[0].xyz)*trace.z*(1.+.238*sin(u*31.+trace.w));
  float prominence=1.-.812*smoothstep(.02,.47,dot(-normalize(center),normalize(mat3(modelViewMatrix)*axis)));
  ray=vec4(u,position.y,trace.w,prominence*sway.z);
  gl_Position=projectionMatrix*vec4(center+facing*width*position.y,1.);
}
`
const loopFS=`
uniform vec3 ground;
uniform sampler2D fine;
uniform float phase,angular;
varying vec4 ray;
void main(){
  float u=ray.x;
  float line=exp(-ray.y*ray.y*27.)+.47*exp(-ray.y*ray.y*4.);
  vec2 coord=vec2(.079*u-.019*sin(phase),ray.z+.0021*sin(u*3.+phase));
  float flux=texture2D(fine,coord).a;
  float mode=.62+.31*sin(phase*3.+ray.z-18.*u)+.27*cos(phase-ray.z+9.*u);
  vec3 cold=vec3(.26,.64,1.);
  vec3 warm=vec3(1.,.295,.064);
  vec3 tint=mix(warm,cold,smoothstep(-.041,.254,ground.b-ground.r));
  float amount=line*ray.w*mode*(.13+1.4*flux*flux)*smoothstep(.039,.168,angular);
  gl_FragColor=vec4(mix(tint,ground,.35*flux),amount*.361);
}
`

export function prominences(seed:number,uniforms:Record<string,T.IUniform>){
  const mesh=new T.Mesh(filaments(seed),new T.ShaderMaterial({
    uniforms,vertexShader:loopVS,fragmentShader:loopFS,transparent:true,forceSinglePass:true,
    blending:T.AdditiveBlending,side:T.DoubleSide,depthWrite:false
  }))
  mesh.renderOrder=2
  return mesh
}

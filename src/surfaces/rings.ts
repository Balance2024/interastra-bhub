import {incidentLight} from './occultation.ts'
import {clamp,mix,random,ramp} from './parameters.ts'
import type {CelestialBody} from '../universe/schema.ts'

type Rings=NonNullable<CelestialBody['rings']>
export function thicknessKm(radius:number,r:Rings){
  return r.thicknessKm??Math.min(.1,radius*1e-5,(r.outerKm-r.innerKm)*.1)
}
export function ringProfile(r:Rings,seed:number,width=4096){
  const rng=random(seed^0xe6f883ab),data=new Uint8Array(width*4)
  const variation=r.variation??.83
  const octaves=[7,19,57,186,527,1952].map(n=>{
    const values=Float32Array.from({length:n+1},()=>rng()-.5)
    return (x:number)=>{
      const u=n*x,i=Math.floor(u)
      return mix(values[i],values[i+1],ramp(0,1,u-i))
    }
  })
  const edges=Array.from({length:19},(_,i)=>({
    centre:rng(),width:i===0 ? .032:i<4 ? .007*rng():.0031*rng(),depth:.55+.45*rng()
  }))
  const tau=-Math.log(Math.max(1-r.opacity,.001))
  for(let i=0;i<width;i++){
    const x=(i+.5)/width,km=mix(r.innerKm,r.outerKm,x)
    const broad=.91*octaves[0](x)+.95*octaves[1](x)+.546*octaves[2](x)
    const fine=.84*octaves[3](x)+.49*octaves[4](x)+.27*octaves[5](x)
    let mass=Math.max(.06,1+variation*(broad+.81*fine))
    for(const edge of edges){
      const y=Math.abs(x-edge.centre)
      const falloff=1-ramp(edge.width*.66,edge.width,y)
      mass*=1-falloff*edge.depth*variation
    }
    const soft=ramp(0,.042,x)*(1-ramp(.89,1,x))
    mass*=.4+.6*soft
    if(r.gaps?.some(([a,b])=>km>=a&&km<=b))mass=0
    // Integrated optical depth at normal and grazing incidence. Mip levels
    // retain the distinction between clear gaps and partially opaque bands.
    data[4*i]=Math.round(255*(1-Math.exp(-tau*mass)))
    data[4*i+1]=Math.round(255*(1-Math.exp(-tau*mass/.14)))
    data[4*i+2]=Math.round(255*clamp(.68+variation*(.29*broad+.227*fine)))
    data[4*i+3]=Math.round(255*clamp(.5+broad*.73))
  }
  return {width,data}
}

export const ringSample=`
uniform vec3 ringAxis;
uniform vec2 ringBand;
uniform sampler2D belt;
uniform float thickness;
vec3 band(float r,float incidence){
  float x=(r-ringBand.x)/max(.00001,ringBand.y-ringBand.x);
  float blur=thickness*(1.-incidence*incidence)/max(.0001,incidence);
  float span=max(fwidth(x),blur/max(.00001,ringBand.y-ringBand.x));
  float lod=log2(max(.01,span*float(textureSize(belt,0).x)));
  vec4 p=textureLod(belt,vec2(x,.5),lod);
  float f=clamp((1./max(incidence,.14)-1.)/6.14286,0.,1.);
  float coverage=mix(p.r,p.g,f)*step(0.,x)*step(x,1.);
  return vec3(coverage,p.ba);
}
float ringBeam(vec3 from,vec3 source){
  if(ringBand.y-ringBand.x<.000001) return 1.;
  float y=dot(source,ringAxis);
  float t=-dot(from,ringAxis)/(abs(y)<.00001 ? .00001:y);
  float radius=length(from+source*t);
  return 1.-.875*step(0.,t)*band(radius,abs(y)).x;
}
`

export const ringVS=`
varying vec3 local;
uniform mat3 turn;
void main(){
  local=turn*position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
// A cylindrical proxy bounds the clumpy slab. Intersect the observer ray
// with the two faces and the outer wall, stop at the oblate planet, then
// integrate opacity only over occupied radii. This also handles a view down
// the ring plane, where a conventional annular polygon has no projected area.
export const ringFS=ringSample+`
varying vec3 local;
uniform vec3 eye;
uniform vec3 figure;
uniform vec3 tint;
${incidentLight}
uniform float slabHeight,coverage;
void main(){
  // A strip narrower than the precision of the scaled GPU coordinates
  // may have equal inner and outer radii after conversion to floats.
  float extent=ringBand.y-ringBand.x;
  if(extent<.000001)discard;
  vec3 ray=normalize(local-eye);
  float facing=dot(ringAxis,ray),incidence=abs(facing);
  vec3 tangent=ray-ringAxis*facing;
  float entry=dot(local,ringAxis);
  vec3 r0=local-entry*ringAxis;
  float top=slabHeight*.5-entry*sign(facing);
  float faceDistance=incidence<.000001?100.:max(0.,top)/incidence;
  // The entering cap is exactly at the top of the proxy. Near the thin
  // limit use the known slab depth to avoid cancellation in dot products.
  if(abs(entry)>.497*slabHeight&&entry*facing<0.)faceDistance=slabHeight/max(.000001,incidence);
  float a=dot(tangent,tangent),b=dot(r0,tangent);
  float c=dot(r0,r0)-ringBand.y*ringBand.y;
  float wallDistance=a<.000001?100.:(sqrt(max(0.,b*b-a*c))-b)/a;
  float span=max(0.,min(faceDistance,wallDistance));
  vec3 q=local/figure,v=ray/figure;
  float b2=dot(q,v),a2=dot(v,v),disc=b2*b2-a2*(dot(q,q)-1.);
  if(disc>0.&&b2<0.)span=min(span,max(0.,(-b2-sqrt(disc))/a2));

  float middle=length(r0+.5*span*tangent);
  float footprint=max(.000001,fwidth(middle));
  float path=span*sqrt(max(0.,a));
  int steps=int(clamp(ceil(path/max(footprint,.0008*extent)),1.,12.));
  float spacing=span/float(steps);
  float lodWidth=max(footprint,path/float(steps));
  float lod=log2(max(.01,lodWidth/extent*float(textureSize(belt,0).x)));
  vec3 dust=vec3(0.);
  float distance=0.;
  for(int k=0;k<12;k++){
    if(k>=steps||dust.x>.995)break;
    float t=spacing*(float(k)+.5);
    float x=(length(r0+t*tangent)-ringBand.x)/extent;
    if(x<0.||x>1.)continue;
    vec4 sampleDust=textureLod(belt,vec2(x,.5),lod);
    float amount=1.-pow(1.-min(.9999,sampleDust.r),spacing/slabHeight);
    float weight=amount*(1.-dust.x);
    dust+=weight*vec3(1.,sampleDust.ba);
    distance+=weight*t;
  }
  if(dust.x<=.0001)discard;
  dust.yz/=dust.x;
  vec3 point=local+ray*(distance/dust.x);
  placeLights(point);
  vec3 base=tint*(.33+1.05*dust.y)*mix(vec3(.79,.896,1.),vec3(1.111,1.,.88),dust.z);
  vec3 color=base*vec3(.061,.071,.096);
  for(int j=0;j<2;j++){
    if(j>=suns)break;
    vec3 l=sunDirection[j];
    vec3 z=point/figure,light=normalize(l/figure);
    float distanceToLimb=length(z+light*max(0.,-dot(z,light)));
    float w=clamp(footprint,.002,.018);
    float direct=smoothstep(1.-w,1.+w,distanceToLimb);
    float mu=dot(l,ringAxis),lit=smoothstep(-.024,.024,-facing*sign(mu));
    float scattering=mix(.83-.42*dust.x,1.,lit)*(.7+.3*smoothstep(.0,.36,abs(mu)));
    float forward=pow(max(0.,dot(l,ray)),15.)*(1.-dust.x);
    color+=base*sunColor[j]*(scattering+.91*forward)*direct;
  }
  gl_FragColor=vec4(color,dust.x*coverage);
}`

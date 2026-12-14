import {incidentLight} from './occultation.ts'
// The stable frame is local to the rotating body. Every vector here is
// already camera-relative. Distances use the body's mean radius as a unit.
export const coordinates=`
const float TAU=6.28318530718;
float sat(float v){return clamp(v,0.,1.);}
float sq(float v){return v*v;}
vec2 spherical(vec3 n){
  return vec2(.5+atan(-n.z,n.x+1e-9)/TAU,.5+atan(n.y,length(n.xz))*2./TAU);
}
float elevation(vec4 sampleValue){return dot(sampleValue.rg,vec2(256./257.,1./257.));}
uniform sampler2D field;
uniform vec3 figure;
uniform float relief;
uniform float level;
uniform float charted;
float displacement(float z){
  float sea=max(0.,level);
  return charted*relief*clamp(level>=0.?2.54*max(0.,z-sea):2.*(z-.5),-1.,1.);
}
varying vec3 local;
`
export const globeVS=coordinates+`
void main(){
  local=position;
  vec3 pos=position*figure;
  if(relief>0.){
    // Use direction for both seam vertices and all equivalent poles.
    float h=elevation(textureLod(field,spherical(position),.6));
    pos+=position*displacement(h);
  }
  gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
}`
export const common=coordinates+`
uniform vec3 eye;
uniform sampler2D albedo;
uniform sampler2D normalTex;
uniform highp sampler3D mist;
uniform sampler2D fine;
uniform vec3 seed;
uniform vec3 ground,highland,accent;
uniform vec2 custom;
uniform float scale;
uniform float airHeight;
${incidentLight}
uniform float detailScale;

// Analytical UV derivatives keep the mip choice continuous across ±180°.
// A polar sample tends toward the last ring's longitudinal average.
vec3 east(vec3 n){
  return normalize(vec3(n.z,0.,-n.x)+vec3(1e-8,0.,0.));
}
vec4 mapped(sampler2D tex,vec3 n){
  vec3 e=east(n),a=cross(n,e);
  vec2 spacing=vec2(1./max(.00001,length(n.xz)),2.)/TAU;
  vec3 x=dFdx(n),y=dFdy(n);
  vec2 u=spacing*vec2(dot(e,x),dot(a,x)),v=spacing*vec2(dot(e,y),dot(a,y));
  return textureGrad(tex,spherical(n),u,v);
}
vec4 triplanar(vec3 n,vec3 p){
  vec3 k=n*n;
  k*=k;k*=k;
  k/=max(.00001,k.x+k.y+k.z);
  return k.x*texture2D(fine,p.yz)+k.y*texture2D(fine,p.zx)+k.z*texture2D(fine,p.xy);
}
vec3 customNormal(vec3 n){
  vec3 tangent=(255.*mapped(normalTex,n).rgb-128.)/127.;
  vec3 e=east(n),up=normalize(n/figure);
  return normalize(up*max(.014,tangent.z)+e*tangent.x+cross(up,e)*tangent.y);
}
vec3 shoulder(vec3 c){
  const float start=.71;
  return min(c,vec3(start))+(1.-start)*(1.-exp(-max(vec3(0.),c-start)/(1.-start)));
}
float grain(){
  return fract(52.982*fract(.06711056*gl_FragCoord.x+.00583715*gl_FragCoord.y))-.5;
}
`

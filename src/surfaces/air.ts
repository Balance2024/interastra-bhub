import {common} from './common.ts'

// Approximate optical depth over a curved horizon. Surface haze and the
// surrounding shell share a colour field in the tangent frame. Near the
// terminator a forward component extends the warm part of the horizon.
export const air=`
uniform vec3 airTint,sunsetTint;
uniform float density,haze;
vec3 airSource(vec3 n,vec3 v,float altitude){
  vec3 c=airTint*vec3(.018,.029,.053);
  for(int i=0;i<2;i++){
    if(i>=suns)break;
    vec3 l=sunDirection[i];
    float incidence=dot(n,l);
    float forward=sat(dot(-v,l));
    float sunward=pow(forward,13.);
    float twilight=exp(-sq((incidence+.066)/.203));
    float sunlit=smoothstep(-.303-.05*altitude,.137,incidence);
    float warm=twilight*(.343+.64*sunward)*(1.-.78*altitude);
    vec3 scattered=mix(airTint,mix(airTint,vec3(1.),.52),exp(-altitude*16.));
    vec3 tint=mix(scattered,sunsetTint*(1.+.46*sunward),warm);
    vec3 glow=sunsetTint*(1.45*pow(forward,94.)+.33*sunward)*twilight;
    c+=sunColor[i]*(tint*sunlit+glow+sunsetTint*.206*twilight);
  }
  return c;
}
vec3 atmosphere(vec3 groundColor,vec3 n,vec3 v,float mu){
  if(density<=0.||airHeight<=0.)return groundColor;
  // Short paths are transparent. The horizon is optically thick even where
  // the sphere's surface is lit only by refracted, forward-scattered light.
  float column=density*(.035+.129*haze)*sqrt(min(4.,airHeight/.016));
  float path=1./sqrt(mu*mu+.00009);
  float optical=1.-exp(-column*path);
  float solar=.32+.68*pow(1.-mu,2.);
  vec3 hazeColor=airSource(n,v,.057+.153*mu)*solar;
  return mix(groundColor,hazeColor,sat(optical)*(1.-.19*mu));
}
`
export const haloVS=`
varying vec3 local;
uniform vec3 figure;
uniform float airHeight;
void main(){
  local=position*(1.+airHeight/figure);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(local*figure,1.);
}`
export const haloFS=common+air+`
void main(){
  vec3 ray=normalize(eye/figure-local);
  vec3 p=local-ray*dot(local,ray);
  vec3 n=normalize(p/figure);
  placeLights(p*figure);
  float altitude=max(0.,(length(p)-1.)*length(normalize(p)*figure)/airHeight);
  float atmosphereDensity=pow(max(.001,density),.72);
  float horizon=(.85*exp(-altitude*6.)+.15*exp(-altitude*3.5))*(1.-smoothstep(.74,1.,altitude));
  vec3 c=airSource(n,normalize(ray*figure),altitude)*horizon*atmosphereDensity;
  // A thin airglow layer is visible around the dark limb.
  float glow=exp(-sq((altitude-.62)*15.));
  c+=airTint.gbr*glow*vec3(.019,.051,.025)*min(1.,density);
  gl_FragColor=vec4(shoulder(c)+grain()*.002,1.);
}`

// Cloud shells are measured in fractions of a body radius. Use the stable
// positive root for a ray starting on the reference ellipsoid. Samples from
// the top down give parallax, self-shadow and ground shadows from two lights.
export const clouds=`
uniform sampler2D weather;
uniform mat2 wind;
uniform float cloudTop,cutoff;
uniform int cloudSteps;

float shell(float mu,float h){
  float q=h*(2.+h);
  return q/(sqrt(mu*mu+q)+mu);
}
vec3 weatherPoint(vec3 p){
  vec3 n=normalize(p);
  n.xz=wind*n.xz;
  return n;
}
float formation(vec3 q,float height,float lod){
  vec3 n=weatherPoint(q);
  vec2 weatherSample=textureLod(weather,spherical(n),lod).rg;
  float mass=weatherSample.r;
  vec4 a=textureLod(mist,n*vec3(6.3,11.2,6.3)+seed,lod+.56);
  vec3 plume=n*(1.+cloudTop*height*.48);
  vec4 b=textureLod(mist,plume*32.73+seed.yzx+vec3(.018,.037,.011)*a.rgb,lod+2.71);
  // Weather fronts organize both the high veil and the lower cloud
  // type, from sheet-like stratus to groups of billowing towers.
  float column=smoothstep(.174,.603,weatherSample.g+.314*(a.a-.5));
  float turbulence=.299*(a.r-.5)+.24*(a.b-.5)+(.125+.348*column)*(b.g-.5)+.103*(b.a-.5);
  // A third, fully three-dimensional edge breakup resolves the bunched
  // tops of cumulus at nadir. Let mipmaps remove it during a wide flyby.
  if(lod<-.12){
    vec3 folds=vec3(.017,.029,.023)*b.rgb;
    vec4 c=textureLod(mist,plume.zxy*169.31+seed.zyx+folds,lod+5.17)-.5;
    turbulence+=(.42+1.22*column)*dot(c,vec4(.078,.094,.123,.073))*(1.-smoothstep(-2.43,-.12,lod));
  }
  // Thick cloud banks still have ragged tops. Compress just the high
  // end of the column so perturbations survive above a solid overcast.
  float surplus=max(0.,mass-cutoff-.083);
  float potential=mass-cutoff-surplus*surplus/(surplus+.111);
  // Convective cells rise above the surrounding high cloud. Stagger
  // their upper limit while leaving the base of a cloud bank continuous.
  float threshold=-.063+(.325-.109*column+.081*(a.g-.5)+.098*(b.b-.5))*height*height;
  float deck=smoothstep(threshold-.043,threshold+.162,potential+turbulence);
  return deck*(1.-smoothstep(.759,1.014,height));
}
float weatherShadow(vec3 n,vec3 l,float incidence,float lod){
  if(cloudTop==0.||incidence<-.155||charted<.5)return 1.;
  float mu=max(.081,incidence);
  vec3 stepper=normalize(l/figure);
  float a=formation(n+stepper*shell(mu,.247*cloudTop),.247,lod);
  float b=formation(n+stepper*shell(mu,.615*cloudTop),.615,lod+.34);
  return 1.-.68*(1.-exp(-1.79*(a+b)))*smoothstep(-.155,-.024,incidence);
}
vec3 cloudBeam(vec3 pos,float h,float lod,vec3 light,vec3 l,float s){
  float window=h<.91 ? .34:1.;
  if(h<.91&&s>-.33){
    float forward=.185+.218*(1.-max(.01,s));
    vec3 ray=normalize(l/figure);
    float front=formation(pos+ray*forward*cloudTop,h+forward*max(.164,s),lod+.31);
    window=mix(.34,exp(-1.89*front),smoothstep(-.33,-.18,s));
  }
  vec3 crown=vec3(.141,.096,.048)*smoothstep(.56,.78,h)*window*smoothstep(-.16,.03,s);
  return light*(.139+.861*window+crown);
}
// The alpha component is the fraction of the original ground radiance
// reaching the eye. A zero input colour isolates the light added by air.
vec4 integrateClouds(vec3 color,vec3 n,vec3 eyeRay,float lod){
  if(cloudTop==0.||charted<.5)return vec4(color,1.);
  vec3 v=normalize(eyeRay/figure);
  float mu=max(0.,dot(n,v));
  float s=suns>0?dot(n,sunDirection[0]):-1.;
  float t=suns>1?dot(n,sunDirection[1]):-1.;
  vec3 ambient=vec3(.019,.028,.052);
  vec3 primary=vec3(0.),secondary=vec3(0.);
  for(int j=0;j<2;j++){
    if(j>=suns)break;
    float sunCos=dot(n,sunDirection[j]);
    float day=smoothstep(-.219,.114,sunCos);
    float high=smoothstep(-.145,.69,sunCos);
    float hazeFactor=pow(sat(dot(-eyeRay,sunDirection[j])),22.);
    float dusk=exp(-sq((sunCos+.036)/.23));
    vec3 light=mix(vec3(.676,.656,.617),sunsetTint*(1.2+.42*hazeFactor),dusk*.82);
    float transmission=ringBeam(n*figure,sunDirection[j]);
    ambient+=sunColor[j]*(.37+.63*transmission)*(vec3(.192,.247,.356)*day+vec3(.121,.144,.121)*high);
    vec3 beam=sunColor[j]*transmission*light*(day*.82+high*.32+dusk*(.28+.41*hazeFactor));
    if(j==0)primary=beam;
    else secondary=beam;
  }
  float transmittance=1.;
  vec3 sum=vec3(0.);
  int count=cloudSteps;
  float slant=1.+.72*(1.-mu);
  float jitter=(.14+.33*(1.-mu))*grain();
  for(int k=0;k<10;k++){
    if(k>=count)break;
    float h=1.-.95*(float(k)+.5+jitter)/float(count);
    vec3 pos=n+v*shell(mu,h*cloudTop);
    float mass=formation(pos,h,lod);
    if(mass<.005)continue;
    float alpha=1.-exp(-mass*slant*8.49/float(count));
    vec3 c=ambient*(.68+.526*h);
    if(suns>0)c+=cloudBeam(pos,h,lod,primary,sunDirection[0],s);
    if(suns>1)c+=cloudBeam(pos,h,lod,secondary,sunDirection[1],t);
    sum+=alpha*transmittance*c;
    transmittance*=1.-alpha;
    if(transmittance<.01)break;
  }
  vec3 high=weatherPoint(n+v*shell(mu,1.07*cloudTop));
  float sweep=textureLod(weather,spherical(high),lod).g;
  vec4 banks=textureLod(mist,high*vec3(4.72,21.14,4.72)+seed,lod+1.27);
  vec4 windShear=textureLod(mist,high*vec3(14.7,81.21,14.7)+seed+.056*banks.gbr,lod+3.76);
  float cirrus=smoothstep(cutoff-.022,cutoff+.283,sweep+.39*(banks.r-.5)+.173*(windShear.r-.5));
  float filaments=smoothstep(.22,.696,.43*banks.g+.27*windShear.b+.30*windShear.r);
  float veil=cirrus*filaments*.331;
  return vec4(mix(sum+color*transmittance,ambient+(primary+secondary)*.812,veil),transmittance*(1.-veil));
}

uniform sampler2D cloudLight;
uniform vec2 cloudPixel;
vec3 skyColumn(vec3 color,vec3 n,vec3 eyeRay,float lod){
  if(cloudPixel.x>0.){
    vec4 layer=texture2D(cloudLight,gl_FragCoord.xy*cloudPixel);
    return color*layer.a+layer.rgb;
  }
  return integrateClouds(color,n,eyeRay,lod).rgb;
}
`

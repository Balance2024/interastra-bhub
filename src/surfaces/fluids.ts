import {common} from './common.ts'
import {air,clouds} from './air.ts'
import {ringSample} from './rings.ts'

export const giantFS=common+ringSample+air+clouds+`
uniform float storms,bands;
uniform float phase;
uniform float iceGiant;
// Longitude repeats an integer number of times. Subtract that part
// before computing gradients and put its true angular derivative back.
vec2 shearField(vec2 uv,vec2 offset,vec2 repeatUV,vec2 dx,vec2 dy){
  return textureGrad(fine,uv*repeatUV+offset,dx*repeatUV+dFdx(offset),dy*repeatUV+dFdy(offset)).ba-.5;
}
// Detached cloud banks sit above the long-lived bands. At the limb
// project a small offset onto the layer, and test the same density in
// the direction of each sun for a soft shadow on the lower atmosphere.
float condensation(vec3 q,vec3 stream,vec3 curl,float lift){
  vec3 banks=mix(q,stream,.37)*vec3(5.53,12.74,5.53)+.47*curl.bgr+seed.yzx;
  vec4 roll=texture(mist,banks)-.5;
  vec3 seam=q*vec3(27.24,50.13,27.24)+.13*roll.rgb+seed.zxy;
  vec4 pile=texture(mist,seam)-.5;
  vec4 crest=texture(mist,q.zxy*115.36+.086*pile.gba+seed)-.5;
  float density=lift+dot(roll,vec4(.39,.18,.08,.05))
    +dot(pile,vec4(.344,.185,.123,.071))+dot(crest,vec4(.144,.117,.094,.053));
  return smoothstep(.183,.545,density);
}
void main(){
  vec3 n=normalize(local),up=normalize(n/figure),eyeRay=normalize(eye-n*figure);
  placeLights(n*figure);
  float mu=sat(dot(up,eyeRay));
  vec3 q=n;
  q.xz=wind*n.xz;
  vec4 fieldState=mapped(field,q);
  float zone=fieldState.r;
  float vortex=charted*(fieldState.g*255.-128.)/127.;
  vec2 warp=(fieldState.ba*255.-128.)/127.;
  vec4 curl=texture(mist,q*vec3(1.74,3.14,1.74)*scale+seed)-.5;
  vec3 e=east(q),t=cross(q,e);
  vec2 jet=charted*.083*TAU*warp*abs(warp);
  vec3 stream=normalize(q+e*jet.x+t*jet.y);
  vec3 tangent=east(stream),north=cross(stream,tangent);
  vec2 rate=vec2(1./max(.01,length(stream.xz)),2.)/TAU;
  vec2 dx=rate*vec2(dot(tangent,dFdx(stream)),dot(north,dFdx(stream)));
  vec2 dy=rate*vec2(dot(tangent,dFdy(stream)),dot(north,dFdy(stream)));
  vec2 uv=spherical(stream);
  float shift=.0087*sin(phase+.41*curl.b)*sin(31.*q.y);
  vec2 offset=vec2(shift+seed.x+.012*curl.g,.0034*curl.r+.0017*curl.b);
  float cap=smoothstep(.665,.936,abs(n.y));
  vec2 flow=shearField(uv,offset*vec2(2.,3.8),vec2(2.,3.8),dx,dy);
  vec2 polar=texture2D(fine,stream.xz*.932+.081*curl.rg+seed.xy).ba-.5;
  flow=mix(flow,polar,cap);
  vec2 foam=shearField(uv,offset*vec2(7.,13.51)+flow*.016,vec2(7.,13.51),dx,dy);
  foam=mix(foam,texture2D(fine,stream.zx*4.67+.12*curl.rg+polar*.046).ba-.5,cap);
  vec2 wisp=shearField(uv,offset*vec2(27.,46.8)+foam*.029,vec2(27.,46.8),dx,dy);
  wisp=mix(wisp,texture2D(fine,stream.zx*19.41+foam*.046).ba-.5,cap);
  float wake=.37*flow.x+.174*flow.y+.183*foam.x+.109*foam.y+.128*wisp.x+.071*wisp.y;
  float crush=abs(vortex);
  float wash=(.63+.266*bands)*wake+.167*curl.b;
  float dye=smoothstep(.112,.893,zone+wash*.51);
  dye=mix(dye,.021+.454*dye+.058*curl.r,iceGiant);
  vec3 base=mix(ground,highland,dye);
  base=mix(base,accent,iceGiant*(.13+.27*smoothstep(.06,.52,curl.g)));
  float strength=smoothstep(.034,.913,crush+.14*wake+.094*curl.b);
  vec3 stain=mix(ground*.81,accent,smoothstep(-.061,.216,vortex));
  base=mix(base,stain,strength*(.966-.363*wash));
  float rim=smoothstep(.17,.559,crush)*(1.-smoothstep(.37,.61,crush));
  float filigree=smoothstep(.028,.319,wake+.272*curl.g);
  base+=highland*(.31*rim*filigree);
  float wisps=(1.33-.71*iceGiant)*wake+.084*curl.g;
  base*=1.+wisps*(.419+.212*bands);
  base=mix(base,highland,cap*(.102+.178*iceGiant)*(1.-strength));
  float lift=.27*curl.r+.557*flow.y+.363*foam.x+.231*wisp.y+.168*(zone-.5)+.19*rim;
  float depth=.00173;
  vec3 toEye=normalize(eyeRay/figure);
  toEye.xz=wind*toEye.xz;
  vec3 parallax=toEye*shell(mu,depth);
  float banks=condensation(normalize(q+parallax),stream,curl.rgb,lift);
  float opacity=custom.x>.5?0.:storms*(.58+.41*iceGiant);
  vec3 tops=mix(highland,vec3(.958,.985,1.),.59+.34*iceGiant);
  if(custom.x>.5)base=mapped(albedo,n).rgb*(1.+.43*wisps);
  vec3 normalDirection=custom.y>.5?customNormal(n):up;
  vec3 c=mix(base,tops,banks*opacity)*vec3(.034,.047,.075);
  for(int i=0;i<2;i++){
    if(i>=suns)break;
    vec3 l=sunDirection[i];
    float incidence=dot(up,l),cosine=dot(normalDirection,l);
    float diffuse=.5*(cosine+sqrt(cosine*cosine+.00475));
    float twilight=smoothstep(-.16,.287,incidence);
    float shade=ringBeam(n*figure,l);
    vec3 light=sunColor[i];
    vec3 toSun=normalize(l/figure);
    toSun.xz=wind*toSun.xz;
    vec3 shadow=toSun*shell(max(.068,incidence),depth);
    float blocked=condensation(normalize(q+shadow),stream,curl.rgb,lift);
    float transmission=1.-.418*opacity*blocked;
    vec3 deck=mix(base*transmission,tops*(1.17-.24*blocked),banks*opacity);
    vec3 direct=deck*(.935*pow(diffuse,.575)*smoothstep(-.28,.085,incidence)+.115*twilight);
    direct+=mix(base,airTint,.61)*.146*twilight*pow(1.-mu,3.);
    c+=direct*light*shade;
  }
  float spread=sqrt(length(dFdx(n))*length(dFdy(n)))*float(textureSize(field,0).x)/TAU;
  c=skyColumn(c,n,eyeRay,log2(max(.012,spread)));
  c=atmosphere(c,up,eyeRay,mu);
  gl_FragColor=vec4(shoulder(c)+grain()*.005,1.);
}`

// A wavelength-compressed, optically filtered photosphere. The colour
// follows the stellar temperature, while convection stays in the rotating
// frame. The sky pass handles glare and the much larger angular corona.
export const starFS=common+`
uniform float phase,angular;
uniform vec3 laneColor,grainColor,hotColor;
void main(){
  vec3 n=normalize(local),up=normalize(n/figure);
  vec3 v=normalize(eye-n*figure);
  float mu=sat(dot(v,up));
  vec4 activity=mapped(field,n);
  float region=activity.r;
  vec3 p=n*scale;
  vec3 t=vec3(sin(phase),cos(phase),sin(2.*phase))*.027;
  vec4 cells=texture(mist,p*2.16+seed+t*.47)-.5;
  vec4 current=texture(mist,p*4.47+cells.yzx*.043+t)-.5;
  vec4 filaments=texture(mist,p*12.14+current.xyz*.061-t)-.5;
  vec4 grains=texture(mist,p*32.79+seed.yzx+filaments.yzx*.079+t)-.5;
  vec4 heat=texture(mist,p*65.87+cells.grb*.031-grains.rgb*.041+t*.32)-.5;
  float flow=.47*current.r+.35*filaments.b+.176*cells.g;
  // Cooler suspended filaments trace long curved seams between diffuse
  // regions. Break the spines into short segments with the finer cells.
  vec3 ion=p*vec3(.41,.64,.41)+seed.zxy+.048*cells.xyz+.009*current.zxy;
  vec4 fieldLines=texture(mist,ion+t*.09)-.5;
  float spine=fieldLines.r+.016*filaments.g;
  float sampleWidth=max(.001,fwidth(spine));
  float veil=(1.-smoothstep(.002,.031+sampleWidth,abs(spine)))*min(1.,.025/sampleWidth);
  veil*=smoothstep(.11,.342,fieldLines.g+.062*cells.r+.14*flow);
  float penumbra=charted*activity.b*(1.+.398*filaments.g+.31*grains.b);
  float activeField=charted*activity.a;
  // Coherent arcs anchored to both magnetic footpoints. Filter the
  // narrowest loops before the surface is too small to resolve them.
  float arc=activity.g*51.+4.35*cells.g+2.64*current.r+sin(phase+flow);
  float visible=1.-smoothstep(1.28,3.17,fwidth(arc));
  float strands=pow(.5+.5*cos(arc+1.59*filaments.g),4.);
  float network=activeField*(.43+.51*strands*visible+.46*filaments.g+.62*current.b);
  float plasma=dot(heat+grains,vec4(.46,.41,.31,.18));
  float granules=smoothstep(.032,.287,abs(plasma));
  float limb=1.-mu;
  float light=.373+.365*region+.158*flow+.154*filaments.r+.122*grains.g;
  light+=.15*fieldLines.r+.047*fieldLines.b-.141*veil*(1.-.67*activeField);
  light+=.092*heat.r+.084*(granules-.34)+.123*cells.g;
  light+=network*(.244+.19*flow+.17*limb);
  light-=.42*sat(penumbra);
  light*=.625+.375*pow(mu,.71);
  light=clamp(light,0.,1.);
  vec3 c=mix(laneColor,grainColor,smoothstep(.123,.565,light));
  c=mix(c,hotColor,smoothstep(.431,.814,light));
  c*=1.-.68*smoothstep(.56,.88,penumbra);
  c+=ground*pow(limb,8.)*(.156+.15*flow+.145*network);
  c*=.973+.056*granules;
  if(custom.x>.5)c=mapped(albedo,n).rgb*(.73+.487*light);
  float filterStrength=smoothstep(.01,.084,angular);
  c=mix(ground*1.31,c,filterStrength);
  gl_FragColor=vec4(clamp(c,vec3(0.),vec3(1.)),1.);
}`

import {field} from './field.ts'
import {throughDeck} from './descent.ts'

// The planet is already shaded in display space. Recover its approximate
// radiance for the extra illumination, shadow and cloud displacement.
export const light=field+throughDeck+`
uniform sampler2D sky,volume;
uniform float packedHDR,shutter,lastAge;
uniform mat3 lastToSite;
uniform vec3 lastEye,lastBody;
uniform mat3 previousSpin;
uniform vec2 lastProjection;
// Mix adjacent, staggered samples in compressed radiance. Resolving the
// volume before the fine ejecta preserves sharp fragments and the limb.
vec4 readGas(vec2 p){
  vec4 s=texture2D(volume,p);
  s.rgb=packedHDR>.5?s.rgb*5.656854:sqrt(s.rgb);
  return s;
}
vec4 gas(){
  vec4 core=readGas(uv0);
  if(age< -14.&&entry<=0.)return vec4(0);
  vec2 pitch=1./vec2(textureSize(volume,0));
  vec4 a=readGas(uv0+pitch*vec2(.61,.58))+readGas(uv0-pitch*vec2(.61,.58));
  vec4 b=readGas(uv0+pitch*vec2(-.58,.61))+readGas(uv0-pitch*vec2(-.58,.61));
  vec4 c=readGas(uv0+pitch*vec2(-.14,2.15))+readGas(uv0-pitch*vec2(-.14,2.15));
  vec4 e=readGas(uv0+pitch*vec2(2.15,.14))+readGas(uv0-pitch*vec2(2.15,.14));
  vec4 fine=core*.31+(a+b)*.1725;
  vec4 wide=(c+e)*.25;
  vec4 smoothGas=mix(fine,wide,.11);
  // Recover the folds in the pressure wall and the sparks behind
  // semitransparent ash after temporal accumulation has converged.
  float recover=(.063+.078*detail)*smoothstep(1.3,6.,age);
  smoothGas.rgb=max(vec3(0.),smoothGas.rgb+recover*(fine.rgb-wide.rgb));
  smoothGas.rgb*=smoothGas.rgb;
  return smoothGas;
}
vec3 under(vec3 d,vec3 c){
  float t=blastAge();
  float plane=ground(d);
  vec3 p=eye+d*min(plane,9000.);
  float dist=length(p.xz);
  float blast=shock(t);
  vec3 az=vec3(p.x,0.,p.z)/max(.01,dist);
  float radius=blast*surge(az,dot(az,normalize(inbound*vec3(1,0,1))),t);
  float r=dist/max(radius,1.);
  float dust=front(t);
  float at=smoothstep(.0,.38,t);
  float heat=exp(-t*.027);
  vec3 flame=vec3(1.,.48,.17);
  float groundHit=1.-step(9000.,plane);
  if(groundHit>.5){
    float cloud=smoothstep(.17,.87,c.b+.22*c.r);
    vec3 target=p-emitter;
    float sh=length(target);
    float intensity=entry*(1.-at)*5420./(3400.+sh*sh);
    c+=vec3(1.,.53,.264)*intensity*(.073+cloud*.29);
    if(age>0.&&age<16.&&dist<295.){
      float glow=0.;
      for(int i=0;i<blocks;i++){
        float elapsed=age-sites[i].w;
        float span=length(p-sites[i].xyz);
        if(elapsed>0.){
          float radius=radii[i],ageKm=radius+elapsed*12.;
          float sleeve=g((span-ageKm)/(.72*radius+2.+.97*elapsed));
          float pulse=exp(-.53*elapsed)*smoothstep(0.,.197,elapsed);
          glow+=pulse*(.52*sleeve+1.37/(1.+sq(span/(4.9*radius))));
        }
      }
      c+=vec3(.92,.54,.28)*glow*(.19+.45*cloud)*(1.-smoothstep(178.,295.,dist));
    }
    if(t>0.){
      // Compression deforms the existing clouds instead of drawing a
      // perfect circle. Behind the front the deck is obscured by fallout.
      vec3 f=noise4(p*.012).rgb-.5;
      vec3 z=noise4(p*.063+f*.7).rgb-.5;
      float mask=1.-smoothstep(.54,.895,r+.052*f.r+.087*z.g);
      float edge=r-1.006+.029*f.g+.018*z.r;
      vec3 toCrest=normalize(stretch(p-centre))*6371.-airWave.xyz;
      float rangeToWave=length(toCrest);
      float air=pulse(airWave,waveTrack,toCrest/max(.01,rangeToWave));
      float depth=(air-rangeToWave)/bandWidth(airWave.w);
      float strength=smoothstep(30.,115.,airWave.w);
      float scatter=g((depth-1.72+.46*f.r+.72*z.b)*.338);
      // A narrow change in refractive index bends the view of the
      // cloud layer just ahead of the wall, fading back into still air.
      if(strength>.0&&abs(depth)<1.4){
        vec3 outward=toCrest/max(1.,rangeToWave);
        vec3 stepRay=(outward-d*dot(outward,d))*toSite;
        vec2 deflect=stepRay.xy+stepRay.z*(2.*uv0-1.)*projection;
        float density=g((depth+.47+.32*z.r+.24*f.g)*3.9);
        vec2 bend=deflect*(.0026+.0013*z.b)*density/projection;
        vec2 coords=clamp(uv0+bend,.0,1.);
        c=mix(c,textureLod(sky,coords,0.).rgb,strength*density*.79);
      }
      c*=1.-.32*strength*g((depth+.09+.49*f.b+.56*z.g)*1.01);
      c+=mix(vec3(.051,.072,.111),vec3(.164,.194,.24),solar())*
        scatter*(.49+f.b*.38+.43*z.r)*strength;
      vec3 lava=noise4(p*.011+.21*f).rgb;
      float coarse=dot(lava,vec3(.65,.23,.12));
      float fissure=1.-smoothstep(.0,.063,abs(.49-coarse+.073*z.g));
      float melt=1.-smoothstep(.69,1.13,dist/(4.+112.*(1.-exp(-.049*t)))+.44*f.g);
      float fire=sat(.22+coarse+.29*z.r+.54*fissure);
      vec3 crust=vec3(.078,.034,.025)*(.71+fire)+thermal((.66+.48*melt+.48*fissure)*fire);
      vec3 drift=vec3(p.x,0.,p.z)/max(.1,dist);
      vec4 fan=noise4(drift*89.+up*(r*7.+.39*z.r)+f*.42);
      vec4 dustBands=noise4(drift*327.+up*(r*11.)+fan.xyz*.82);
      float gouge=sat(1.79*fan.b+.81*dustBands.r-1.2+.33*z.g);
      vec3 ejecta=vec3(.278,.153,.08)*(.74+.53*f.b+.37*z.g)*(.56+.44*solar());
      ejecta+=vec3(.57,.214,.061)*gouge*gouge*(.51+.65*heat);
      c=mix(c,mix(ejecta,crust,melt),mask*at);
      // Soot and recondensing silicate flow down the lower flanks.
      // The fine streaks are tied to the ground under each moving fan.
      if(depth>.0&&r>.46){
        vec3 flow=az*15.7+up*(1.26*r-.28*log(1.+t));
        vec4 stem=noise4(flow+.35*f);
        vec4 forks=noise4(flow*4.87+.91*stem.brg+.37*z.bgr);
        float ridges=.56*stem.r+.21*forks.g+.36*fan.b+.22*dustBands.a;
        float down=dot(az,waveTrack);
        float swath=smoothstep(.48,.94,ridges+.13*down+.11*z.g);
        float end=.91+.34*swath+.21*stem.b+.11*down;
        float ash=(1.-smoothstep(.64,end,r+.16*f.b+.17*z.r))*(.19+.8*swath);
        float shade=sat(.32+f.r+.4*z.g+.21*stem.g+.31*fan.r);
        vec3 hot=vec3(.594,.281,.124)*heat+vec3(.104,.047,.023);
        vec3 silt=vec3(.161,.158,.168)*(.21+.66*solar())+hot*.51;
        c=mix(c,silt*(.48+.82*shade),ash*strength*smoothstep(.62,3.8,depth));
        float tendril=smoothstep(.74,1.22,ridges+.37*fan.r+.08*z.r-.17);
        c+=hot*(.5+1.3*shade)*tendril*ash*strength*smoothstep(.25,2.4,depth);
      }
      // Occlude the low Sun with the rising column. As it spreads,
      // shadows on the unbroken cloud tops extend far beyond the front.
      float cover=shadeFromPlume(p+dust*(.112*f+.06*z),dust,rise(t));
      c*=1.-cover*.64*solar()*at;
      // Skylight through the shock and raking light across the unbroken
      // ocean between the blast and the ship.
      float range=28.+.68*dust;
      float falloff=1./(1.+sq(dist/range));
      float power=at*(.74+.67*heat)+flash*10.;
      c+=flame*power*falloff*(.49+.89*cloud);
      c*=1.-.24*at*g((edge+.063)/.094)*(.82+.43*f.g);
    }
  }
  return c;
}
// Reproject this spot on the rotating planet into the previous
// physical camera. Integrate a short exposure as the long lens pans.
// The ship, tracked rock, ejecta and instrument text stay independent.
vec3 exposure(vec2 uv,vec3 d,float rockAngle,float r){
  vec3 c=texture2D(sky,uv).rgb;
  float dt=age-lastAge;
  if(shutter==0.||dt<=.001||dt>.084)return c;
  float distanceKm=ground(d);
  vec3 rayLast=(d+(eye-lastEye)/distanceKm)*lastToSite;
  if(rayLast.z>=-.15)return c;
  vec2 previous=.5-.5*rayLast.xy/(rayLast.z*lastProjection);
  vec2 travel=(previous-uv0)*(shutter/dt);
  if(age<5.){
    float span=r*(1.45+2.24*smoothstep(-5.46,-.19,age));
    travel*=smoothstep(.9*span,1.19*span,rockAngle);
  }
  vec2 resolution=vec2(textureSize(sky,0));
  float pixels=length(travel*resolution);
  if(pixels<.41||pixels>96.)return c;
  travel*=min(1.,10.4/pixels);
  vec3 sum=c*c;
  for(int i=1;i<=4;i++){
    vec2 offset=(float(i)/9.)*travel;
    vec3 a=textureLod(sky,uv+offset,0.).rgb,b=textureLod(sky,uv-offset,0.).rgb;
    sum+=a*a+b*b;
  }
  return mix(c,sqrt(sum/9.),smoothstep(.41,1.58,pixels));
}
// Reproject the visible point on the tumbling rock into the last
// photo. Give only the close flyby a short shutter. At the silhouette
// use the tangent depth for samples just beyond the edge. The hull
// composites separately and stays sharp as the rock passes behind it.
vec4 passage(vec4 stone,vec2 piece,vec3 d){
  float dt=age-lastAge;
  if(shutter<=0.||dt<.001||dt>.084||age> -18.)return stone;
  vec3 relative=body-eye;
  float distanceKm=length(relative);
  if(distanceKm>352.)return stone;
  float depth=stoneRange(uv0);
  if(depth>=1e5)depth=dot(relative,d);
  vec3 previous=(lastBody-lastEye+previousSpin*(d*depth-relative))*lastToSite;
  if(previous.z>=-.1)return stone;
  vec2 uv=.5-.5*previous.xy/(previous.z*lastProjection);
  vec2 track=(uv-uv0)*(.79*shutter/dt);
  float span=length(track*vec2(textureSize(sky,0)));
  float weight=smoothstep(.62,1.83,span)*(1.-smoothstep(248.,352.,distanceKm));
  if(weight<=.0)return stone;
  track*=crop.xy*min(1.,11.2/span)/9.;
  vec4 integral=stone;
  for(int i=1;i<=4;i++){
    vec2 delta=track*float(i);
    integral+=textureLod(stoneColor,piece-delta,0.);
    integral+=textureLod(stoneColor,piece+delta,0.);
  }
  return mix(stone,integral/9.,weight);
}
// Deflect the background very slightly through the compressed air.
vec2 refraction(vec3 d){
  vec3 axis=-normalize(inbound),o=eye-body;
  float dotRay=dot(d,axis);
  float s=clamp((dot(o,axis)-dot(o,d)*dotRay)/max(.001,1.-dotRay*dotRay),-3.,196.);
  vec3 p=dot(d,axis*s-o)*d+o;
  vec3 away=p-axis*s;
  float dist=length(away);
  if(dist>48.)return vec2(0.);
  vec3 skyDir=(away*toSite)/max(1.,dist);
  vec3 q=p*.107-inbound*age*.024;
  vec4 cell=noise4(q),fine=noise4(q*4.1+cell.bgr);
  float flow=smoothstep(.0,1.,entry)*(1.-smoothstep(.0,.52,age))*exp(-s*.015);
  float wall=g((dist-15.8-s*.061+4.2*(cell.r-.5))/(3.7+.035*s));
  float shimmer=g((dist-16.)/14.)*(1.-smoothstep(38.,48.,dist));
  vec2 tilt=skyDir.xy*(.31+.33*cell.x)*wall;
  tilt+=shimmer*((cell.gb-.5)*.44+(fine.ra-.5)*.27);
  return tilt*flow/(2.*projection*length(body-eye));
}
void main(){
  vec3 d=ray();
  float t=blastAge();
  float at=smoothstep(.0,.25,t);
  float dist=length(eye);
  vec2 sampleUV=uv0;
  if(entry>0.&&age<.52)sampleUV+=refraction(d);
  vec3 focus=normalize(vec3(0.,.31*rise(t),0.)-eye);
  float camera=1.-.37*entry*(1.-at)-.55*at*(.46+.54*exp(-t*.027));
  float rockAngle=length(d-normalize(body-eye));
  float r=a/length(body-eye);
  vec3 c=exposure(sampleUV,d,rockAngle,r);
  float visible=smoothstep(r*.79,r*1.04,rockAngle);
  if(age>0.||visible>.0)c=mix(c,under(d,c),max(at,visible));
  // Only the atmosphere between the visible facets and the observer
  // can obscure this surface. The ground pass stays behind the rock.
  vec2 piece=onStone(uv0);
  if(inFrame(piece)){
    vec4 s=vec4(0);
    vec2 stepXY=min(.25*crop.xy/vec2(textureSize(sky,0)),.5/vec2(textureSize(stoneColor,0)));
    s+=textureLod(stoneColor,piece-stepXY,0.);
    s+=textureLod(stoneColor,piece+stepXY,0.);
    s+=textureLod(stoneColor,piece+vec2(stepXY.x,-stepXY.y),0.);
    s+=textureLod(stoneColor,piece+vec2(-stepXY.x,stepXY.y),0.);
    s=passage(s*.25,piece,d);
    c=3.*s.rgb+c*(1.-s.a);
  }
  c*=camera;
  vec4 fog=gas();
  float arc=length(d-focus);
  vec3 veil=vec3(1.,.31,.062)*
    (.046*entry*exp(-max(0.,rockAngle-r)*44.)+
    (.061*at*exp(-t*.035))*exp(-arc*dist/(56.+.61*front(t))));
  c=c*c*(1.-fog.a)+fog.rgb+veil;
  // Short sensor overload, then the exposure settles down on molten
  // material. Individual contacts appear at the feet of the fragments.
  float core=length(d+normalize(eye));
  if(age>0.&&age<12.&&core<.42){
    float light=0.;
    for(int i=0;i<blocks;i++){
      float t=age-sites[i].w;
      if(t<=0.||t>7.)continue;
      float span=length(d-normalize(sites[i].xyz-eye))*dist;
      float energy=smoothstep(0.,.14,t)*exp(-t*1.14);
      light+=energy*exp(-span/(radii[i]*(1.21+1.12*sat(t))));
    }
    c+=vec3(.724,.382,.127)*light*(1.-smoothstep(.362,.42,core))*(.35+.65*transmissionAt(uv0,2.));
  }
  // Begin with a small source at ground level. The optical bloom
  // spreads across the glass only as material leaves the surface.
  float spread=smoothstep(.24,.87,t);
  float flare=(.53*spread*exp(-core*5.7)+24.*exp(-core*mix(245.,47.,spread)));
  c+=vec3(1.,.823,.592)*flash*flare;
  // Stochastic rounding avoids visible terraces in dark skies on GPUs
  // with eight-bit render targets only. Keep the pattern fixed per pixel.
  if(packedHDR>.5)c=sqrt(max(c,vec3(0.))*.03125)+(random(gl_FragCoord.yx)-.5)/255.;
  gl_FragColor=vec4(c,1.);
}`

export const lens=field+`
uniform sampler2D image;
uniform float packedHDR;
uniform vec2 size;
vec3 radiance(vec2 uv,float level){
  vec3 c=textureLod(image,uv,level).rgb;
  return packedHDR>.5?32.*c*c:c;
}
vec3 scatter(vec2 uv,float level){
  vec2 o=exp2(level)/size;
  vec3 c=radiance(uv,level)*2.;
  c+=radiance(uv+o*vec2(.65,.47),level);
  c+=radiance(uv-o*vec2(.65,.47),level);
  c+=radiance(uv+o*vec2(-.47,.65),level);
  c+=radiance(uv-o*vec2(-.47,.65),level);
  return max(c/6.-vec3(.37),vec3(0));
}
void main(){
  vec3 c=radiance(uv0,0.);
  vec3 bloom=.042*scatter(uv0,2.25)+.064*scatter(uv0,4.13)+.082*scatter(uv0,5.87)+.073*scatter(uv0,7.18);
  vec3 source=age<sites[0].w?emitter:vec3(0.);
  vec3 d=ray(),centerDir=normalize(source-eye);
  vec3 frame=(d-centerDir)*toSite;
  float x=abs(frame.x),y=abs(frame.y);
  float bright=(flash+entry*entry*.016)*smoothstep(.05,.89,dot(d,centerDir));
  float anamorphic=bright*exp(-y*193.)*exp(-x*4.96);
  float phi=atan(frame.y,frame.x);
  float star=pow(abs(cos(5.*(phi+.172))),69.)*exp(-length(frame)*27.);
  c+=vec3(.55,.64,.93)*anamorphic+vec3(1.,.53,.31)*star*bright*.21;
  c+=bloom*vec3(1.14,.84,.73);
  // Gentle highlight shoulder with enough latitude for luminous yellow
  // and white in the same column. Keep the blacks of the flight renderer.
  vec3 shoulder=vec3(.44);
  c=min(c,shoulder)+.56*(1.-exp(-max(c-shoulder,vec3(0.))*1.61));
  c=sqrt(max(c,vec3(0)));
  c*=1.-.111*dot(uv0-.5,uv0-.5);
  c+=.009*(random(gl_FragCoord.xy)-.5);
  gl_FragColor=vec4(c,1.);
}`

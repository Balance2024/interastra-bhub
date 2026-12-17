import {pressure} from './impact/pressure.ts'
import {solarDisk} from './impact/eclipse.ts'

// Weather in the local, spinning frame of Earth. The satellite layer
// controls distribution. Synthetic cells, high cirrus, wind and the low
// pressure centre complete the field. The weather is not a live forecast.
export const weatherAxes=`
vec2 worldUV(vec3 n){return vec2(.5+atan(-n.z,n.x)/(2.*PI),.5+asin(clamp(n.y,-.999999,.999999))/PI);}
vec3 tangentEast(vec3 n){return normalize(vec3(n.z,0.,-n.x)+vec3(.0000001,0.,0.));}
`

// Sample the same unperturbed weather in the Earth material and the
// elevated pressure wall. Share the map, volume, storm and wind inputs.
export const cloudField=`
uniform highp sampler3D mist;
uniform sampler2D stormMap;
uniform vec3 motion;
uniform sampler2D clouds;
uniform vec3 storm;
uniform float weather;
// Two registered MODIS passes drive the eye wall, rain bands and upper
// outflow independently. The synthetic low-pressure centre can be in
// either hemisphere. Circulation direction follows its latitude.
vec3 vortex(vec3 d,float high){
  vec3 east=tangentEast(storm);
  vec2 p=vec2(dot(d,east),dot(d,cross(storm,east))*sign(storm.y))/.049;
  float r=length(p);
  float spin=.378-weather*.000098;
  float shear=.56*sin(weather*.000159)*exp(-r*2.);
  float angle=spin+.473*log(1.+2.*r)+shear+high*(.263+.322*sin(.000086*weather));
  float a=cos(angle),b=sin(angle);
  return vec3(mat2(a,b,-b,a)*p,r);
}
float cyclone(vec3 n,vec4 cell,float level){
  vec3 d=n-storm;
  // The rain bands fade out completely at 1.874 tangent radii.
  // For unit directions chord² = 2 - 2 sqrt(1 - (.049 * 1.874)²).
  // Skip the surrounding collar before the expensive volume fetches.
  if(dot(d,d)>.0085)return 0.;
  if(textureSize(stormMap,0).x>1){
    vec3 flow=vortex(d,0.);
    float r=flow.z;
    vec2 st=vec2(.5)+flow.xy*.34+.004*(cell.ba-.5)*smoothstep(.07,.71,r);
    vec2 depth=textureLod(stormMap,st,max(0.,level+2.45)).rg;
    float core=smoothstep(.029,.059,r);
    float wall=1.-smoothstep(.074,.133,r);
    float band=.843*depth.r+.157*depth.g;
    float veins=band-dot(textureLod(stormMap,st,max(3.48,level+4.4)).rg,vec2(.843,.157));
    float theta=atan(flow.y,flow.x)+2.34*log(1.+3.21*r);
    float angle=theta+.297*(cell.b-.5)+.39*depth.g+.273*depth.r;
    float feeder=.5+.5*cos(4.*angle+.682*sin(3.*theta+.5*depth.r));
    float line=.5+.5*cos(9.*angle+.664*sin(2.*theta-.56*depth.g));
    float main=feeder*feeder;
    float tuft=textureLod(mist,vec3(flow.xy*.46,.244),max(0.,level+1.025)).b;
    // Advect filaments with the actual rain bands. Retain long clear slots
    // between the bands instead of filling every low pressure column.
    float bend=theta+.47*(tuft-.5)+.11*(cell.a-.5)+.055*(cell.r-.5)+.149*depth.g;
    vec3 fiber=vec3(.753*vec2(cos(bend),sin(bend)),1.342*r+.214*tuft);
    vec4 ribbons=textureLod(mist,fiber,max(.46,level+1.655));
    float curl=.56*(ribbons.b-.5)+.27*(ribbons.a-.5);
    float deck=.021+.086*exp(-r*r*2.63)+.181*band*band+.247*band;
    deck+=.362*main+.205*line*line+.332*(tuft-.5)+.251*(cell.b-.5);
    deck+=.799*veins+.33*curl;
    float feather=1.-smoothstep(.226,1.874,r);
    return sat(core*max(deck,wall)*feather);
  }
  level=max(0.,level-.39);
  vec3 e=tangentEast(storm);
  vec2 p=vec2(dot(d,e),dot(d,cross(storm,e)))/.049;
  float r=length(p);
  float a=atan(p.y,p.x)+sign(storm.y)*(2.16*log(1.+r*3.16)-weather*.000071);
  vec2 q=vec2(cos(a),sin(a))*r;
  vec2 st=vec2(.593,.369)+q*vec2(.048,.096);
  float canopy=textureLod(clouds,st,level).r;
  float feeder=textureLod(clouds,st*3.7,level+1.4).r;
  vec4 curls=textureLod(mist,vec3(q*.493,1.27),max(0.,level+.6));
  float drift=curls.b-.5;
  float wave=a+.488*drift+.082*cell.b+.332*canopy+.132*feeder;
  float mainBand=.5+.5*cos(wave*4.+.51*sin(3.*a));
  float filament=.5+.5*cos(wave*9.+.42*sin(2.*a));
  float body=1.-smoothstep(.03,.74,r);
  float eye=smoothstep(.027,.053+.017*drift,r);
  float wall=1.-smoothstep(.069,.194,r);
  float deck=.087+.199*body+.332*wall+.307*mainBand*mainBand+.254*filament*filament;
  deck+=.423*canopy+.268*feeder+.52*drift+.444*(curls.r-.5)+.326*(cell.b-.5);
  return sat(eye*deck*(1.-smoothstep(.018,1.913,r)));
}

// The satellite mosaic repeats east to west only. The polar rows at
// opposite ends are unrelated. Where the fine repeats would join them,
// carry the same flow across the join using a mid-latitude sample.
float weatherDetail(vec2 uv,float level){
  float edge=.5-abs(fract(uv.y)-.5);
  if(edge>=.123)return textureLod(clouds,uv,level).r;
  float across=textureLod(clouds,uv+vec2(.32,.638),level).r;
  if(edge<=.044)return across;
  return mix(across,textureLod(clouds,uv,level).r,smoothstep(.044,.123,edge));
}

// A sample returns local condensate, high frequency breakup and storm
// coverage. The noise volume is evaluated in true 3D so that its structures
// remain attached to the rotating planet as the ship moves over them.
vec3 cloudAt(vec3 p,float level){
  vec3 q=normalize(p);
  p.xz=mat2(motion.x,-motion.y,motion.y,motion.x)*p.xz;
  // The impact renderer supplies a tiled 96³ field in place of the
  // neutral texel. Warp scales from 30 km weather down to 2 km cells.
  // The smallest structures must stay larger than a slant ray's stride.
  bool volume=textureSize(mist,0).x>1;
  vec4 eddy=vec4(.5),field=vec4(128./255.),detail=field;
  if(volume){
    eddy=textureLod(mist,p.zxy*.00124,max(0.,level+.84));
    vec3 curl=(eddy.xyz-.5)*.074;
    field=textureLod(mist,p*.00494+curl,max(0.,level+1.94));
    detail=textureLod(mist,p.yzx*.01573+.031*(field.brg-.5)+curl,max(0.,level+3.17));
  }
  vec3 drifter=normalize(p);
  vec2 uv=worldUV(drifter);
  float cover=textureLod(clouds,uv,max(0.,level)).r;
  vec2 threads=uv*vec2(9.,4.5)+vec2(0.,.143)+.002*(field.ba-.5);
  float cumulus=weatherDetail(threads,max(0.,level+2.76));
  float polar=smoothstep(.803,.972,abs(q.y));
  if(polar>.001){
    // A polar azimuthal projection takes over before longitude pinches.
    // Two independent samples crossfade. Interpolating UVs instead would
    // drag the texture sideways through the transition band.
    vec2 cap=(q.y>0.?vec2(.634,.627):vec2(.183,.244))+drifter.xz*vec2(.159,.318);
    vec2 broken=cap*vec2(9.,4.5)+vec2(0.,.143)+.002*(field.ba-.5);
    cover=mix(cover,textureLod(clouds,cap,max(0.,level)).r,polar);
    cumulus=mix(cumulus,weatherDetail(broken,max(0.,level+2.76)),polar);
  }
  float zone=exp(-dot(q-storm,q-storm)*226.);
  float typhoon=cyclone(q,field,level);
  float turbulence=.29*(field.b-.5)+.26*(field.a-.5);
  if(volume)turbulence=.21*(field.b-.5)+.148*(field.a-.5)+.18*(eddy.g-.5)+.15*(eddy.a-.5);
  float shape=cover*(.935+.37*cumulus)+.265*cumulus+turbulence+.004;
  shape*=.809+.185*field.r;
  shape=max(shape*(1.-zone*.96),typhoon);
  float erosion=.319*(field.r-.5)+.248*(field.g-.5)+.293*(detail.r-.5)+.163*(detail.g-.5);
  if(volume){
    shape+=.017*(1.-zone);
    erosion=.27*(field.r-.5)+.21*(field.g-.5)+.164*(detail.r-.5)+.115*(detail.g-.5);
  }
  return vec3(shape,erosion*(1.-.262*smoothstep(.035,.495,typhoon)),typhoon);
}
`

export const cloudDeck=`
${cloudField}
uniform int cloudSteps;
uniform int cloudExtra;
uniform vec4 eventSource;
uniform vec4 eventWave;
uniform vec3 eventTrack;
${pressure}
uniform vec3 eventTint;
uniform vec4 caster;
uniform mat3 shadowFrame;
${solarDisk}
float sunBlocked(vec3 point,float incidence){
  if(caster.w<=0.||incidence<-.05)return 0.;
  vec3 relative=shadowFrame*(point*figure-caster.xyz);
  return caster.w*smoothstep(-.05,.046,incidence)*occultation(relative);
}

// Optional finite light above Earth. Unlike sunlight its direction,
// visibility over the horizon and strength vary from column to column.
vec4 incident(vec3 p){
  if(eventSource.w<=0.)return vec4(0.);
  vec3 offset=eventSource.xyz-p;
  float d2=max(1.,dot(offset,offset));
  vec3 dir=offset*inversesqrt(d2);
  float visible=smoothstep(-.069,.142,dot(dir,normalize(p)));
  return vec4(dir,visible*eventSource.w/(41700.+d2));
}

// Positive intersection distance to a concentric shell, in kilometres.
// This form stays well-conditioned at small altitudes and grazing angles.
float shellPath(float mu,float h){
  float a=6371.*mu,b=h*(12742.+h);
  return b/(sqrt(a*a+b)+a);
}

// Inverse advection through a passing pressure front. Displace the
// weather itself along the local tangent. Compressed columns pile up,
// then stretch into sparse radial strips over the scoured surface.
// Return the strength of the crest and the loss of cloud in its wake.
vec2 sweep(inout vec3 p){
  float radius=eventWave.w;
  if(radius<=0.)return vec2(0.);
  vec3 up=normalize(p);
  vec3 line=6371.*up-eventWave.xyz;
  float span=length(line);
  float width=bandWidth(radius);
  if(span>radius+3.7*width)return vec2(0.);
  float lag=pulse(eventWave,eventTrack,line/max(.01,span))-span;
  if(lag < -1.32*width)return vec2(0.);
  float start=smoothstep(28.,90.,radius);
  vec3 outwards=(line-up*dot(up,line))/max(.01,span);
  float h=length(p)-6371.;
  vec4 cell=textureLod(mist,p*.00173,0.)-.5;
  float depth=lag/width+.45*cell.g+.13*cell.a+.029*(h-6.);
  float press=smoothstep(-.57,.38,depth)*(1.-smoothstep(.47,1.57,depth));
  float swept=smoothstep(-.42,1.27,depth);
  float lift=start*press*(1.+.64*cell.r);
  float slide=width*start*swept*(1.18+.035*h+.37*cell.b);
  vec3 path=p-outwards*slide;
  // Thinner filaments travel further than the surviving low cloud.
  vec3 tangent=cross(up,outwards);
  float curl=cell.b*1.17+cell.g*.64+cell.r*.52;
  vec3 swirled=path+outwards*(.59*lag)+tangent*(curl*width*.38);
  vec4 shred=textureLod(mist,swirled*.00357,0.)-.5;
  float strands=smoothstep(-.12,.42,shred.g+.51*shred.b+.48*cell.r);
  float loss=smoothstep(.49,2.97,depth+1.63*cell.b);
  float torn=1.-smoothstep(4.5,10.7,depth);
  float gaps=loss*(.732+.39*cell.g-.42*strands*torn);
  path+=tangent*slide*(.4*curl+.37*shred.g)*loss;
  p=path-up*lift*3.1-outwards*(.39*slide*strands);
  return vec2(lift,gaps*start);
}

vec3 columnAt(vec3 p,float level){
  vec2 force=sweep(p);
  vec3 air=cloudAt(p,level);
  air.r+=force.x*(.37+.24*air.r);
  air.r=air.r*(1.-.76*force.y)-.16*force.y;
  return air;
}
float condensate(vec3 sampleAt,float km){
  float h=km/12.8;
  float coverage=sampleAt.r+.716*sampleAt.g;
  float base=.123+h*.429+h*h*.346;
  float core=smoothstep(base-.03,base+.284,coverage);
  return core*(.68+.32*sat(coverage))*(1.-smoothstep(.812,1.07,h));
}
float sunlightThrough(vec3 pos,float h,float incidence,float level,vec3 direction){
  float gain=max(.111,incidence);
  float reach=1.97+2.76*(1.-gain);
  if(h+reach*gain>=13.7)return 1.;
  vec3 nearest=columnAt(pos+direction*reach,level+.21);
  float tau=(cloudExtra>0?1.84:2.23)*condensate(nearest,h+reach*gain);
  // A second, wider sample allows a high bank to shade nearby low cells
  // and separates the illuminated rims from the cool cloud interiors.
  if(cloudExtra>0&&h+9.*gain<12.5){
    float span=reach*2.83;
    vec3 bank=columnAt(pos+direction*span,level+1.12);
    tau+=1.143*condensate(bank,h+span*gain);
  }
  return exp(-tau);
}
// Optical depth, and integrated illumination. Front-to-back transmittance
// lets the higher bright anvils obscure the low clouds at a different rate.
vec4 airColumn(vec3 l,vec3 eye,float mu,float inc,float level,float lights){
  vec3 p=l*6371.;
  vec3 sum=vec3(0.);
  float transmittance=1.;
  float stormStrength=0.;
  float slant=1.+.43*(1.-mu);
  float day=smoothstep(-.516,.065,inc);
  float highSun=smoothstep(-.2,.68,inc);
  float nearAngle=pow(max(0.,dot(-eye,localSun)),21.);
  float pale=smoothstep(-.515,-.165,inc);
  vec3 skylight=vec3(.022,.042,.082)+vec3(.168,.224,.319)*pale+vec3(.184,.202,.186)*highSun;
  vec3 beam=mix(vec3(.792,.696,.567),vec3(.688,.64,.58),day)*pale;
  beam=mix(beam,vec3(1.392,.756,.294)*pale,pow(nearAngle,.52)*(1.-highSun));
  float grazing=(1.-highSun)*pale;
  float limb=smoothstep(.023,.262,mu);
  float distanceAtSix=shellPath(mu,6.);
  vec4 localLight=incident(p+eye*distanceAtSix);
  bool deep=textureSize(mist,0).x>1;
  vec3 seed=fract(vec3(gl_FragCoord.xyx)*vec3(.1031,.103,.0973));
  seed+=dot(seed,seed.yzx+33.33);
  float phase=fract((seed.x+seed.y)*seed.z)-.5;
  // With no light on the layer only weak sky fill and attenuation of
  // city lights remain. Sample the same column with longer optical steps.
  // Keep full vertical resolution over populated areas for fine attenuation.
  int samples=inc<-.463&&lights<.044&&localLight.w<.01?min(6,cloudSteps):cloudSteps;
  // The sharply sheared cloud tops cross the oblique rays much faster.
  // Vary the interval continuously. Weight the final partial cell by
  // the remaining length so there is no ring at a sample-count change.
  vec3 offset=l-storm;
  float swell=(1.-smoothstep(.0037,.0092,dot(offset,offset)))*(1.-smoothstep(.378,.632,mu));
  float count=float(samples)+(samples>=10?float(cloudExtra)*swell:0.);
  float stride=12./count;
  for(int i=0;i<24;i++){
    float weight=min(1.,count-float(i));
    if(weight<=0.)break;
    // Spread sample positions within the integration bins so thin upper
    // decks don't draw repeated steps along the horizon.
    float jitter=mix(.672,.093,smoothstep(.267,.833,mu));
    float h=13.23-1.04*stride*(float(i)+weight*(.5+phase*jitter));
    float dist=mix(distanceAtSix,shellPath(mu,h),.24+.76*limb);
    vec3 at=p+eye*dist;
    vec3 shape=columnAt(at,level);
    float a=condensate(shape,h);
    if(a>.002){
      float through=pale>.003?sunlightThrough(at,h,inc,level,localSun):1.;
      float thin=shape.g+.5;
      vec3 diffuse=skylight*(.713+.301*sat(.118*h)+.124*thin);
      float rimGlow=pow(through,1.65)*sat(h*.193)*grazing;
      vec3 direct=beam*(.078+.848*through+.121*thin);
      direct*=1.+.179*shape.b;
      direct+=vec3(.151,.126,.091)*smoothstep(4.5,10.8,h)*pale;
      direct+=vec3(.125,.063,.016)*rimGlow;
      direct+=vec3(.222,.155,.087)*pale*smoothstep(.187,.74,shape.b)*through;
      if(deep){
        diffuse*=.76+.39*through;
        direct*=.86+.39*through;
      }
      // Occlude the beam at each height along the slant path. A high,
      // bright anvil can remain in sunlight as the lower deck darkens.
      if(caster.w>0.){
        float shade=sunBlocked(at,inc);
        direct*=1.-shade;
        diffuse*=1.-vec3(.62,.52,.36)*shade;
      }
      if(localLight.w>.007){
        float path=sunlightThrough(at,h,dot(localLight.xyz,l),level,localLight.xyz);
        direct+=eventTint*localLight.w*(.013+.965*path+.047*thin)*(.58+.061*h);
      }
      float opacity=1.-exp(-a*slant*(.794-.025*h)*stride*weight);
      sum+=transmittance*opacity*(diffuse+direct);
      transmittance*=1.-opacity;
      stormStrength=max(stormStrength,shape.b);
      if(transmittance<.013)break;
    }
  }
  // Thin cirrus above the driven layer. Advect it at a different rate.
  vec3 iceAt=p+eye*shellPath(mu,12.);
  vec2 sheared=sweep(iceAt);
  vec3 icePoint=normalize(iceAt);
  vec2 ice=worldUV(icePoint);
  float sheet=textureLod(clouds,ice+vec2(motion.z,.0),max(.0,level)).r;
  float strands=weatherDetail(vec2(ice.x*14.,ice.y*7.)+vec2(.3,motion.z),max(0.,level+3.46));
  float polar=smoothstep(.803,.972,abs(icePoint.y));
  if(polar>.001){
    vec2 cap=(icePoint.y>0.?vec2(.634,.627):vec2(.183,.244))+icePoint.xz*vec2(.159,.318);
    sheet=mix(sheet,textureLod(clouds,cap+vec2(motion.z,0.),max(0.,level)).r,polar);
    strands=mix(strands,weatherDetail(cap*vec2(14.,7.)+vec2(.3,motion.z),max(0.,level+3.46)),polar);
  }
  // Fine high ice follows a broad zonal flow. The 3D coordinates wrap
  // all the way around Earth without a discontinuity at the date line.
  vec3 jet=icePoint*vec3(3.42,20.43,3.42);
  jet.y+=.306*sin(18.*icePoint.x+8.*icePoint.z)+motion.z;
  jet.xz+=vec2(2.,-1.)*motion.z;
  vec3 breeze=deep?textureLod(mist,icePoint.zxy*4.43,max(.0,level+1.8)).xyz-.5:vec3(0.);
  vec4 streak=textureLod(mist,jet+.257*breeze,max(.0,level+2.59));
  float shear=deep?smoothstep(.437,.846,.65*streak.b+.35*streak.a):smoothstep(.416,.772,.58*streak.b+.42*streak.a);
  float plume=.42*sheet+.244*strands;
  float veil=sat(.21*sheet*(.48+1.3*strands)+.038*strands+shear*(.021+plume))*(1.-.731*stormStrength);
  vec3 d=icePoint-storm;
  if(dot(d,d)<.0082&&textureSize(stormMap,0).x>1){
    vec3 flow=vortex(d,1.);
    vec2 st=vec2(.5)+flow.xy*.264;
    vec2 high=textureLod(stormMap,st,max(0.,level+2.32)).rg;
    float thin=.32*high.g+.214*high.r;
    float theta=atan(flow.y,flow.x)+3.19*log(1.+flow.z*2.77);
    vec4 eddy=textureLod(mist,icePoint*36.,max(0.,level+3.05));
    theta+=.16*(eddy.b-.5)+.075*(eddy.a-.5)+.072*(high.r-high.g);
    vec3 ribbon=vec3(cos(theta),sin(theta),1.32*flow.z+.12*eddy.r);
    vec4 fibers=textureLod(mist,ribbon*.966,max(0.,level+1.13));
    float stroke=smoothstep(.24,.818,.738*fibers.b+.262*fibers.a);
    float wisps=sat(thin*(.196+.794*stroke+.413*strands+.394*(eddy.b-.5)))*smoothstep(.047,.147,flow.z);
    float mixIn=1.-smoothstep(1.06,1.833,flow.z);
    veil=mix(veil,.21*veil+wisps,mixIn);
  }
  veil=sat(veil*(1.+.52*sheared.x)*(1.-sheared.y));
  float shade=sunBlocked(iceAt,inc);
  sum=mix(sum,skylight*(1.-.39*shade)+beam*.705*(1.-shade)+eventTint*(.58*localLight.w),veil);
  return vec4(sum,1.-transmittance*(1.-veil));
}
float cloudShadow(vec3 l,float inc,float level){
  if(inc<-.393)return 0.;
  float reach=max(.112,inc);
  vec3 p=l*6371.;
  float a=condensate(columnAt(p+localSun*shellPath(reach,2.28),level+.31),2.28);
  float b=condensate(columnAt(p+localSun*shellPath(reach,6.02),level+.57),6.02);
  float c=condensate(columnAt(p+localSun*shellPath(reach,9.8),level+.79),9.8);
  return 1.-exp(-2.47*(a+b+c));
}
`

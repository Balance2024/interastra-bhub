import {pressure} from './pressure.ts'
import {breaker} from './breaker.ts'
import {descent} from './descent.ts'
import {eclipse} from './umbra.ts'
import {radius} from './event.ts'
import {blocks} from './fracture.ts'

// Local distances are in km. All effects, including the high altitude
// wake, are clipped to the first intersection with the rotating ellipsoid.
export const atmosphere=`
uniform highp sampler3D field;
uniform mat3 toSite;
uniform vec3 eye,centre,pole,sun,body,inbound,entryEnd,emitter;
uniform vec2 projection;
uniform float age,entry,flash,side,detail;
uniform vec4 crop,airWave;
uniform vec3 waveTrack;
${pressure}
uniform vec2 depthToKm;
uniform sampler2D stoneColor;
uniform highp sampler2D stoneDepth;
vec2 onStone(vec2 uv){return ((uv*2.-1.)*crop.xy+crop.zw)*.5+.5;}
bool inFrame(vec2 p){return crop.x>0.&&max(abs(p.x-.5),abs(p.y-.5))<.49999;}
float stoneRange(vec2 uv){
  vec2 p=onStone(uv);
  if(!inFrame(p))return 1e5;
  float z=textureLod(stoneDepth,p,0.).r;
  if(z>=1.)return 1e5;
  return length(vec3((2.*uv-1.)*projection,1.))/(depthToKm.x+z*depthToKm.y);
}
const vec3 up=vec3(0,1,0);
const float R=6378.1366;
const float a=${radius.toFixed(1)};
const int blocks=${blocks};
uniform vec4 heads[blocks],tails[blocks],sites[blocks];
uniform float radii[blocks];
const float PI=3.1415926536;
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float g(float x){return exp(-x*x);}
vec3 stretch(vec3 p){return p+pole*(.00336409*dot(pole,p));}
float ground(vec3 d){
  vec3 ro=stretch(eye-centre),rd=stretch(d);
  float b=dot(ro,rd),q=dot(rd,rd);
  float h=b*b-q*(dot(ro,ro)-R*R);
  return h<0.||b>0.?1e5:(-b-sqrt(h))/q;
}
vec2 sphere(vec3 d,vec3 c,float r){
  vec3 o=eye-c;
  float b=dot(o,d),h=b*b-dot(o,o)+r*r;
  if(h<=0.)return vec2(1e5,-1.);
  return -b+vec2(-1,1)*sqrt(h);
}
vec4 noise4(vec3 p){return textureLod(field,p/128.,0.);}
vec3 thermal(float heat){
  // Deep ruby to amber, white hot silicate vapour, electric blue core.
  float h=max(heat,0.);
  vec3 c=vec3(1.31*h*h,.51*h*h*h*h,.102*h*h*h*h*h*h);
  return min(vec3(36.),c);
}
float random(vec2 p){return fract(52.982*fract(.06711056*p.x+.00583715*p.y));}
float heightAt(vec3 p){
  return length(stretch(p-centre))-R;
}
// The leading chip reaches the surface first. Only the main body
// powers the expanding curtain and the large air front.
float blastAge(){return max(0.,age-sites[0].w);}
float front(float t){return 9.7+11.2*t*pow(1.+.075*t,-.65);}
float shock(float t){return 10.2+17.3*t*pow(1.+.06*t,-.55);}
float rise(float t){return 8.5+13.3*t*pow(1.+.042*t,-.716);}
// The oblique entry launches a faster surge downrange. Angular
// variations are shared by the air column and the layer it compresses.
float surge(vec3 az,float radial,float t){
  float x=az.x*side,y=az.z;
  float a=2.*x*y,b=x*x-y*y;
  float lobes=(a*a-b*b)*x+2.*a*b*y;
  float rough=.018*lobes+.013*(a*y+b*x)+.016*a;
  return 1.+(.122-.06*smoothstep(26.,105.,t))*radial+rough;
}
float solar(){return smoothstep(-.23,.12,sun.y);}
// Optical shadow of the tilted ejecta column. The same shadow falls
// on the ground, the low inner flow and the much faster weather front.
float shadeFromPlume(vec3 p,float width,float height){
  vec3 down=normalize(vec3(inbound.x,0.,inbound.z));
  vec3 delta=down*(width*.27)+up*(height*.455)-p;
  float along=dot(sun,delta);
  vec3 side=delta-sun*max(.0,along);
  side.y*=width/height;
  float margin=length(side)/width;
  float penumbra=.17+.133*sat(along/(3.*width));
  return (1.-smoothstep(.51-penumbra,.51+penumbra,margin))*smoothstep(.0,width*.68,along);
}
`
export const field=atmosphere+`
varying vec2 uv0;
vec3 ray(){return normalize(toSite*vec3((2.*uv0-1.)*projection,-1.));}
`

export const volume=field+`
uniform float packedHDR,lastAge,jitterPhase,lastWave;
uniform mat3 lastToSite;
uniform vec3 lastEye,lastBody;
uniform vec2 lastProjection;
uniform sampler2D history;
uniform highp sampler3D cells;
vec4 rolls(vec3 p){
  vec4 r=textureLod(cells,p*.125,0.);
  return vec4(r.rgb*2.-1.,r.a-.489);
}
const mat3 twist=mat3(.0,.8,.6,-.8,.36,-.48,-.6,-.48,.64);
vec3 color;
float T,distanceKm,moment;
void deposit(vec3 source,float depth){
  float alpha=1.-exp(-depth);
  moment+=T*alpha*distanceKm;
  color+=T*source*alpha;
  T*=1.-alpha;
}

// The hot layer leading the intact mass, then the larger common wake.
// Follow the trajectory back to the top of the atmosphere. Coordinate
// the smoke in the Earth frame so it remains in the air after contact.
void arrival(vec3 d,float farPlane,float jitter){
  if((age<0.&&entry<=0.)||age>=37.)return;
  float t=blastAge();
  float left=1.-smoothstep(14.,37.,t);
  float speed=length(inbound);
  vec3 axis=-inbound/speed;
  vec3 start=t>0.?entryEnd:body;
  float train=clamp(166./max(.19,axis.y),302.,642.);
  float upper=clamp(train+min(age,0.)*speed,4.,train);
  vec3 o=eye-start;
  float along=dot(d,axis),pos=dot(o,axis);
  // Intersect the finite cylinder of disturbed air analytically. This
  // gives useful spatial resolution even when looking across the trail.
  vec3 q=o-axis*pos,v=d-axis*along;
  float c=max(dot(v,v),.000001),b=dot(q,v);
  float bound=32.+upper*.084+1.62*t;
  float hit=b*b-c*(dot(q,q)-bound*bound);
  if(hit<=0.)return;
  vec2 span=(-b+vec2(-1.,1.)*sqrt(hit))/c;
  if(abs(along)>.0001){
    vec2 extent=(vec2(-21.,upper)-pos)/along;
    span.x=max(span.x,min(extent.x,extent.y));
    span.y=min(span.y,max(extent.x,extent.y));
  }
  float hot=entry*(1.-smoothstep(.01,1.07,t));
  float split=.63*smoothstep(-5.46,-2.33,age);
  float end=min(farPlane,span.y);
  if(age<5.)end=min(end,stoneRange(uv0));
  float begin=max(0.,span.x);
  if(begin>=end)return;
  float samples=mix(detail>1.?156.:mix(63.,121.,detail),mix(24.,42.,detail),smoothstep(.0,2.,t));
  float count=ceil(samples*clamp((end-begin)/106.,.37,1.));
  float stepKm=(end-begin)/count;
  vec3 east=normalize(cross(axis,up)),north=cross(east,axis);
  float exposure=age<0.?smoothstep(.0,.48,entry):1.;
  float cool=exp(-t*.48);
  float burst=g((age+5.12)/.67)+.88*g((age+3.54)/.71)+.61*g((age+1.95)/.62);
  float dense=max(smoothstep(.16,.91,entry),smoothstep(-.28,.0,age));
  float breakup=split*(1.-smoothstep(.02,1.12,t));
  float openSeams=smoothstep(-5.64,-3.87,age);
  float glare=(.327+.161*burst+.112*split)*hot;
  for(int i=0;i<156;i++){
    if(float(i)>=count||T<.009)break;
    distanceKm=begin+(float(i)+jitter)*stepKm;
    vec3 p=o+distanceKm*d;
    float s=dot(p,axis);
    float depth=max(0.,s),sWorld=s-speed*min(age,0.);
    float lag=depth/speed+t;
    float f=depth/upper;
    float head=1.-smoothstep(5.,53.,depth);
    float decay=sq(1.-smoothstep(.0,1.,f));
    vec2 r=vec2(dot(p,east),dot(p,north));
    // Light shear, buoyancy and radial dilution in the older train.
    r-=vec2(.49*sin(.044*sWorld+.28*t),.61+.105*cos(sWorld*.048))*lag;
    float width=13.29+.043*depth+t*.84;
    r.x-=.03*depth*sin(.035*sWorld+.17*t);
    // A thin standoff layer wraps the windward surface and flares
    // out along the flank. Trail width follows the age of the gas.
    float u=length(vec3(r,min(0.,s+.69)*1.024))/width;
    u-=.093*smoothstep(-11.,12.,s)*(1.-smoothstep(12.,59.,s));
    if(u>1.55)continue;
    vec3 coord=vec3(r/width*2.6,sWorld*.022);
    coord.y-=.186*lag;
    vec4 n=noise4(coord);
    vec4 m=noise4(twist*(coord*3.8+.73*n.rgb));
    vec4 k=noise4(coord*11.7+1.52*m.bgr);
    vec4 fine=noise4(vec3(r/width*57.,s*.296+.7*age)+.83*k.brg);
    float rough=dot(vec4(n.r,m.b,k.y,fine.b)-.5,vec4(.65,.32,.185,.117));
    // As the outer plates fail, gas escapes between them and the
    // original pressure layer loses coherence, beginning at the flanks.
    vec2 radial=r/max(1.,length(r));
    vec4 vent=noise4(vec3(radial*7.4,s*.061+age*.43)+.53*m.grb);
    float plume=smoothstep(.34,.96,.55*vent.a+.49*vent.g+.18*fine.x);
    float leak=(.18+.82*split)*plume*head*smoothstep(-12.,5.,s);
    float bow=u+rough*(.321+.48*split+1.07*(1.-head)+.17*min(t,2.));
    bow-=leak*(.12+.25*burst)+.062*(vent.r-.5)*head;
    float skin=g((bow-.996)/(.044+.18*(1.-head)+.031*split));
    float inside=1.-smoothstep(.632,1.1,bow);
    float jet=smoothstep(.31,.86,.52*m.x+.25*k.r+.33*fine.a);
    float trail=smoothstep(-2.,26.,s);
    float forward=1.-smoothstep(-10.,10.,s);
    float pressure=skin*(.184+1.76*forward)*(1.-.99*split)*head*(.31+1.34*jet);
    pressure*=1.-smoothstep(.27,.87,leak)*.91;
    float life=exp(-lag*(.75+.49*n.b));
    float strands=pow(max(0.,.47*m.g+.23*k.a+.42*fine.r),3.);
    float wake=(.62*skin+.74*inside)*(.21+.95*jet+1.46*strands)*trail;
    // An uneven scarf of incandescent gas peels off the rock. The
    // streaks stretch along the path, crossing the slower corkscrew.
    vec2 drift=(n.ba-.5)*(.33+1.16*trail)+(.48+1.29*trail)*(m.rb-.5);
    vec4 flow=noise4(vec3(r*1.51+drift,sWorld*.081-1.42*age));
    float ripped=smoothstep(.552,.927,.62*flow.a+.25*fine.a+.29*flow.x+.33*rough);
    float scarf=g((bow-.916)*3.07)*ripped*trail*(1.-split*.913)*(.44+.71*n.a);
    // Two vortices linger behind the flow. Twist and dilute them with
    // age. Shadowed soot is visible against even the brightest clouds.
    float theta=.021*sWorld-.48*log(1.+lag)+2.4*rough;
    vec2 curl=vec2(cos(theta),sin(theta))*.48;
    vec2 streamP=r/width+.31*(m.bg-.5)+.19*(k.zy-.5);
    float thread=g(length(streamP-curl)*3.3)+.72*g(length(streamP+curl)*2.91);
    float soot=thread*smoothstep(4.,46.,depth)*smoothstep(.21,.7,m.a+.43*rough+.28*fine.r);
    float retained=.62+1.34*exp(-lag*.053);
    float ink=(.017*wake*jet+.063*soot)*exposure*retained*(.18+.82*dense);
    // Sheared-off sheets roll up along the edge of the common wake.
    // Advect them downstream while the fragments punch through.
    vec3 puffs=vec3(r/width*10.+.81*m.xy+1.59*(n.bg-.5),sWorld*.047+.689*age);
    vec4 ridge=noise4(puffs+.87*k.brg);
    vec4 fold=noise4(vec3(puffs.xy*3.82,puffs.z*4.72)+1.29*ridge.rgb);
    float brightRind=smoothstep(.44,.88,ridge.r*.59+fold.x*.52+.136*fine.g);
    float tongueFlow=g((bow-1.03-.133*(fold.b-.5))*5.96)*smoothstep(-7.,18.,s);
    float rip=tongueFlow*(.29+.88*brightRind)*(.12+.63*plume+.43*ripped);
    float sheet=rip*(1.-.85*split)*exposure*life*(.52+burst*.64);
    float density=(pressure*.147*hot*hot+(wake*.025*jet+.091*scarf)*life*exposure+.18*sheet)*decay*left;
    density+=ink*left*(1.-smoothstep(.22,.97,f))*(.33+.67*smoothstep(-10.6,-5.,age));
    if(density<.002)continue;
    float tongue=smoothstep(.18,.83,.22*n.b+.28*m.g+.35*k.y+.27*fine.y);
    float h=glare*(1.84+.85*jet+1.93*strands+1.2*forward);
    vec3 ion=vec3(.374,.912,1.4)*skin*(.69+3.47*forward)*exposure;
    vec3 emit=ion*(.47+1.18*hot)+thermal(h+.46*hot)*vec3(1.,.88,.612);
    emit*=life*(.16+.98*skin+.62*tongue);
    // Vent the flanks as the plates separate. The core keeps most
    // of its mass and continues to carry a common bow shock.
    emit*=1.-.994*breakup;
    // Dark gaps open between the jets as the common bow falls apart.
    // Seen almost along the track, even a thin sheet can hide the core.
    float shear=1.-smoothstep(14.,64.,depth);
    float holes=smoothstep(.17,.72,.51*n.r+.51*m.g-.27*strands);
    float thin=1.-.82*openSeams*holes*shear;
    density*=thin;
    emit+=thermal(.98+1.31*brightRind+.36*jet)*vec3(1.,.62,.32)*sheet*(.18+1.63*ripped+.77*leak);
    emit+=vec3(.117,.38,1.34)*skin*pressure*(1.-.7*split)*jet*hot;
    emit+=thermal(.62+.76*hot+1.31*ripped)*vec3(1.,.631,.34)*scarf*life*(.22+.61*burst)*(.53+1.19*tongue);
    vec3 dust=mix(vec3(.097,.132,.196),vec3(.26,.108,.063),cool);
    dust*=.24+.64*solar()+.86*exp(-t*.096);
    dust+=vec3(.201,.31,.5)*skin*(.28+.72*solar());
    dust+=vec3(.46,.183,.056)*exp(-t*.12)*exp(-depth*.014);
    float bright=smoothstep(.31,.81,.38*n.g+.44*m.r+.26*k.x+rough);
    emit+=dust*(.038+.28*jet+1.61*strands)*(.28+.91*bright);
    emit+=vec3(.38,.446,.58)*bright*bright*(.32+.8*solar())*soot;
    emit+=vec3(1.,.23,.046)*soot*exp(-lag*.61)*(.33+hot*1.93)*(.27+1.1*strands);
    // A translucent ionised rim precedes the denser incandescent wake.
    emit=mix(emit*.36+ion*1.45,emit,dense);
    density*=.45+.55*dense;
    emit*=thin*(1.-.44*smoothstep(16.,77.,s)*soot);
    float buried=smoothstep(.74*rise(t)-18.,rise(t)+20.,s+25.*rough);
    density*=smoothstep(-21.,-16.3,s)*(1.-smoothstep(1.32,1.54,u));
    density*=mix(1.,buried,smoothstep(0.,1.36,t))*max(.06,1.+1.7*rough);
    deposit(emit,density*stepKm*(1.-.36*breakup));
  }
}

// Individual contacts along the last stretch of the track. A compact
// downrange jet rolls over a hot basal surge. Suppress each volume when
// it is swallowed by the main excavation curtain.
void contacts(vec3 d,float farPlane,float jitter){
  if(age< -1.||age>18.)return;
  float r=front(blastAge());
  vec2 zone=sphere(d,vec3(0.),239.);
  if(zone.x>farPlane||zone.y<0.)return;
  vec3 down=normalize(vec3(inbound.x,0.,inbound.z));
  for(int i=0;i<blocks;i++){
    vec3 point=sites[i].xyz;
    float t=age-sites[i].w;
    if(t<=0.||t>15.)continue;
    float separation=length(point);
    float exposed=1.-smoothstep(.0,.52,blastAge())*(1.-smoothstep(.67*r,1.38*r,separation));
    if(exposed<=.002)continue;
    float size=pow(radii[i]/4.55,.64);
    float reach=(4.12+9.17*t*pow(1.+.196*t,-.72))*size;
    float depth=(1.14+.44*sin(3.37*float(i)))*reach;
    vec3 plume=point+.31*depth*up+.27*reach*down;
    vec2 limits=sphere(d,plume,1.6*reach);
    float end=min(min(farPlane,limits.y),stoneRange(uv0));
    if(limits.x>=end)continue;
    float steps=detail>1.?56.:38.;
    float stepKm=(end-limits.x)/steps;
    float heat=exp(-t*.4/size);
    float energy=exposed*smoothstep(0.,.176,t)*(1.-smoothstep(7.,15.,t));
    vec3 seed=vec3(float(i)*17.42,-1.19*log(1.+t),t*.15);
    for(int j=0;j<56;j++){
      if(float(j)>=steps||T<.008)break;
      distanceKm=limits.x+(float(j)+jitter)*stepKm;
      vec3 p=eye+distanceKm*d-point;
      float height=p.y/depth;
      vec3 q=p/reach-down*(.2+.624*height);
      vec3 coord=q*4.1+seed;
      vec4 n=noise4(coord);
      vec4 m=noise4(twist*coord*3.61+n.bgr);
      vec4 z=noise4(coord*11.97+1.29*m.rgb);
      float grain=.46*(n.x-.5)+.39*(m.g-.5)+.27*(z.r-.5);
      float dist=length(p.xz)/reach;
      float base=length(vec2(dist,height*3.84));
      float jet=length(vec3(q.xz*(2.29-height*1.04),(height-.36)*1.44));
      float f=min(jet,base)+grain;
      float mass=1.-smoothstep(.57,1.04,f);
      float spray=g((dist-.77-.53*height+grain*.39)*5.16)*
        (1.-smoothstep(.073,.48,height+.36*grain))*smoothstep(.32,.75,m.a+.32*z.y);
      float temp=.623+1.72*heat+1.22*m.r+2.11*grain+.41*z.y-.88*f-.71*height;
      temp*=1.-.74*spray;
      vec3 emit=thermal(temp)*(.21+.59*heat)+vec3(.236,.114,.074)*z.g;
      emit+=vec3(.51,.338,.22)*spray*(.8+.7*z.a);
      deposit(emit,(mass+spray)*11.3*stepKm/reach*energy);
    }
  }
}

// The hot expanding cap, narrow core and the denser excavation curtain
// have different velocity fields. Sample them along the same optical path.
void eruption(vec3 d,float farPlane,float jitter){
  float t=blastAge();
  if(t<=0.)return;
  float radius=front(t);
  float height=rise(t);
  float shockR=shock(t);
  float energy=sat(t*.54);
  float loft=smoothstep(3.,26.,t);
  float cool=1.-exp(-.056*t);
  float late=smoothstep(6.,62.,t);
  float invSize=1./radius;
  float invHeight=1./height;
  vec3 down=normalize(vec3(inbound.x,0.,inbound.z));
  // The blast front outruns the main cloud at low altitudes.
  vec2 skirts=sphere(d,vec3(0),max(1.32*shockR,1.48*height));
  float end=min(farPlane,skirts.y);
  float start=max(0.,skirts.x);
  if(start>=end)return;
  float lower=-48.-shockR*shockR*.5/R;
  float upper=1.34*height;
  if(abs(d.y)>.0001){
    vec2 layer=(vec2(lower,upper)-eye.y)/d.y;
    start=max(start,min(layer.x,layer.y));
    end=min(end,max(layer.x,layer.y));
  }
  if(start>=end)return;
  float samples=detail>1.?152.:mix(56.,114.,detail);
  float count=ceil(samples*clamp((end-start)*invSize*.71,.37,1.));
  float stepKm=(end-start)/count;
  float stepUnit=stepKm*invSize;
  vec3 warm=vec3(1.,.54,.27);
  float day=solar();
  float time=log(1.+t)+.019*t*smoothstep(8.,55.,t);
  // Hot gas races up the core. Condensing material piles up in
  // slower billows at the head as the ballistic sheets pull ahead.
  float capAge=smoothstep(19.,77.,t);
  float flare=exp(-.126*t);
  float clear=1.-smoothstep(.0,3.,t);
  for(int i=0;i<152;i++){
    if(float(i)>=count||T<.006)break;
    distanceKm=start+(float(i)+jitter)*stepKm;
    vec3 p=eye+d*distanceKm;
    float alt=heightAt(p);
    float y=alt*invHeight;
    float dist=length(p.xz);
    float r=dist*invSize;
    float h=max(.0,y);
    if(y<-.022||r>1.69&&h>.298||y>1.32)continue;
    vec3 az=vec3(p.x,0,p.z)/max(.01,dist);
    float radial=dot(down,az);
    // Heated rock and vapour race out below the main column. Long,
    // oblique fingers of the curtain trail behind the cold air front.
    float wave=dist/(shockR*surge(az,radial,t));
    float deck=4.1+.077*shockR;
    if(wave>.4&&wave<1.28&&alt<deck*2.6){
      float high=alt/deck;
      vec3 w=az*27.+up*(2.19*high-.66*time)+az*((wave-.92)*23.);
      vec4 m=noise4(w);
      vec4 z=noise4(w*3.42+m.xyz*1.1);
      vec4 k=noise4(w*12.94+z.xyz);
      vec4 f=noise4(w*36.24+k.xyz);
      float billow=dot(vec4(m.r,z.g,k.a,f.b)-.5,vec4(.91,.63,.39,.26));
      // Follow the same folded lobes as they widen and cool.
      vec4 tongue=noise4(az*9.7+up*.37*time);
      vec4 roll=rolls(w*1.43+.54*m.bgr+.21*z.agr);
      vec4 tufts=vec4((k.bag-.5)*2.,f.g-.5);
      billow=.71*billow+.67*roll.a+.33*tufts.a;
      vec3 base=az*14.8+up*(.69*high-.273*time);
      vec4 supply=noise4(base+.68*tongue.gbr);
      vec4 finger=noise4(3.95*base+.73*supply.grb+.42*m.bgr);
      float curl=smoothstep(.21,.83,.67*tongue.g+.41*m.g+.25*(z.a-.5));
      float thrust=smoothstep(.32,.94,.49*supply.r+.36*finger.g+.21*finger.b+.19*radial);
      float bend=wave+.296*(tongue.r-.5)+.193*(m.b-.5)+.094*billow+.081*curl;
      float fold=length(vec2((bend-.757)*4.6,high-.178-.61*curl));
      float bank=1.-smoothstep(.396,.774,fold+1.09*billow+.42*(tongue.g-.5));
      // Downrange sheets spill across the swept ground. Rake their
      // hot channels toward the observer as the vessel rounds the site.
      float reach=.795+.441*thrust+.11*(m.a-.5);
      float low=1.-smoothstep(.01,.81+.32*thrust,high+.36*billow+.16*(z.g-.5));
      float spur=smoothstep(.52,.89,wave)*(1.-smoothstep(reach-.23,reach+.023,bend))*
        low*thrust*thrust;
      float depth=(.21+1.36*z.g)*(bank*(.42+1.12*curl)+spur*3.18)*stepKm/deck;
      float inward=1.-smoothstep(.56,.99,wave);
      float altitude=sat(-.17+high*1.29+billow*.36);
      float slope=sat((.46+billow*.82+.66*high-.55*m.b+.3*(k.b-.5)+.4*(f.b-.5)));
      float scatterTop=sq(slope)*altitude*(.51+.57*f.g+.46*z.a);
      float shade=shadeFromPlume(p,radius,height);
      vec3 scatter=mix(vec3(.016,.018,.021),vec3(.195,.181,.165),day)*
        (.269+1.61*scatterTop+.35*max(0.,dot(sun,az)))*(1.-.75*shade);
      float radiance=(1.-.68*cool-.147*late)*(.153+1.15*tongue.a)*(.31+1.36*curl)*(.42+thrust);
      scatter+=mix(warm,vec3(1.,.334,.121),late)*(.066+inward*inward*4.28)*(.057+1.98*scatterTop)*radiance;
      vec3 gradient=roll.rgb+.42*tufts.rgb+up*.37;
      float relief=sat(dot(gradient,normalize(up*.67-az*.72)));
      float cold=sat(dot(gradient,sun));
      scatter*=.36+1.39*relief+.448*cold+.31*(1.-smoothstep(.0,.18,roll.a));
      scatter+=vec3(.52,.48,.437)*day*sq(cold)*altitude*(1.-.91*shade);
      scatter+=vec3(.038,.067,.114)*day*(.42+.77*shade)*altitude;
      scatter*=.49+.71*smoothstep(.0,.32,high-.12*billow);
      float spark=smoothstep(.49,.88,.63*k.r+.31*z.g+.38*f.b+.21*billow-.14);
      scatter+=vec3(.97,.229,.052)*spark*(.151+.42*thrust)*low;
      scatter+=vec3(.54,.061,.016)*(1.2-.55*late)*g((wave-.718+.09*billow)*7.1)*sat(slope+.16);
      deposit(scatter,depth*energy*(1.31+.68*z.g));
    }
    if(r>1.69)continue;
    // Shear the leading cloud downrange. Expansion advects the detail
    // from a small hot kernel into successively larger folded eddies.
    vec3 u=p*invSize;u.y=y;
    u-=down*(.326*h+.078+.19*h*late);
    float d0=length(u.xz);
    vec3 nrm=vec3(u.x,h-.44,u.z);
    float radiusAtHeight=.452+.219*smoothstep(.23,.69,h);
    // Expansion into thin air broadens the head faster than the neck.
    radiusAtHeight+=loft*(.19*smoothstep(.45,.95,h)-.043);
    radiusAtHeight+=capAge*(.197*smoothstep(.45,.88,h)-.053);
    float cap=length(vec3(nrm.xz/radiusAtHeight,nrm.y/.63));
    float waist=d0/(.3+.26*exp(-3.*h)+.151*smoothstep(.13,.81,h));
    float bulb=min(cap,max(waist,1.77*h));
    float crownRad=(.53+.73*h+.085*radial+.085*sin(h*4.4));
    float crownDist=abs(r-crownRad);
    if(bulb>1.6&&crownDist>.64&&h>.32)continue;
    vec3 coord=vec3(u.x*3.08,h*3.58-.54*time,u.z*3.08)+vec3(11,7,3);
    coord+=vec3(.23*sin(7.*h-.71*time),.064*time,.049*time);
    // Turn the outer skin over and back down the sides. Material
    // reaching the top spills into one of two expanding lobes.
    vec2 roll=vec2(d0-.47,h-.61);
    float curl=exp(-dot(roll,roll)*7.)*loft;
    float theta=curl*(.179*time+.24*capAge);
    vec2 fold=mat2(cos(theta),sin(theta),-sin(theta),cos(theta))*roll-roll;
    coord.xz+=1.94*fold.x*u.xz/max(.23,d0);
    coord.y+=fold.y*1.89;
    vec4 f=noise4(coord);
    vec3 shear=(f.xyz-.5)*1.16;
    vec4 m=noise4(twist*(coord*2.65+shear)+time*.172);
    vec4 z=noise4(coord*6.9+1.88*m.xyz+shear);
    vec4 k=noise4(twist*coord*16.7+2.37*z.bgr);
    vec4 fines=noise4(coord*42.+1.87*k.agr);
    float billows=dot(vec4(f.x,m.z,z.y,k.a)-.5,vec4(.61,.34,.207,.144))+.085*(fines.g-.5);
    float ridge=abs(m.b-.49)*.48+abs(z.x-.48)*.38+abs(k.z-.52)*.27;
    float noise=billows+.48*(ridge-.195);
    // Expanding parcels roll over the head, straining and eroding the
    // smaller curls below. Use the same advected coordinates for their
    // density, temperature and illumination.
    vec3 parcels=coord*1.54+.32*shear+.34*(m.rgb-.5);
    vec4 swirl=vec4(0.),eddy=vec4(0.),bank=vec4(0.);
    if(h>.14&&bulb<1.72){
      // Broader, slower lobes at the edge. Keep their cores round
      // while the gas between them is stretched by the roll.
      vec3 lobe=vec3(3.34*u.x,5.43*h-.52*time,3.34*u.z)+vec3(3.6,1.8,-2.4);
      lobe+=.72*vec3(fold.x*u.x/max(.25,d0),fold.y,fold.x*u.z/max(.25,d0));
      bank=rolls(lobe+.46*shear+.193*(m.bgr-.5));
      swirl=rolls(parcels);
      eddy=rolls(parcels*3.3+.79*m.bgr+.32*(z.brg-.5));
    }
    vec4 tuft=vec4(2.*(k.bgr-.5),fines.b-.5);
    float lobes=.69*bank.a+.46*swirl.a+.314*eddy.a+.18*tuft.a;
    float rolling=(.46+.54*loft)*smoothstep(.14,.51,h);
    noise=mix(noise,noise*.548+lobes*(.863+.198*capAge),rolling);
    // Downrange lobes detach above the sheared neck. Sharper density
    // transitions preserve the scale difference between ash and gas.
    float lash=smoothstep(.0,.85,radial)*smoothstep(.24,.91,h);
    float q=bulb+noise*1.027+(.49-m.r)*.29*lash;
    q+=loft*(.058*curl+.142*g((d0-.11)*5.4)*smoothstep(.45,.85,h));
    q+=capAge*(.117*curl-.091*sat((h-.62)*3.7));
    float mass=(1.-smoothstep(.79,1.023,q))*energy;
    float arc=clamp(h*1.36,0.,1.);
    vec4 fingers=noise4(az*17.+up*(arc*2.2-.3*time)+.98*shear+.71*(m.gbr-.5));
    // Angularly correlated jets rise from a wide flared rim. Keep a
    // dense, slower basal flow even after the hottest gas thins out.
    float rayHeight=.107+.083*radial+.48*fingers.r*fingers.r+.137*fingers.a;
    float wall=(r-crownRad+.57*noise+.192*(fingers.b-.5))*(6.2+6.*h);
    float curtain=g(wall*1.19)*(1.-smoothstep(rayHeight*.21,rayHeight,h+.36*noise))*
      smoothstep(.28,.78,fingers.x*.6+.4*z.g+.14)*energy;
    float outflow=smoothstep(.29,.56,r)*(1.-smoothstep(.83,1.226,r+.73*noise-.067*radial))*
      (1.-smoothstep(.028,.194,h+.31*noise))*energy;
    // An oblique impact casts dense sheets of ejecta with much less
    // lateral mixing than the hot cap. Sample in launch azimuth and
    // slope so the same fingers stay together on their way up.
    float slope=(r-.286)/(h+.203);
    vec3 dir=az*(11.3+.16*m.g)+up*(3.2*slope+.171*time);
    vec4 finger=noise4(dir+.26*shear);
    vec4 strand=noise4(dir*3.12+1.34*finger.brg+.5*shear);
    float rib=.63*finger.r+.23*finger.g+.31*strand.b+.12*strand.r-.145;
    float reaches=(.107+.65*sq(sat(rib))+.104*radial+.08*strand.a)*(.68+.56*loft);
    float turbulence=.57*m.r+.48*z.z+.36*k.r+.25*fines.a-.81;
    float spur=smoothstep(.044,.26,rib-.446+.24*turbulence+.11*(k.g-.5));
    float spread=1.-smoothstep(.28,.641,abs(slope-.951+.197*noise-.098*radial));
    float jet=spur*spread*(1.-smoothstep(.48*reaches,reaches+.12,h+.15*noise));
    jet*=smoothstep(.013,.27,h)*(1.-smoothstep(1.18,1.67,r))*smoothstep(1.,13.,t);
    float darkness=(curtain+outflow)*(1.-smoothstep(1.05,1.4,r))+jet*.74;
    float opacity=1.+rolling*(1.07+.89*capAge-2.51*lobes);
    float density=mass*(.84+.72*z.x)*opacity*(1.-.57*late*smoothstep(.58,.99,h))+darkness*1.84;
    if(density<.002)continue;
    float skin=1.-smoothstep(.48,1.04,q);
    float hot=1.37-.911*cool-.261*late-.39*h-.56*sat(d0)+.67*turbulence;
    float fire=smoothstep(.38,.69,.55*f.r+.31*m.a+.18*z.g+turbulence*.31+.085*lash);
    hot+=.64*skin+.52*flare+.31*clear+.81*fire+.35*noise;
    hot*=1.-sat(darkness)*(.65+.21*cool);
    // A denser outer layer cools much faster than the cavity. Fresh
    // incandescent rock shows through gaps and at torn sheet edges.
    float cold=smoothstep(.29,.82,.57*f.a+.44*m.x+.27*z.g+.25*turbulence-.16);
    float shell=cold*sat(q-.123)*smoothstep(7.,39.,t);
    hot*=1.-.66*shell;
    float soot=rolling*smoothstep(.59,.98,q)*smoothstep(-.19,.105,lobes-.14*turbulence);
    hot*=1.-soot*(.3+.55*cool);
    // Backlighting scatters into the cavity-facing edges of the curtain.
    float embers=curtain*sat(.37+.69*m.y+.44*z.g+.51*turbulence)
      *smoothstep(-.12,.11,h-.46*noise)*(1.-smoothstep(.19,.47,h));
    hot+=embers*(1.32-.24*cool);
    float fractures=smoothstep(.157,.376,turbulence-.59*noise+.15*(z.y-k.r));
    float mist=smoothstep(.0,.57,mass+.21*curtain)*(.36+.64*(1.-late));
    float rim=smoothstep(.56,.86,r)*(1.-smoothstep(1.04,1.32,r));
    float jets=smoothstep(.074,.39,fingers.b-.33*fingers.r+.39*turbulence);
    float groundFire=(.064+.87*jets)*(1.-smoothstep(.025,.23,h))*rim;
    // Streaks of luminous melt are partly buried in cooler gas.
    float veins=smoothstep(.41,.77,(k.g*.58+z.g*.4+fines.b*.35)-ridge);
    hot+=.53*veins*sat(.28+fire)-.145*(1.-veins);
    vec3 light=thermal((hot+.32*fractures+groundFire*.75)*(1.-.12*late))*mix(.32,1.,mist);
    light+=thermal(groundFire*(1.48-.59*late))*(.16+.82*fractures);
    // Coarse optical depth toward the Sun, then a cooler diffuse lobe
    // from the sky and a warm underside lit by the excavated basin.
    // Even with the crater in Earth's shadow, high material can
    // break back into sunlight. Resolve the horizon at this altitude.
    float grazing=dot(normalize(p-centre),sun)+sqrt(max(0.,2.*alt/R));
    float horizon=smoothstep(-.048,.071,grazing);
    vec3 offset=coord+sun*.46;
    vec4 sunCell=noise4(offset);
    float sunDepth=sat(.29+1.43*(sunCell.x-f.x)+.52*dot(az,sun)+.41*h-.65*skin);
    // Coarse light march along the solar ray. Accumulate blocker
    // thickness with widening steps. Near the low-angle terminator,
    // one roll can put the whole next bank into shadow.
    vec3 climb=sun*vec3(1.,radius/height,1.);
    climb-=down*(.326+.19*late)*climb.y;
    float trans=1.;
    if(horizon>.005&&rolling>.02&&mass>.005){
      float ds=.052,run=.039;
      float thick=0.;
      for(int j=0;j<3;j++){
        vec3 loc=nrm+run*climb;
        float lobe=length(loc/vec3(radiusAtHeight,.63,radiusAtHeight));
        vec3 cell=coord+run*climb*3.2;
        vec4 probe=noise4(cell);
        float noise=.63*(probe.x-.5)+.29*(probe.a-.5);
        thick+=ds*(1.-smoothstep(.72,1.014,lobe+noise));
        run+=ds;
        ds*=2.99;
      }
      trans=exp(-thick*9.);
    }
    vec3 faceNormal=.83*bank.xyz+.64*swirl.xyz+.38*eddy.xyz+.249*tuft.xyz;
    float incident=sat(.34+.54*dot(faceNormal,sun)+.17*strand.r);
    float direct=trans*sq(incident);
    float sky=horizon*(.045+.72*sunDepth*sunDepth)*sat(.21+h*2.4);
    sky=mix(sky,horizon*(.041+.14*sunDepth+1.94*direct),rolling*mass);
    vec3 ash=vec3(.006,.005,.007)+vec3(.41,.41,.43)*sky;
    float steep=sat(dot(sun,az)*.47+.24+h*.51+noise+.51*strand.r-.26);
    ash+=vec3(.213,.228,.291)*horizon*sq(steep)*sat(.38*shell+jet);
    vec3 grazingLight=mix(vec3(1.41,.77,.39),vec3(.94,1.,1.08),smoothstep(.013,.173,grazing));
    ash*=grazingLight;
    ash+=vec3(.042,.056,.087)*smoothstep(-.46,.17,grazing)*sat(steep+.34*noise)*loft;
    ash+=grazingLight*horizon*sq(sunDepth)*sq(sat(h+.23))*sat(q-.54)*.51;
    vec3 rimHeat=vec3(.82,.287,.061)*sat(finger.r+strand.b-.49)*jet;
    ash+=rimHeat*sat(1.14-1.46*h)*(.37+.71*flare);
    ash*=max(.12,.24+1.54*turbulence+1.85*ridge+.23*fines.r);
    ash+=warm*(.03+.66*fire)*sat(1.01-h-d0*.87)*(.36+.89*k.y)*(1.-.67*cool);
    ash+=vec3(.267,.043,.012)*sq(sat(1.-h))*shell*(.21+.8*fire+.33*k.g);
    float folds=rolling*mass;
    vec3 toHeat=normalize(vec3(-u.x,.28-h,-u.z));
    float backlit=sat(.37+.57*dot(faceNormal,toHeat)+.24*turbulence);
    ash*=mix(1.,.113+.57*trans+1.04*direct,folds);
    ash+=warm*sq(backlit)*folds*(.113+.82*flare+.34*fire)*(.39+.97*soot);
    ash+=vec3(.106,.123,.16)*sky*sat(.41+faceNormal.y)*sq(sat(h))*folds;
    light*=mix(1.,sat(.54-.81*swirl.a-.37*eddy.a+.34*backlit),folds*cool);
    deposit(light+ash,stepUnit*(16.+9.*cool)*density);
  }
}

${breaker}
${eclipse}
${descent}
// Four neighbouring rays sample different depth strata. Randomly rotate
// the strata in every block, then advance through them on successive frames.
float dither(vec2 p){
  vec2 r=fract(p*.5);
  vec3 q=fract(vec3(floor(p*.5).xyx)*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z+r.x+.5*r.y+jitterPhase);
}
// Reproject the first moment of visible gas. Use the previous camera and
// the local expansion velocity, never accumulate the sky, embers or ship.
vec4 integrate(vec3 d){
  vec4 cur=vec4(sqrt(max(color,vec3(0.))),1.-T);
  float dt=age-lastAge;
  if(dt<=0.||dt>.105||cur.a<.035)return cur;
  vec3 p=eye+d*moment/max(.0001,1.-T);
  float retain=.77;
  float life=blastAge();
  if(age<0.){
    // Advect the head back to its last position. The distant train
    // has already come to rest relative to the atmosphere.
    float along=dot(body-p,normalize(inbound));
    float carry=(1.-smoothstep(19.,89.,along))*smoothstep(12.,31.,heightAt(p));
    p+=(lastBody-body)*carry;
    retain=.57-.19*carry;
  }else{
    float t=max(0.,lastAge-sites[0].w);
    float low=smoothstep(1.09,1.43,length(p.xz)/front(life));
    float alt=heightAt(p);
    float bank=smoothstep(1.04,1.24,length(p.xz)/shock(life));
    float debris=mix(front(t)/front(life),shock(t)/shock(life),low);
    p.xz*=mix(debris,lastWave/max(.01,airWave.w),bank);
    p.y+=alt*mix(rise(t)/rise(life),1.,bank)-heightAt(p);
    retain*=smoothstep(.4,6.,life);
  }
  vec3 v=(p-lastEye)*lastToSite;
  if(v.z>=0.)return cur;
  vec2 uv=.5-.5*v.xy/(v.z*lastProjection);
  if(any(lessThan(uv,vec2(0)))||any(greaterThan(uv,vec2(1))))return cur;
  vec4 old=textureLod(history,uv,0.);
  old.rgb=packedHDR>.5?old.rgb*5.656854:sqrt(max(old.rgb,vec3(0.)));
  float change=length(cur.rgb-old.rgb)/(.64+length(cur.rgb));
  retain*=1.-smoothstep(.08,.39,abs(cur.a-old.a));
  retain*=1.-smoothstep(.26,.92,change);
  return mix(cur,old,retain);
}
void main(){
  vec3 d=ray();
  float end=ground(d);
  float jitter=dither(gl_FragCoord.xy);
  color=vec3(0);T=1.;moment=0.;distanceKm=0.;
  if(age<37.)arrival(d,end,jitter);
  descent(d,end,jitter);
  contacts(d,end,jitter);
  eruption(d,end,jitter);
  breaker(d,end,jitter);
  // A ray terminated in optically thick material cannot see the ground.
  // In particular, the molten floor can be much brighter than the ash.
  T*=smoothstep(.009,.032,T);
  vec4 gas=integrate(d);
  gas.rgb=packedHDR>.5?gas.rgb*.1767767:gas.rgb*gas.rgb;
  gl_FragColor=gas;
}`

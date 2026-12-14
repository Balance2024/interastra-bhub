import {common} from './common.ts'
import {air,clouds} from './air.ts'
import {ringSample} from './rings.ts'

export const rockFS=common+ringSample+air+clouds+`
uniform vec3 oceanColor,iceColor;
uniform float suppliedHeight;
uniform float iceCoverage,craters,ejecta,mountains,reflectivity,lava;

uniform sampler2D cloudShadows;
uniform sampler2D slopes;
uniform sampler2D channels;
uniform float drained;

// Rises, runoff and the gradient of the eroded relief are evaluated in
// each of three intersecting planes. The wettest valleys darken the local
// substrate. Small islands and submerged banks inherit the same slopes.
vec2 drainageField(vec3 n,vec3 p,out vec3 normalDelta){
  vec3 k=n*n;
  k*=k;k*=k;
  k/=max(.00001,k.x+k.y+k.z);
  vec4 a=texture2D(channels,p.yz),b=texture2D(channels,p.zx),c=texture2D(channels,p.xy);
  vec2 value=k.x*a.rg+k.y*b.rg+k.z*c.rg;
  vec2 x=a.ba-128./255.,y=b.ba-128./255.,z=c.ba-128./255.;
  normalDelta=k.x*vec3(0.,x)+k.y*vec3(y.y,0.,y.x)+k.z*vec3(z,0.);
  return value;
}

// Measure the slope of relief along tangent directions of the sphere.
// The finite spacing follows the screen footprint, including at either pole.
vec3 highlandSlope(vec3 n,float lod){
  if(relief==0.||charted<.5)return vec3(0.);
  float d=max(0.,lod);
  float dx=exp2(d)*TAU/float(textureSize(field,0).x);
  vec3 e=east(n),t=cross(n,e);
  float eastward=elevation(textureLod(field,spherical(n+dx*e),d));
  float westward=elevation(textureLod(field,spherical(n-dx*e),d));
  float north=elevation(textureLod(field,spherical(n+dx*t),d));
  float south=elevation(textureLod(field,spherical(n-dx*t),d));
  return ((displacement(eastward)-displacement(westward))*e+
          (displacement(north)-displacement(south))*t)/max(.000001,2.*dx);
}
vec2 unpackSlope(vec4 tile,vec2 factors){
  tile-=128./255.;
  return tile.rg*factors.x/3.1+tile.ba*factors.y/6.3;
}
vec3 grainSlope(vec3 n,vec3 p,vec2 factors){
  vec3 k=n*n;
  k*=k;k*=k;
  k/=max(.00001,k.x+k.y+k.z);
  vec2 a=unpackSlope(texture2D(slopes,p.yz),factors);
  vec2 b=unpackSlope(texture2D(slopes,p.zx),factors);
  vec2 c=unpackSlope(texture2D(slopes,p.xy),factors);
  return k.x*vec3(0.,a)+k.y*vec3(b.y,0.,b.x)+k.z*vec3(c,0.);
}
float summitShadow(vec3 n,vec3 l,float elevationHere,float incidence,float lod){
  if(incidence>.63||incidence<-.19||relief<=0.||charted<.5)return 1.;
  vec3 ray=normalize(l/figure);
  float offset=6.2832/float(textureSize(field,0).x);
  float height=displacement(elevationHere),shade=0.;
  for(int j=0;j<6;j++){
    float stepSize=offset*exp2(float(j)*.843);
    vec3 point=n+ray*stepSize;
    float z=elevation(textureLod(field,spherical(normalize(point)),lod));
    float gap=displacement(z)-height;
    shade=max(shade,smoothstep(.012,.105,gap/stepSize-incidence-.5*stepSize));
  }
  return 1.-.89*shade*(1.-smoothstep(.27,.63,incidence));
}


// Long, warped fractures cut across the local impact relief of icy crusts.
// Evaluate in a rotating Cartesian frame. Filters use the projected width
// of each fault, so the same arcs soften into broad bands at global scale.
vec3 iceFissure(float dist,float width){
  float span=max(1e-5,fwidth(dist));
  float a=abs(dist);
  float cut=1.-smoothstep(.14*width,1.05*width+.47*span,a);
  float spine=1.-smoothstep(.0,.26*width+.52*span,a);
  float bank=1.-smoothstep(.0,.39*width+.5*span,abs(a-1.22*width));
  return vec3(cut,spine,bank)*width/(width+.39*span);
}
vec3 shellIce(vec3 n,vec3 frost,vec4 warp,vec4 veins,float grit,float knolls,float soil){
  vec4 mantle=texture(mist,n*.356+seed.yzx);
  vec4 plate=texture(mist,n.zxy*.179+seed.zxy+.017*(mantle.rgb-.5));
  vec4 fault=texture(mist,n.yzx*.679+seed.xzy+.008*(warp.rgb-.5));
  vec3 bend=n+.123*(plate.rgb-.5)+.034*(mantle.rgb-.5)+.0043*(warp.rgb-.5);
  float scatter=.00125*(veins.r-.5)+.00264*knolls+.00063*grit;
  float expansion=smoothstep(.19,.76,.37*mantle.r+.41*plate.g+.22*fault.g+.13*knolls+.18*grit);
  float size=.0047*(.51+1.24*expansion+.23*knolls+.36*grit);
  vec3 axis=normalize(vec3(.49,-.31,.83)+.45*(seed-.5));
  vec3 crossAxis=normalize(cross(axis,vec3(.62,.74,.21)));
  vec3 plumb=cross(axis,crossAxis);
  float u=dot(bend,axis),v=dot(bend,crossAxis),w=dot(bend,plumb);
  float a=u+.134*sin(4.3*w+seed.r*TAU)+.108*plate.b+.013*veins.g+.0074*fault.g;
  float b=v-.232*sin(3.82*u+seed.g*TAU)+.129*plate.a+.013*fault.b;
  float c=.72*w+.36*u+.28*v+.198*plate.r+.009*warp.b;
  // A field of pressure ridges with offset branches. Suppress the
  // transverse set over undisturbed ice and vary the glacial tint.
  float mainLine=sin(14.71*a+seed.r*8.+4.1*w*v+.73*mantle.r)/14.71+scatter;
  float branch=sin(21.51*b-1.48*w+seed.g*7.+1.15*plate.b)/21.51+scatter;
  float hair=sin(43.3*c+seed.b*5.+.81*plate.b)/43.3+scatter;
  float pattern=smoothstep(.27,.59,.46*plate.g+.31*mantle.b+.21*warp.r);
  float shell=.44*mantle.r+.38*plate.r+.18*fault.g;
  vec3 cuts=iceFissure(mainLine,size)*pattern*(.72+.28*expansion);
  cuts=max(cuts,iceFissure(mainLine-.013*plate.g-.018*(mantle.r-.36),size*.48)*expansion*pattern);
  cuts=max(cuts,iceFissure(branch,size*.8)*smoothstep(.28,.69,plate.b));
  cuts=max(cuts,iceFissure(hair,size*.49)*smoothstep(.23,.67,mantle.g)*.74);
  cuts=max(cuts,iceFissure(sin(57.3*(.42*u-.34*w+.41*v+plate.g*.094)+.72*mantle.g)/57.3+scatter,size*.34)*smoothstep(.33,.66,plate.r)*.61);
  float plateShade=1.-smoothstep(.001,.047,abs(shell-.47));
  float paired=iceFissure(mainLine-.007*(1.+fault.g),size*.59).r*pattern;
  float veins2=smoothstep(.31,.66,plate.g)*iceFissure(branch+.58*size+.019*(warp.b-.54),size*.46).r;
  float rim=cuts.b*(.3+.7*plate.g);
  float trough=1.-smoothstep(.003,.041,abs(mainLine));
  float dust=1.-smoothstep(.005,.029,abs(branch-.004));
  float terrane=smoothstep(.31,.65,plate.b*.5+mantle.g*.33+soil*.17);
  float stain=smoothstep(.2,.83,.51*plate.r+.35*mantle.r+.14*soil);
  vec3 floorColor=mix(ground,accent,.55+.31*mantle.b);
  float drift=.14*stain+.16*plateShade+.22*terrane+.08*(1.-expansion);
  float stainBands=trough*pattern*(.34+.32*knolls)+dust*expansion*.21;
  float opacity=sat(.77+.27*(1.-soil)+.47*grit+.36*knolls);
  frost=mix(frost,floorColor,sat(drift+stainBands+.47*paired+.28*veins2));
  frost=mix(frost,floorColor,.81*cuts.r*opacity);
  frost=mix(frost,ground*.41,.61*cuts.g*opacity);
  return frost*(1.+.29*rim)+.13*rim*iceColor;
}

// A magnified coast can cover dozens of screen pixels per map sample.
// Interpolate nearby land and water colours separately, guided by the
// registered heights. A quadratic B-spline keeps the support continuous
// as the sample crosses a texel boundary. Distant maps use normal mipmaps.
vec3 resolveShore(vec3 n,vec3 paint,float water,float datum,float footprint){
  vec2 size=vec2(textureSize(albedo,0));
  float closeUp=1.-smoothstep(.22,1.,footprint*size.x/TAU);
  float band=1.-smoothstep(.091,.196,abs(datum-level));
  if(closeUp*band<.001||abs(n.y)>.999999)return paint;
  vec2 p=spherical(n)*size;
  vec2 s=fract(p);
  vec2 left=.5*(1.-s)*(1.-s),right=.5*s*s;
  vec3 dry=vec3(0.),wet=vec3(0.);
  float mass=0.;
  for(int i=0;i<9;i++){
    vec2 corner=vec2(i%3,i/3);
    vec2 at=(floor(p)+corner-.5)/size;
    vec2 weight=mix(mix(left,1.-left-right,step(.5,corner)),right,step(1.5,corner));
    float h=elevation(textureLod(field,at,0.));
    float w=weight.x*weight.y;
    vec3 value=textureLod(albedo,at,0.).rgb;
    // Resampling an eight-bit height map can move individual pixels across
    // the waterline. Trust a clear match to an author's palette near ties.
    vec3 basin=mix(oceanColor,accent,lava);
    float sea=min(length(value-basin),length(value-1.24*basin));
    float soil=min(length(value-ground),length(value-highland));
    float vote=1.-smoothstep(.035,.18,min(sea,soil));
    float z=h+.092*vote*clamp((sea-soil)*2.,-1.,1.);
    if(z<level){wet+=value*w;mass+=w;}
    else dry+=value*w;
  }
  vec3 a=dry/max(.00001,1.-mass),b=wet/max(.00001,mass);
  float variation=smoothstep(.00012,.01,min(mass,1.-mass))*smoothstep(.055,.22,length(a-b));
  return mix(paint,mix(a,b,water),variation*closeUp*band);
}
void main(){
  vec3 n=normalize(local),up=normalize(n/figure);
  vec4 strata=mapped(field,n);
  float datum=elevation(strata);
  vec3 pos=n*figure;
  vec3 site=pos+n*displacement(datum);
  placeLights(site);
  vec3 toCamera=normalize(eye-site);
  float mu=sat(dot(up,toCamera));
  float footprint=max(1e-8,sqrt(length(dFdx(n))*length(dFdy(n))));
  float lod=log2(footprint*float(textureSize(field,0).x)/TAU);
  float cloudLod=max(-6.35,lod+.14);
  // Faulted terrain with regolith at a different progression of scales.
  // Displace the 3D domain before projecting to avoid visible repetition.
  vec3 xyz=n*detailScale+seed;
  vec4 warp=texture(mist,xyz*.791);
  vec4 veins=texture(mist,xyz.zxy*2.633+warp.rgb*.057);
  vec3 bent=xyz+.009*(warp.rgb-.5);
  vec3 front=bent*1.476,back=bent.yzx*6.773+.0024*(warp.bga-.5);
  vec4 hills=triplanar(n,front);
  vec4 ridges=triplanar(n.yzx,back);
  vec4 loose=texture(mist,xyz*75.317+warp.bra*.088);
  float fault=sat(strata.b);
  float uplift=mountains*(.134+.866*fault);
  float knolls=(hills.r-.381)+.274*(ridges.r-.381);
  float micro=(hills.g-.498)+.266*(ridges.g-.498);
  float grit=.54*(loose.a-.5)+.46*(loose.g-.5);
  float height=datum+.138*knolls*uplift+.39*craters*micro+.009*grit;
  float rock=mix(datum,height,charted);
  float strength=drained*charted*(1.-smoothstep(-.81,1.02,lod))*step(2.,float(textureSize(channels,0).x));
  vec3 banks=vec3(0.);
  float plain=0.,wash=0.,bar=0.;
  if(drained>.5){
    vec3 a,b;
    vec3 bend=.0041*(veins.gbr-.5)+.00019*(loose.rgb-.5);
    vec2 river=drainageField(n,(bent+bend)*4.23+seed.zyx,a);
    vec2 fan=drainageField(n.yzx,(xyz+.63*bend).yzx*15.87+seed.zxy,b);
    float incision=smoothstep(.183,.795,.77*river.g+.35*fan.g);
    float terrain=smoothstep(.246,.69,.43*veins.r+.18*strata.a+uplift);
    float weight=strength*(.076+.93*terrain);
    banks=(.86*a+.58*b.zxy)*weight;
    plain=((river.r-.5)+.81*(fan.r-.5))*weight;
    wash=incision*strength*(.48+.52*terrain);
    float shoal=exp(-sq((datum-level+.037)*22.4));
    bar=shoal*strength*(.15*incision+.27*river.g+.42*fan.g+.12*veins.a+.53*sat(.42+knolls-.83*plain));
    rock+=.027*plain-.0059*wash+.0047*bar;
  }
  float coast=max(.001,1.2*fwidth(rock));
  float fluid=level<=0.?0.:level>=1.?1.:1.-smoothstep(level-coast,level+coast,rock);
  float water=fluid*(1.-lava),molten=fluid*lava;
  float depth=smoothstep(.0,.146,level-rock);
  float surf=exp(-abs(level-rock)*115.);
  float shelf=1.-smoothstep(.0,.052,level-rock);
  float salt=abs(n.y)+.157*(strata.a-.5)+.115*(warp.r-.5)+.047*knolls;
  float ice=iceCoverage>=1.?1.:iceCoverage<=0.?0.:smoothstep(.971,1.024,salt+iceCoverage);
  float alpine=rock+.073*knolls+.021*grit+.07*abs(n.y)+.12*iceCoverage;
  ice=max(ice,smoothstep(.857,.934,alpine)*min(1.,iceCoverage*18.)*(1.-fluid));
  water*=1.-ice;
  vec3 slope=highlandSlope(n,lod);
  vec2 lithology=vec2(.052+.18*uplift,.46*craters);
  vec3 regolith=grainSlope(n,front,lithology)*1.476+
    grainSlope(n.yzx,back,lithology*vec2(.33,.238)).zxy*6.773;
  regolith*=min(.034,4.61*sqrt(relief*.005))*detailScale*float(textureSize(slopes,0).x);
  regolith+=.215*(loose.grb-.5)*min(1.,relief*750.);
  regolith+=banks*min(1.,relief*1250.);
  regolith-=up*dot(regolith,up);
  float aspect=1.19+.27*mountains;
  slope=aspect*slope+regolith;
  vec3 norm=normalize(up-slope/sqrt(1.+.476*dot(slope,slope)));
  if(custom.y>.5)norm=customNormal(n);
  norm=normalize(mix(norm,up,fluid*(1.-.62*ice)));

  // Exposed minerals and broad sediment provinces. At high latitude the
  // reflective ice inherits fractures and the low-relief shape below it.
  float soil=sat(.59*strata.a+.218*warp.r+.212*veins.r+.093*grit);
  float mass=rock+.25*(soil-.5)+.057*(veins.b-.5);
  float plains=smoothstep(.244,.743,mass);
  float mainland=level>=0.&&lava<.5?1.:0.;
  float aridity=exp(-sq((abs(n.y)-.382)/.177));
  float terrace=smoothstep(.037,.321,rock-level+.189*(soil-.43)+.075*(warp.r-.5)+.067*knolls);
  float summits=smoothstep(.047,.29,rock-level+sat(aridity*.45+soil)*.17-.098);
  plains=mix(plains,.613*terrace+.387*summits,mainland);
  vec3 land=mix(ground,highland,plains);
  float seams=abs(.51*(veins.r-.5)+.45*(strata.a-.5)+.37*(warp.g-.5)+.11*knolls);
  float vein=(1.-smoothstep(.004,.039,seams))*.516;
  land=mix(land,accent,vein*sat(.13+.54*fault-.51*craters)+.217*mainland*aridity);
  land*=.841+.309*soil+.198*knolls+.123*grit+.51*micro;
  // Dry basins retain darker melt, pale rims and narrow deposits. Keep
  // the contrast visible even at opposition when shadows almost vanish.
  if(ejecta>0.){
    float closeView=1.-smoothstep(-1.6,.31,lod);
    vec3 tilt=(veins.brg-.5)*.0058+(loose.arg-.5)*.0026+.0084*vec3(knolls,micro,grit);
    float mantle=textureLod(field,spherical(n+tilt),max(0.,lod)).a;
    float halo=mix(strata.a,mantle,.74*closeView)-.456;
    float shard=smoothstep(.025,.11,micro+.16*grit+.08*knolls);
    float etch=clamp(3.24*micro-.18*length(regolith)+.16*grit+.148*knolls,-.38,.21);
    float scatter=halo*(1.16+.55*shard+.82*grit);
    land*=1.+ejecta*charted*(vec3(.68,.78,.88)*scatter+etch-.065*closeView);
  }
  land*=1.+.82*plain-.18*wash;
  land=mix(land,mix(ground,accent,.417),.284*wash);
  if(level>=0.&&lava<.5)land=mix(land,highland*1.14,surf*.76);
  // Deeper shelves absorb red light. In shallows, suspended sediment
  // brings back a milky blue-green colour close to the shore.
  vec3 ocean=oceanColor*mix(vec3(.84,1.08,1.04),vec3(.18,.45,.69),depth);
  ocean*=.91+warp.g*.133+strata.a*.108+.096*(1.-depth)*(veins.g-.5);
  vec3 shoals=oceanColor*vec3(1.23,1.34,1.11)+vec3(.08,.097,.052);
  ocean=mix(ocean,shoals,.72*shelf);
  // Scattering in the shallow shelf follows both the depth contour
  // and the irregular patches of submerged sediment. A separate slope
  // field gives the reflected sun a local spread at orbital scales.
  float swell=0.,chop=0.,spray=0.;
  vec3 waveNormal=up;
  if(level>0.&&lava<.5&&custom.x<.5){
    vec4 current=texture(mist,bent*vec3(4.92,8.37,4.92)+veins.gbr*.33)-.5;
    vec4 wave=texture(mist,xyz*vec3(39.3,84.9,39.3)+.29*current.bgr+seed)-.5;
    vec4 ripples=texture(mist,xyz.zxy*212.3+.19*wave.rgb+seed.zyx)-.5;
    float breeze=smoothstep(.18,.81,.31*warp.b+.45*veins.g+.22*hills.b+.36*current.r);
    swell=.73*current.g+.52*wave.r+.46*(ridges.a-.5);
    chop=dot(wave,vec4(.74,.51,.38,.16))+.54*ripples.r+.367*ripples.g;
    spray=smoothstep(.265,.632,chop+.25*swell)*breeze;
    vec3 normals=(wave.arg+.78*ripples.rgb)*(.024+.066*breeze);
    waveNormal=normalize(up+normals);
    float fringe=exp(-sq((level-rock-.013-.008*swell)*125.));
    float atoll=exp(-sq((level-rock-.042-.012*swell)*112.));
    float shelfLight=smoothstep(-.12,.33,current.r+.39*current.b+.26*wave.g-.34*swell);
    float bankTint=(.65*fringe+.37*atoll+.16*bar)*(.22+.91*shelfLight);
    ocean=mix(ocean,mix(shoals*1.61,highland,.29),strength*bankTint);
    ocean*=1.+.157*swell+.078*chop;
    ocean=mix(ocean,mix(oceanColor,vec3(1.),.71),(.052+.161*surf)*spray);
  }
  vec3 mineral=mix(shoals*1.66,vec3(.89,.94,.88),.24);
  ocean=mix(ocean,mineral,.28*bar*sat(1.-depth));
  ocean=mix(ocean,vec3(.82,.946,.88),surf*.41);
  vec3 base=mix(land,ocean,water);
  if(custom.x>.5){
    vec3 paint=mapped(albedo,n).rgb;
    if(suppliedHeight>.5&&charted>.5&&level>0.&&level<1.){
      paint=resolveShore(n,paint,fluid,datum,footprint);
      float detail=1.-smoothstep(-2.,-.12,lod);
      float grainLight=clamp(.21*grit+.29*knolls+.45*micro,-.16,.16);
      paint*=1.+detail*grainLight*(1.-.84*fluid);
      vec3 shallows=paint*vec3(1.05,1.16,1.11)+vec3(.028,.052,.034);
      paint=mix(paint,shallows,.48*detail*shelf*fluid*(1.-lava));
      paint=mix(paint,vec3(.82,.946,.88),.32*detail*surf*fluid*(1.-lava));
    }
    base=paint;
  }
  float cracks=(1.-smoothstep(.001,.052,abs(knolls+.11*(warp.g-.5))))*.27;
  vec3 frost=iceColor*(.754+.207*warp.r+.124*soil+.232*knolls+.094*grit+.61*micro);
  frost=mix(frost,accent,cracks+.116*vein);
  if(iceCoverage>.24){
    vec3 shell=shellIce(n,frost,warp,veins,grit,knolls,soil);
    frost=mix(frost,shell,smoothstep(.24,.68,iceCoverage));
  }
  base=mix(base,frost,ice);

  vec3 c=base*vec3(.024,.032,.051);
  // Starless survey gain. Lift the existing diffuse floor on the display
  // before any emission. No beam, solar highlights, or change to flux.
  if(suns==0){
    float facing=sat(dot(norm,toCamera));
    c*=8.3*(.23+.77*sqrt(mu))*(.72+.28*facing);
  }
  vec2 sunlight=cloudPixel.x>0.?1.-texture2D(cloudShadows,gl_FragCoord.xy*cloudPixel).rg:vec2(1.);
  for(int j=0;j<2;j++){
    if(j>=suns)break;
    vec3 l=sunDirection[j],emission=sunColor[j];
    float incidence=dot(up,l);
    float direct=sat(dot(norm,l));
    float edge=smoothstep(-.127,.061,incidence);
    float dry=.72*pow(direct,.575)+.509*direct/(.074+direct+mu);
    float gloss=pow(sat(dot(reflect(-l,up),toCamera)),132.+171.*warp.b);
    float roughGlint=pow(sat(dot(reflect(-l,norm),toCamera)),34.);
    float phase=sat(dot(l,toCamera));
    float rim=pow(1.-mu,4.);
    float dawn=exp(-sq((incidence+.007)/.12));
    float lowAir=min(1.,density)*dawn;
    vec3 light=mix(emission,sunsetTint*emission,.665*lowAir);
    float ray=pow(sat(dot(-l,toCamera)),116.);
    float scattering=smoothstep(-.24,.14,incidence)*min(1.,density);
    float weatherLight=cloudPixel.x>0.?sunlight[j]:weatherShadow(n,l,incidence,cloudLod);
    float shade=summitShadow(n,l,datum,incidence,max(0.,lod));
    float directLight=ringBeam(pos,l)*weatherLight;
    float flint=smoothstep(.26,.72,.48*loose.r+.52*loose.b);
    float sparkle=pow(sat(dot(reflect(-l,waveNormal),toCamera)),319.);
    float flash=gloss*(.264+flint*.39)+.114*pow(gloss,.153);
    flash+=sparkle*(.407+flint*.78+spray+chop*.27);
    if(custom.x>.5)flash=gloss*(.343+flint*.89)+.28*pow(gloss,4.)+.196*pow(gloss,.132);
    float path=exp(-sq(dot(normalize(cross(up,toCamera)+vec3(.000001)),l)*23.));
    float trail=path*ray*exp(-sq((mu-.128)/.178))*(custom.x>.5?.22+.72*flint:.28+.79*flint+.24*swell+.23*chop);
    float polish=.14+ice*(.18+.27*(1.-soil));
    float bright=reflectivity*(water*(flash+1.121*trail)+polish*(1.-water)*roughGlint);
    vec3 illumination=base*light*dry*edge*shade;
    illumination+=base*emission*.086*scattering;
    illumination+=light*bright*smoothstep(-.062,.115,incidence);
    illumination+=emission*.047*pow(phase,16.)*edge*shade;
    vec3 rayleigh=airTint*scattering*(.022+.104*rim);
    c+=illumination*directLight+rayleigh;
  }
  if(lava>.5){
    // Connected fissures follow the crust. Cool islands and bright
    // upwellings break up the interiors of the largest molten basins.
    float crust=smoothstep(.026,.226,.43*(veins.g-.5)+.54*knolls+.13*grit);
    float split=abs(seams+.061*(veins.b-.5)+.064*(ridges.r-.38));
    float vents=.61*(1.-smoothstep(.001,.017,split))+.39*(1.-smoothstep(.002,.028,seams));
    float cooling=1.-.806*crust*(1.-.72*vents);
    float fire=molten*sat(.57+.72*shelf+.29*grit+.49*(veins.b-.5))*cooling;
    float pressure=sat(.48+.411*fault+.426*(warp.r-.5)+.25*knolls+.221*grit);
    float cracks=exp(-max(0.,rock-level)*12.7)*pressure;
    float glow=.124*exp(-seams*12.)+.307*exp(-abs(rock-level)*42.);
    c+=accent*(1.55*fire+cracks*(.91*vents+glow)+.25*surf);
    c+=vec3(.186,.168,.052)*fire*smoothstep(.18,.91,shelf);
  }
  c=skyColumn(c,n,toCamera,cloudLod);
  c=atmosphere(c,up,toCamera,mu);
  gl_FragColor=vec4(shoulder(c)+grain()*.005,1.);
}`

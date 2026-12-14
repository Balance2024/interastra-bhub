// Atmospheric colour and secondary weather. Equirectangular maps supply the
// major features. Turbulence is sampled on a rotating sphere to avoid a seam
// on the prime meridian. The fields are simulated, not forecasts.
export const palette=`
vec3 iceColor(int id,vec3 rgb){
  float value=dot(rgb,vec3(.22,.65,.13));
  if(id==8)return mix(rgb,vec3(.61,.789,.815)+vec3(.58,.45,.41)*(value-.81),.63);
  if(id==9)return mix(rgb,vec3(.482,.707,.812)+vec3(.53,.49,.46)*(value-.371),.73);
  return rgb;
}
`
export const winds=palette+`
vec3 atmosphere(vec3 lit,vec3 l,int id){
  float lat=asin(clamp(l.y,-.99999,.99999));
  float pole=abs(l.y);
  float shear=sin(lat*22.12+.89*sin(lat*12.1)+.21*sin(lat*29.));
  float t=.000017*weather;
  float a=.57*t+.32*sin(t*1.51)*shear;
  vec2 drift=mat2(cos(a),-sin(a),sin(a),cos(a))*l.xz;
  // Two stretched noise fields in different directions. Real orbital
  // rotation remains separate and is shared with the navigation instrument.
  vec2 base=vec2(drift.x+.61*drift.y,lat);
  vec2 q=vec2(drift.y-.62*drift.x,lat);
  float coarse=skyfield(base*vec2(4.3,12.))-.5;
  float turbulence=skyfield(q*vec2(14.,57.)+coarse*1.78)-.5;
  float eddy=skyfield(base*vec2(53.,111.)+turbulence*3.4+coarse*5.1)-.5;
  float curl=coarse*.022+turbulence*.009+eddy*.005;
  float height=lat+curl;
  float ribbons=hashfield(vec2(24.16,height*63.))-.5;
  float longWave=sin(26.*height+.391*sin(12.*height));
  float strands=(hashfield(vec2(39.14,height*323.))-.5)*.71+
    (hashfield(vec2(height*153.,13.88))-.5)*.49;
  float billows=skyfield(vec2(base.x*38.+turbulence*3.,height*301.))-.5;
  float fade=1.-smoothstep(.985,.999,pole);
  float wave=.41*turbulence+.39*coarse+.35*eddy;
  // The periodic dye simulation supplies fine material carried by the
  // broad winds. Sample two scales and a stereographic polar chart. The
  // longitudinal repeat count must stay integral across the date line.
  float u=st.x+.124*float(id);
  float omega=id==4?-.0000028:id==9?.00000191:id==8?.00000076:.00000024;
  float phase=weather*omega;
  float rate=sin(6.2831853*phase);
  float shift=.016*rate*shear;
  vec2 uv=vec2(u+fract(phase)+shift+.0048*wave,st.y+.00165*turbulence);
  vec2 wind=id==4?vec2(2.,2.):id==6?vec2(2.,2.21):vec2(1.,3.21);
  vec2 oval=vec2(0.);
  float storm=0.;
  // Bend the flow around the Great Red Spot in the albedo mosaic.
  if(id==6){
    oval=(st-vec2(.367,.388))*vec2(40.,35.);
    storm=1.-smoothstep(.76,1.59,length(oval));
    float twist=storm*(1.79-.52*length(oval)+.29*sin(t));
    vec2 first=mat2(cos(twist),sin(twist),-sin(twist),cos(twist))*oval;
    uv+=(first-oval)*vec2(.025,.02857);
  }
  // A wandering dark vortex disturbs the methane cloud deck.
  if(id==9){
    float az=6.2831853*(st.x-.934-phase*.218);
    oval=vec2(sin(az)*8.46,(lat-.115+.025*sin(2.*t))*18.32);
    storm=(1.-smoothstep(1.1,2.66,length(oval)))*smoothstep(.4,.8,cos(az));
    float twist=storm*(1.73-.62*length(oval));
    vec2 first=mat2(cos(twist),sin(twist),-sin(twist),cos(twist))*oval;
    uv+=(first-oval)*vec2(.01883,.01738);
  }
  if(id==4){
    float split=sqrt(lat*lat+.0012);
    uv.y+=.031*cos(6.2831853*u-split*5.31+sin(t))+.0055*wave;
  }
  vec2 dy=uv*wind;
  vec3 jets=texture2D(surface,dy).rgb-.5;
  vec3 fine=texture2D(surface,uv*vec2(8.,16.)+.0098*jets.xz+vec2(.013*rate,.071)).rgb-.5;
  float capBlend=smoothstep(.72,.966,pole);
  vec3 arctic=texture2D(surface,drift*vec2(.52,1.04)+.281).rgb-.5;
  jets=mix(jets,arctic,capBlend);
  fine=mix(fine,texture2D(surface,drift*vec2(3.2,6.4)+.069*arctic.xy).rgb-.5,capBlend);
  vec3 east=tangentEast(l),north=cross(l,east);
  vec2 stepToSun=vec2(dot(localSun,east)/max(.21,length(l.xz)),dot(localSun,north));
  vec3 ahead=texture2D(surface,dy+wind*stepToSun*vec2(.00036,.00072)).rgb-.5;
  float relief=(jets.y-ahead.y)*(.85-.66*abs(dot(localSun,l)))*(1.-capBlend);
  float foam=dot(fine,vec3(.26,.49,.36));
  float billow=dot(jets,vec3(.398,.494,.473))+.351*foam;
  float plume=smoothstep(.1,.402,billow+.24*fine.r+.168*jets.b);
  float front=smoothstep(.056,.29,abs(jets.r-jets.b));
  if(id==4){
    // Dense, optically thick, high-altitude cloud tops on Venus.
    float y=lat+.098*sin(1.8*base.x+.8*sin(5.*lat))+.075*wave;
    float wisps=skyfield(vec2(q.x*6.+4.*coarse,y*41.+turbulence*1.1))-.5;
    float mist=wave*.21+wisps*.154+billows*.049;
    float yWave=.033*sin(6.2831853*u-5.31*sqrt(lat*lat+.002)+sin(t));
    float softness=.124*billow+.046*foam+.049*relief;
    lit=mix(lit,vec3(.976,.846,.671),.19+.14*capBlend);
    vec3 veil=vec3(.061,.067,.069)*plume*front;
    return lit*(1.+mist*fade+yWave+softness)+veil;
  }
  if(id==6){
    // Retain Jupiter's mapped vortices. Fine cloud contrast follows their
    // local brightness, dropping away toward both poles.
    float albedo=dot(lit,vec3(.21,.72,.07));
    float activity=1.-smoothstep(.72,.884,albedo);
    float textureWind=(.116*wave+.066*strands+.092*billows+.062*eddy)*fade;
    lit=lit*(1.+textureWind*(.53+.65*activity));
    vec3 red=vec3(.097,.046,.013)*smoothstep(.042,.27,lit.r-lit.b);
    float convect=.327*billow+.087*relief+.109*foam+.055*jets.r;
    vec3 warm=vec3(.073,.012,-.038)*(jets.r+.24*fine.b);
    vec3 blue=vec3(-.043,.008,.067)*jets.b;
    vec3 white=vec3(.213,.246,.279)*plume*front;
    float eye=length(oval)+.058*billow+.046*foam;
    float fringe=smoothstep(.77,1.04,eye)*(1.-smoothstep(1.03,1.21,eye));
    float inner=1.-smoothstep(.68,1.05,eye);
    lit*=vec3(1.,1.-.211*inner,1.-.329*inner);
    lit+=vec3(.103,-.014,-.007)*inner+vec3(.047,.051,.066)*fringe;
    float layer=smoothstep(.23,.72,albedo)*(1.-.74*inner);
    return (lit+red)*(1.+convect*(1.05+.27*activity))+warm+blue+white*layer;
  }
  if(id==7){
    // Broad jets, finely spaced strands and a subdued six-sided polar flow.
    float structure=.058*longWave+.191*ribbons+.13*strands+.083*wave+.059*billows;
    float az=atan(drift.y,drift.x);
    float boundary=length(drift)*cos(mod(az+.52359878,1.04719755)-.52359878);
    float border=boundary-.188+.003*eddy+.0034*jets.g;
    float zone=(1.-smoothstep(-.012,.012,border))*step(.0,l.y);
    float eyewall=exp(-pow(abs(length(drift)-.034)*106.,2.));
    float eye=1.-smoothstep(.012,.033,length(drift));
    float current=.101*billow+.044*foam+.041*relief;
    lit*=1.+fade*structure*.73+current*(.72+.66*capBlend);
    lit=mix(lit,lit*vec3(.658,.825,.91),zone*.72);
    lit*=1.-zone*.16*exp(-abs(border)*126.)+.14*eyewall-.37*eye;
    return lit+vec3(.046,.049,.048)*front*plume;
  }
  lit=iceColor(id,lit);
  float field=.045*longWave+.093*ribbons+.055*strands+.046*wave+.035*billows;
  // Isolated reflective methane wisps over deeper, darker bands.
  float season=(.16+.84*smoothstep(.035,.41,pole))*(1.-smoothstep(.78,.94,pole));
  float crest=.95*wave+billows*.58+.102*longWave+.57*ribbons;
  float frost=smoothstep(.32,.605,crest)*season*smoothstep(-.18,.135,billows);
  if(id==8){
    float cap=smoothstep(.705,.838,l.y+.016*wave);
    lit=mix(lit,vec3(.804,.885,.883),cap*.55);
    float band=exp(-pow(abs(lat-.526+.004*jets.r)*74.,2.));
    float cirrus=smoothstep(.17,.39,billow+.25*fine.g+.194*ribbons);
    float steam=cirrus*season*(.65+.29*longWave);
    float soft=.054*billow+.027*jets.r+.014*relief;
    return lit*(1.+field*.61*fade+soft+.063*band)+vec3(.156,.145,.137)*(frost+steam);
  }
  lit=mix(lit,lit*vec3(.772,.832,.943),smoothstep(.61,.95,pole)*.67);
  float stormEdge=length(oval)+.112*billow+.091*jets.b+.28*wave;
  float eye=storm*(1.-smoothstep(.46,1.12,stormEdge));
  lit*=1.-vec3(.44,.317,.247)*eye;
  float crestCloud=storm*exp(-abs(stormEdge-1.02)*5.4)*smoothstep(-.24,.93,oval.y);
  float upper=.107*billow+.024*relief+.032*foam;
  float wisps=smoothstep(.207,.42,billow+.245*jets.g+.211*fine.y+.17*ribbons)*season;
  float bright=.58*frost+wisps*.68+crestCloud*(.682+1.9*billow);
  return lit*(1.+field*fade+upper)+vec3(.43,.368,.286)*bright;
}`

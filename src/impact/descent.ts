// Four samples of the optical path from the camera down through the
// storm. The streamers use their actual altitude to interpolate between
// these, even where several fragments project onto the same pixel.
export const throughDeck=`
uniform sampler2D airPath;
float transmissionAt(vec2 uv,float km){
  if(km>=28.||age< -14.||age>=13.)return 1.;
  vec4 light=textureLod(airPath,uv,0.);
  vec4 f=clamp((km-vec4(0,6,12,19))/vec4(6,6,7,9),0.,1.);
  return light.r+dot(f,vec4(light.gba,1.)-light);
}
`

// A local group of tall cells in the same weather field as the planet.
// Composite up to the first solid facet. A piece can vanish behind a
// nearer bank while another still catches the sun above the cloud tops.
export const descent=`
uniform sampler2D sky;
layout(location=1) out highp vec4 through;
void descent(vec3 d,float surface,float jitter){
  through=vec4(1.);
  if(age< -14.||age>=13.||surface>=1e5)return;
  vec2 bounds=sphere(d,vec3(0,0,21),227.);
  if(bounds.x>surface||bounds.y<=0.)return;
  vec3 rd=stretch(d),p0=stretch(eye-centre)+rd*surface;
  const float top=16.;
  float b=-dot(p0,rd),c=top*(2.*R+top);
  float span=c/(sqrt(b*b+dot(rd,rd)*c)+b);
  float start=surface-span;
  float end=min(surface,stoneRange(uv0));
  // The bow wave lofts a ragged veil of condensed spray above the
  // existing cloud tops. Only extend the march near the moving head.
  // Keep the original sample grid fixed as the cone comes into view.
  float loft=(1.-smoothstep(13.,35.,body.y))*(1.-smoothstep(.17,1.34,blastAge()));
  vec3 entryPoint=eye+start*d;
  float localLift=loft*(1.-smoothstep(46.,109.,length(entryPoint-body)));
  float cap=12.*localLift;
  if(min(end,bounds.y)<=start-cap*span/top)return;
  vec3 mid=eye+d*(start+.49*span);
  vec3 at=weatherFrame*normalize(stretch(mid-centre))*6379.;
  vec3 air=cloudAt(at,.0);
  float water=sat(air.r+.716*air.g);
  float fade=smoothstep(-14.,-10.,age)*(1.-smoothstep(8.,13.,age));
  float alive=1.-smoothstep(0.,1.1,blastAge());
  // Use the sunset falloff of the planet's cloud layer. The upper
  // heads still receive skylight over the darkened part of the sea.
  float day=smoothstep(-.516,.065,sun.y);
  float daylight=smoothstep(-.515,-.165,sun.y);
  vec3 ambient=mix(vec3(.109,.159,.242),vec3(.192,.246,.325),day)*daylight;
  float count=detail>1.?41.:mix(15.,28.,detail);
  float stepKm=span/count;
  vec4 tau=vec4(0.);
  // A light source follows the descending head. Local flashes turn on
  // only at the actual contacts. Average the smaller lights per ray.
  // Air displaced by the descending nose rolls the bank aside before
  // any rock touches down. The pressure front takes over after contact.
  vec3 slip=normalize(vec3(inbound.x,0.,inbound.z));
  float plunge=1.-smoothstep(13.,47.,body.y);
  plunge*=1.-smoothstep(.23,1.19,blastAge());
  float local=0.;
  if(age>0.&&age<6.){
    for(int k=0;k<blocks;k++){
      float t=age-sites[k].w;
      if(t<=0.)continue;
      vec3 r=sites[k].xyz-mid;
      local+=sq(radii[k])*smoothstep(0.,.15,t)*exp(-t*1.23)/(96.+dot(r,r));
    }
  }
  float blast=blastAge();
  float lit=smoothstep(.0,.25,blast);
  float exposure=1.-.37*entry*(1.-lit)-.55*lit*(.46+.54*exp(-blast*.027));
  // Match the unoccluded weather exactly at the edge of the bank.
  vec3 background=textureLod(sky,uv0,0.).rgb*exposure;
  background*=background;
  float extra=ceil(cap*count/top);
  for(int i=0;i<72;i++){
    float j=float(i)-extra;
    if(j>=count)break;
    distanceKm=start+(j+jitter)*stepKm;
    if(distanceKm>=end)break;
    vec3 p=eye+d*distanceKm;
    float h=heightAt(p);
    if(h>top+cap)continue;
    vec3 offset=6371.*normalize(stretch(p-centre))-airWave.xyz;
    float range=length(offset);
    float margin=range-pulse(airWave,waveTrack,offset/max(.1,range));
    float clear=mix(1.,smoothstep(-11.,8.,margin),smoothstep(0.,18.,airWave.w));
    float rim=1.-smoothstep(58.,182.,length(p.xz-vec2(0.,21.)));
    if(clear*rim<.001)continue;
    // Broad humidity bands, ascending rolls, then torn edges. Keep
    // these features in the planet frame as the lens falls behind.
    vec3 delta=vec3(p.x-body.x,0.,p.z-body.z);
    float along=dot(delta,slip);
    vec3 away=delta-slip*(.43*min(0.,along));
    float km=length(away);
    away/=max(km,.1);
    float wavelet=g((km-19.+.31*(h-9.))/10.9)*plunge;
    // A high curling lip forms where the compressed air strikes
    // the deck. Let billows spill back over the lower faces of the
    // descending blocks while the tops still catch direct light.
    float collar=loft*g((km-15.8-.29*(h-13.))/10.4);
    vec3 q=p-away*(8.1*wavelet+4.6*collar);
    q.x*=side;
    q.y=h-2.31*wavelet-6.41*collar;
    vec3 stream=vec3(q.x*.021+q.z*.008,q.y*.061,q.z*.026);
    vec4 frontCell=noise4(stream+vec3(17.1,.9,6.4));
    vec4 shelf=noise4(stream*3.36+.87*frontCell.bgr);
    vec4 split=noise4(q*.237+1.76*shelf.gbr);
    vec4 fine=noise4(q*.93+1.22*split.gbr);
    vec4 lobe=rolls(q*.122+.86*shelf.bgr+.31*split.agr);
    vec4 curl=rolls(q*.326+.92*split.rba+.23*fine.gbr);
    float variation=.51*(frontCell.r-.5)+.42*(shelf.g-.5)+.21*(split.r-.5)+.126*(fine.g-.5);
    // A broken ridge of towers crosses the approach path.
    vec4 groupsNoise=noise4(vec3(q.x*.041+.012*q.z,q.y*.028,q.z*.042)+.44*frontCell.agr+vec3(11.,3.,2.));
    float ridge=q.z-.19*q.x-28.+71.*(frontCell.g-.5)+29.*(shelf.a-.5);
    float bank=g(ridge/69.)*g((q.x+4.)/105.);
    float groups=smoothstep(.27,.85,groupsNoise.g+.6*(groupsNoise.a-.5)+.43*(frontCell.b-.5));
    float tower=g((q.x+8.+24.*(frontCell.b-.5))/21.)*g((ridge-4.)/32.);
    float anvil=max(tower,bank*(.14+1.21*groups));
    float cover=.47*water+.031+.61*anvil+1.06*variation-.42*lobe.w-.24*curl.w;
    float base=2.4+3.1*frontCell.g+1.53*(shelf.a-.5);
    float depth=cover-.033*(q.y-base)-.0058*sq(max(0.,q.y-8.));
    float cloud=smoothstep(.218,.483,depth)*smoothstep(base-2.7,base+.31,h)*(1.-smoothstep(12.,16.,h));
    vec3 light=emitter-p;
    float range2=dot(light,light);
    // Carve the throat through the cloud. Backlight its receding lip.
    float noise=4.2*(split.b-.5)+6.3*(shelf.r-.5);
    float edge=length(p-body)+noise;
    float burn=1.-smoothstep(7.,16.,edge);
    cloud*=1.-burn*.87;
    float crest=wavelet*smoothstep(.22,.8,depth+.18)*g((h-10.8+noise*.66)/3.6);
    float knots=.44*split.r+.27*fine.a+.36*shelf.b+.25*lobe.a+.12*curl.a;
    float lift=10.9*collar+2.7*wavelet;
    float fringe=h-9.7-lift-noise*.81-7.3*(knots-.48);
    float veil=collar*smoothstep(.16,.67,knots)*g(fringe/4.64);
    veil*=1.-smoothstep(25.4,28.,h);
    cloud=sat(cloud+.71*crest+1.28*veil);
    float extinction=(.336*cloud+.024*exp(-h*.233))*fade*rim*clear;
    if(extinction<.0005)continue;
    float stepDepth=extinction*stepKm;
    tau+=stepDepth*clamp((h-vec4(0.,6.,12.,19.))*(count/top)+.5,0.,1.);
    if(T<.009)continue;
    vec3 normal=normalize(.78*lobe.xyz+.47*curl.xyz+.63*(fine.gab-.5)+up*(h-base)*.19);
    normal=normalize(normal-.63*wavelet*away+.33*(crest+veil)*up);
    float crown=sat(.111*(h-4.5)+.83*(shelf.g-.5)+.42*(split.g-.5)+.39*(groupsNoise.r-.5));
    float skyLight=.17+.48*sq(sat(.39+.63*normal.y))+.32*crown;
    float sunward=sq(sat(.36+.63*dot(normal,sun)+.23*crown));
    vec3 cool=ambient*skyLight*(.4+.78*crown);
    cool+=vec3(.68,.729,.882)*daylight*sunward*(.12+.78*crown);
    float shade=sat(.56+.36*crown+.42*(groupsNoise.r-.5)-.63*sat(depth-.27));
    cool*=shade*(.45+.57*split.r+.44*fine.r);
    cool+=vec3(.001,.002,.005);
    float toward=sq(sat(.38+.62*dot(normal,normalize(light))));
    float flood=entry*alive*743./(272.+range2)+6.2*local;
    flood+=(flash*6.+smoothstep(.0,.31,blast)*1.72)/(1.+range2/3100.);
    float silver=g((edge-16.)/5.67)*entry;
    cool+=vec3(.48,.604,.77)*crest*(.18+daylight*.51)*(.36+1.28*sunward);
    vec3 hot=vec3(1.,.412,.158)*flood*(.146+1.26*toward+.28*silver)*(.5+.86*split.g);
    hot+=vec3(.91,.64,.41)*silver*sq(toward);
    hot+=vec3(.97,.48,.184)*crest*(.12+1.09*toward)*(.42+.77*split.a);
    float fold=sat(veil*3.);
    cool=mix(cool,cool*.41+vec3(.071,.124,.21)*daylight*sunward,fold);
    hot*=1.-.69*fold;
    hot+=vec3(1.,.53,.23)*veil*(.19+1.34*toward)*(.29+1.37*split.b);
    float wisps=sat(2.7*cloud)*sat(.01+.94*anvil+.21*variation+.42*crest+fold);
    vec3 scatter=mix(background,max(background*.91,cool*exposure),wisps);
    scatter*=1.-.61*eclipsed(p)*alive;
    vec3 haze=vec3(.91,.37,.134)*flood*.098;
    deposit(scatter+mix(haze,hot,wisps)*exposure,stepDepth);
  }
  through=exp(-tau);
}
`

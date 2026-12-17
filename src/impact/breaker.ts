import {cloudField,weatherAxes} from '../cloudDeck.ts'

// Curved, low-altitude condensation and shredded cloud tops outside the
// ejecta curtain. Units are km. Only rays crossing the bank march it.
export const breaker=`
${weatherAxes}
${cloudField}
uniform mat3 weatherFrame;
void breaker(vec3 rayDir,float surface,float jitter){
  float radius=airWave.w,t=blastAge();
  if(radius<30.||surface>=1e5||T<.009)return;
  float born=smoothstep(30.,115.,radius);
  float width=bandWidth(radius);
  float top=20.+.028*radius;
  vec3 rd=stretch(rayDir),ro=stretch(eye-centre);
  vec3 ground=ro+rd*surface;
  // Distance back from the ground to the top shell. Use the small
  // root expressed as a ratio to avoid cancellation at high incidence.
  float a=dot(rd,rd),b=-dot(ground,rd),c=top*(2.*R+top);
  float span=c/(sqrt(b*b+a*c)+b);
  float middle=length(normalize(ground-rd*(.5*span))*6371.-airWave.xyz);
  float pad=span*.52+2.48*width;
  if(middle>radius+1.54*width+pad||middle<radius-8.3*width-pad)return;
  // Look up the original weather just underneath the passing front.
  // Moisture affects the height, density and light of its billows.
  vec3 below=weatherFrame*normalize(ground-rd*(.29*span))*6377.;
  vec3 cover=cloudAt(below,.04);
  float water=mix(.39,smoothstep(.042,.597,cover.r+.28*cover.g),.53);
  float count=detail>1.?34.:mix(12.,23.,detail);
  float stepKm=span/count;
  float time=log(1.+t)*.84;
  float scale=radius/(width*1.17);
  float heat=.57*exp(-t*.054)+.052;
  float frontLight=smoothstep(-.39,-.07,sun.y);
  float shadow=shadeFromPlume(eye+rayDir*(surface-.5*span),front(t),rise(t));
  for(int i=0;i<34;i++){
    if(float(i)>=count||T<.009)break;
    float path=span-(float(i)+jitter)*stepKm;
    distanceKm=surface-path;
    vec3 pos=ground-rd*path;
    vec3 n=normalize(pos);
    vec3 offset=6371.*n-airWave.xyz;
    float dist=length(offset);
    vec3 az=offset/max(.01,dist);
    float lag=(pulse(airWave,waveTrack,az)-dist)/width;
    if(lag < -1.54||lag>8.3)continue;
    float h=(length(pos)-R)/top;
    // Chase the crest in azimuth, height and distance behind the
    // leading edge. Each bank folds back into the heated air.
    vec3 arc=az*scale;
    vec4 zone=noise4(arc*.36+up*(time*.18));
    vec4 bank=noise4(arc*1.53+up*(h*.97-.57*time)+.61*zone.rgb);
    float brow=lag+.79*(bank.g-.5)+1.26*(zone.b-.5)-.34*h;
    float humid=smoothstep(.16,.84,.49*zone.r+.31*bank.a+.28*water+.32*(zone.g-.5));
    float lift=.24+.253*humid+.38*(bank.r-.5);
    vec2 crossSection=vec2(brow-.64,h-lift);
    float roll=1.21*exp(-2.08*dot(crossSection,crossSection));
    vec3 parcel=arc*2.06+up*(h*2.71-.64*time+roll*crossSection.x)
      -az*(1.12*brow+.49*roll*crossSection.y)+bank.bgr*.63;
    vec4 m=noise4(parcel);
    vec4 z=noise4(twist*parcel*3.27+1.06*m.agr);
    vec4 k=noise4(parcel*10.6+.91*z.gbr+.41*m.rgb);
    vec4 cell=rolls(parcel*1.69+.72*m.bgr+.29*z.agr);
    float billow=dot(vec4(m.b,z.r,k.g,cell.a)-vec4(.5,.5,.5,0.),vec4(.42,.30,.24,.69));
    float edge=brow+.55*billow;
    float profile=length(vec2((edge-.82)*.88,(h-lift)*1.79));
    float density=1.-smoothstep(.16,.86,profile+1.62*billow+.69*(.54-humid));
    // A wispy, fast ice shelf with scattered holes in the thicker
    // rolling wall. Thin fingers pull free on its trailing face.
    float lip=g((lag+.22*h+.33*billow+.49*(zone.r-.5))*5.58)*g((h-.32+.56*billow)*3.96);
    float sheet=g((lag+.38*h+.49+.14*billow+.23*(bank.g-.5))*9.1)*g((h-.22)*6.1);
    sheet*=smoothstep(.22,.77,.53*bank.b+.54*z.g);
    float streamer=0.;
    if(brow>.58){
      // Give the trailing strips some cross-flow. Large rolls stay
      // coherent around the planet while finer vapour folds across them.
      vec3 lateral=cross(az,n);
      float curl=.47*(zone.g-.5)*brow+.41*sin(.81*brow+4.6*bank.r);
      vec3 strip=arc*2.98+up*(3.61*h-.63*time)+.52*az*lag+.94*bank.agr;
      vec3 bands=strip+lateral*(curl+.36*(m.g-.5))+.43*m.agr;
      vec4 strips=noise4(bands);
      vec4 fibres=noise4(bands*4.19+.93*strips.rag);
      float strands=.55*strips.g+.32*strips.r+.38*fibres.a+.14*z.r+.17*k.b;
      float rip=smoothstep(.77,1.29,strands+.21*(zone.g-.5));
      float taper=1.-smoothstep(.84,3.11+4.92*strips.b,lag+.91*billow);
      streamer=smoothstep(.58,1.18,brow)*taper*rip;
      streamer*=g((h-.38-.32*(strips.b-.5)+.35*billow)*3.66);
    }
    float amount=density*(1.85+2.44*humid)+lip*1.04+sheet*1.12+streamer*1.64;
    amount*=smoothstep(.02,.21,h)*(1.-smoothstep(.77,.995,h))*(.7+1.1*water);
    if(amount<.007)continue;
    vec3 normal=normalize(cell.rgb+.45*(k.agr-.5)+up*(h-lift)*2.32-az*(edge-.69)*1.39);
    float day=smoothstep(-.17,.17,dot(sun,n)+.038);
    float crown=sat(.037+1.36*h+.47*billow+.21*z.b);
    float sunward=sq(sat(.33+.65*dot(normal,sun)+.22*crown));
    float inside=sq(sat(.42+.59*dot(normal,up*.61-az*.79)+.21*crown));
    float skylight=sq(sat(.41+.48*dot(normal,up)+.36*h));
    float grazing=smoothstep(-.52,-.048,dot(sun,n));
    vec3 vapor=vec3(.083,.142,.239)*(.067+.75*grazing+.17*day)*(.23+skylight*1.53);
    vapor+=vec3(.74,.837,.97)*day*sunward*(.077+.79*crown);
    vapor+=vec3(.38,.493,.72)*frontLight*sunward*(.17+.42*crown)*(1.-day);
    vapor*=1.-.79*shadow;
    vapor+=vec3(.046,.072,.13)*day*crown*shadow;
    vapor+=vec3(1.32,.612,.231)*inside*heat*(.21+crown*2.45)*smoothstep(-.07,.94,edge)*(.21+1.34*humid);
    vapor+=vec3(.41,.64,.91)*(.24+.64*grazing)*(lip+1.15*sheet)*crown;
    vapor+=vec3(.16,.234,.348)*(.26+.78*heat)*crown*skylight*(1.-day);
    float fine=dot(k.gab,vec3(.68,.52,.29))-.75;
    vapor*=max(.14,.36+1.17*crown+.75*fine);
    vapor+=vec3(.134,.18,.255)*crown*grazing*sq(skylight);
    vapor*=(.57+.67*z.g+.21*k.b)*(.87+.33*water);
    deposit(vapor,amount*born*stepKm/top*(.69+1.07*z.b));
  }
}
`

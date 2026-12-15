import * as T from 'three'
import {random} from './course.ts'

export function grainTexture(){
  const data=new Uint8Array(256*256*4)
  const noise=random(46581)
  for(let i=0;i<data.length;i++)data[i]=Math.floor(noise()*256)
  const tex=new T.DataTexture(data,256,256)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=tex.needsUpdate=true
  return tex
}
export const noiseShader=`
  uniform sampler2D grain;
  float noise(vec2 p){
    vec2 s=fract(p);
    return texture2D(grain,(floor(p)+s*s*(3.-2.*s)+.5)/256.).x;
  }
  float hash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
`
export async function sky(grain:T.Texture){
  const load=new T.TextureLoader()
  const [clouds,profile]=await Promise.all(['2k_saturn.jpg','voyager.png'].map(file=>load.loadAsync('/maps/'+file)))
  clouds.wrapS=T.RepeatWrapping
  const uniforms={
    clouds:{value:clouds},profile:{value:profile},grain:{value:grain},
    aspect:{value:1},drift:{value:0},shadow:{value:0},menu:{value:1},flash:{value:0}
  }
  // An art-directed long-lens view of Saturn for the training simulator.
  // The same Voyager opacity profile drives ring scattering and cloud shadows.
  const pass=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,depthWrite:false,depthTest:false,
    vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,.99999,1.);}`,
    fragmentShader:noiseShader+`
      varying vec2 v;
      uniform float aspect,drift,shadow,menu,flash;
      uniform sampler2D clouds,profile;
      mat2 rotate(float a){float s=sin(a),c=cos(a);return mat2(c,s,-s,c);}
      float dust(vec2 p){
        return .47*noise(p)+.29*noise(p*2.3+1.41)+.15*noise(p*5.3)+.09*noise(p*13.);
      }
      float star(vec2 uv,float k){
        vec2 cell=floor(uv);
        vec2 off=fract(uv)-.13-.74*vec2(hash(cell-19.),hash(cell+317.));
        float mag=hash(cell);
        float r=length(off);
        return smoothstep(.91,1.,mag)*exp(-r*r*k*(1.5-mag));
      }
      vec3 cosmos(vec2 p){
        vec2 f=rotate(-.46)*p;
        float d=dust(f*vec2(4.,9.)+19.);
        float mist=dust(f*vec2(5.,13.)+d*1.5);
        float veil=exp(-abs(f.y+.07+.3*(d-.5))*5.);
        float smoke=pow(max(mist+.38*d-.3,0.),2.1)*veil;
        vec3 col=vec3(.012,.024,.052)+vec3(.075,.132,.21)*(smoke*2.2+d*.17);
        col+=vec3(.22,.107,.063)*pow(smoke,.9)*smoothstep(.02,.34,f.x);
        float speck=star(p*102.,780.)*.72+star(p*54.,460.)*.75+star(p*28.,205.)*.74;
        speck+=star(p*195.,330.)*veil*.55;
        return col+speck*mix(vec3(.61,.77,1.),vec3(1.,.89,.77),d);
      }
      vec3 rings(float radius){
        float u=(radius*60268.-72000.)/70500.;
        vec3 a=texture2D(profile,vec2(clamp(u,0.,1.),.5)).rgb;
        return (step(0.,u)-step(1.,u))*a;
      }
      vec3 giant(vec2 uv,float slope,float tilt,vec3 l){
        vec2 q=rotate(-slope)*uv;
        float co=sqrt(1.-tilt*tilt);
        vec3 axis=vec3(0.,co,tilt);
        float b=q.y*co*tilt*.229;
        float a=1.+tilt*tilt*.229;
        float disc=b*b-a*(dot(q,q)+.229*q.y*q.y*co*co-1.);
        float z=(-b+sqrt(max(0.,disc)))/a;
        vec3 point=vec3(q,z);
        float lat=dot(axis,point);
        vec3 normal=normalize(point+.229*axis*lat);
        float shade=dot(normal,l);
        vec2 st=vec2(atan(point.x,co*point.z-tilt*q.y)*.159+.5+drift*.002,asin(clamp(lat*1.107,-1.,1.))*.31831+.5);
        float wind=noise(st*vec2(140.,120.));
        vec3 m=texture2D(clouds,st+vec2(0.,(wind-.5)*.001)).rgb;
        float curl=noise(st*vec2(90.,560.)+wind);
        float band=.98+.065*(curl-.5)+.074*(noise(st*vec2(1.,410.))-.5);
        vec3 rgb=pow(max(m,.001),vec3(1.34,1.62,1.85))*vec3(1.15,1.06,.94)*band;
        float dotLight=dot(l,axis);
        float t=-lat/max(.0001,dotLight);
        vec3 occlusion=rings(length(point+t*l));
        float blocking=t>0.?occlusion.g:0.;
        float f=smoothstep(-.16,.51,shade);
        vec3 lit=rgb*(.27+.86*sqrt(max(shade,0.)))*f;
        vec3 night=vec3(.027,.047,.082)+rgb*vec3(.057,.055,.061);
        vec3 color=night+lit*(1.-.76*blocking);
        float fresnel=pow(1.-clamp(normal.z,0.,1.),3.);
        color+=fresnel*mix(vec3(.073,.17,.29),vec3(.47,.33,.21),f)*(.55+.63*f);
        color+=vec3(.54,.26,.11)*exp(-abs(shade)*13.)*.17;
        return color;
      }
      void main(){
        float wide=smoothstep(.7,1.45,aspect);
        vec2 p=(v-.5)*vec2(aspect,1.);
        vec2 center=vec2(aspect*mix(.24,.20,wide),.247);
        center=mix(center,vec2(aspect*mix(.108,.226,wide),.261),menu);
        center+=vec2(sin(drift*.91)*.109,cos(drift*.78)*.039);
        float radius=mix(.293,.394,wide)+menu*mix(.014,.049,wide);
        float slope=.34;
        float tilt=.309;
        vec2 local=(p-center)/radius;
        vec2 q=rotate(-slope)*local;
        vec3 l=normalize(vec3(-.93,.57,.285));
        float edge=length(q*vec2(1.,1.097))-1.;
        vec3 color=edge<0.?giant(local,slope,tilt,l):cosmos(p+drift*.007);
        float day=smoothstep(-.42,.48,dot(q,l.xy));
        color+=exp(-abs(edge)*35.)*mix(vec3(.015,.029,.07),vec3(.147,.095,.062),day);
        color+=exp(-abs(edge)*187.)*mix(vec3(.07,.21,.31),vec3(.48,.35,.21),day);
        float rad=length(q/vec2(1.,tilt));
        vec3 opacity=rings(rad);
        if(rad<2.37&&rad>1.193&&(edge>=0.||q.y<0.)){
          vec3 point=vec3(q.x,q.y,-q.y*sqrt(1.-tilt*tilt)/tilt);
          float blocking=dot(point,l)<0.?smoothstep(.94,1.04,length(cross(point,l))):1.;
          vec3 ringColor=mix(vec3(.42,.42,.42),vec3(1.13,.878,.603),.22+.78*sqrt(opacity.r));
          ringColor*=.74+.26*noise(vec2(rad*470.,1.));
          ringColor=mix(vec3(.11,.148,.21),ringColor,blocking);
          color=mix(color,ringColor,clamp(.24*opacity.r+.85*opacity.b,0.,1.));
        }
        float horizon=p.y-.082*p.x-.028;
        float cloud=dust(p*vec2(4.,25.)+vec2(drift*.11,8.));
        vec3 haze=mix(vec3(.38,.505,.645),vec3(.95,.59,.317),smoothstep(-.54,.18,p.x));
        color=mix(color,haze,exp(-abs(horizon)*9.)*(.15+cloud*.67));
        color=mix(color,vec3(.036,.084,.135)+.18*cloud*vec3(.43,.7,.91),1.-smoothstep(-.25,-.055,horizon));
        float d=length((p-vec2(.007-.13*drift*.08,.032)));
        float glow=.016/(d+.009)+.86*exp(-d*23.)+1.38*exp(-d*72.);
        glow+=.28*exp(-abs(p.y-.032)*398.)*exp(-d*6.);
        color+=vec3(1.,.576,.256)*glow+vec3(1.,.86,.62)*(1.-smoothstep(.006,.009,d));
        color=mix(color,color*vec3(.18,.31,.57)+vec3(.015,.017,.044),shadow);
        color+=vec3(.94,.55,.24)*flash*exp(-abs(horizon)*4.);
        color*=1.-.25*smoothstep(.1,1.,length((v-.5)*1.6));
        color+=(hash(gl_FragCoord.xy)-.5)*.015;
        gl_FragColor=vec4(color,1.);
      }`
  }))
  pass.frustumCulled=false
  pass.renderOrder=-1000
  return {pass,uniforms}
}

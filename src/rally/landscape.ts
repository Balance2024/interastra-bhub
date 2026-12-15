import * as T from 'three'
import {smooth,mix,height,apron,center,trackSamples,trackResolution,shadowStart,shadowLength,finishLine} from './terrain.ts'
import {regolith} from './regolith.ts'
import {sun} from './sky.ts'
import {ejecta} from './ejecta.ts'
import {jumps,length,nearest,nearby,offset,route,printResolution,printSamples,stoneBounds,surfaceAt,width as roadWidth,wilderness} from './circuit.ts'
import {basinFloor,craters,field,halfWidth,printCount,printScale,printStart,stonesBox} from './basin.ts'
import {basinRocks} from './basinProps.ts'
import {circuitRocks} from './circuitProps.ts'

function axis(limit:number,step:number,mid=0){
  const side:number[]=[]
  let v=0
  while(v<limit)side.push(v+=step)
  while(v<6520){
    v+=v<limit+124?2.5:v<1150?8:v<2180?18:38
    side.push(v)
  }
  return [...side.slice().reverse().map(v=>mid-v),mid,...side.map(v=>mid+v)]
}

// Bake ridge visibility by propagating a light-height horizon column
// by column. This leaves the high-resolution live shadow for the vehicle.
function rangeStations(compact:boolean){
  const stations:number[]=[]
  let s=0
  while(s>-1310){s-=compact?1:.75;stations.push(s)}
  stations.push(-1480,-1650,-1890,-2210,-2800,-3400,-4750,-6300)
  stations.reverse()
  for(let n=0;n<9700;n+=n<200?2:n<4050?(compact?5:3):n<4830?10:39)stations.push(n)
  return stations
}
function surface(material:T.Material,loop:boolean,compact:boolean,moonshot:boolean){
  const step=compact?2.55:1.7
  const xx=moonshot?axis(38,compact?.9:.62):loop?axis(682,step,445):axis(81,.75)
  const ss=moonshot?rangeStations(compact):loop?axis(978,step,640):axis(630,1,120)
  const w=xx.length,h=ss.length,rows=new Float32Array(w*h)
  const shade=new Float32Array(w*h)
  const track=loop?new Float32Array(w*h*3):undefined
  const point=route()
  let last=new Float32Array(h),next=new Float32Array(h)
  for(let i=0;i<w;i++){
    let p=0
    const dx=i===0?0:xx[i]-xx[i-1]
    for(let j=0;j<h;j++){
      const k=j*w+i
      let z:number
      if(track){
        const x=xx[i],n=ss[j],p=nearest(x,n,point)
        if(p){
          const lane=offset(p,x,n)
          z=surfaceAt(p.s,lane,x,n)
          track[k*3]=roadWidth(p.s)
          track[k*3+1]=lane
          track[k*3+2]=p.s
        }else{
          z=wilderness(x,n)
          track[k*3]=-256
        }
      }else z=moonshot?basinFloor(xx[i],ss[j]):height(xx[i],ss[j])
      rows[k]=z
      const query=ss[j]-dx*sun.z/Math.abs(sun.x)
      while(p<h-2&&ss[p+1]<query)p++
      const t=Math.max(0,(query-ss[p])/(ss[p+1]-ss[p]))
      const horizon=i===0?z:mix(last[p],last[p+1],t)-dx*sun.y/Math.abs(sun.x)
      next[j]=Math.max(z,horizon)
      shade[k]=1-smooth(0,.26*dx,horizon-z)
      if(!i)shade[k]=1
    }
    const a=last;last=next;next=a
  }
  const land=new T.Group()
  const stride=loop?140:180
  for(let x=0;x<w-1;x+=stride)for(let s=0;s<h-1;s+=stride){
    const width=Math.min(w-x,stride+1),depth=Math.min(h-s,stride+1)
    const pos=new Float32Array(width*depth*3),nor=new Float32Array(pos.length)
    let reference:number|undefined
    const info=new Float32Array(width*depth*4),ids=new Uint16Array((width-1)*(depth-1)*6)
    let counter=0
    for(let z=0;z<depth;z++)for(let u=0;u<width;u++){
      const i=x+u,j=s+z,k=j*w+i,at=z*width+u
      pos[at*3]=xx[i];pos[at*3+1]=rows[k];pos[at*3+2]=-ss[j]
      const l=Math.max(0,i-1),r=Math.min(w-1,i+1),a=Math.max(0,j-1),b=Math.min(h-1,j+1)
      const nx=(rows[j*w+l]-rows[j*w+r])/(xx[r]-xx[l])
      const nz=(rows[b*w+i]-rows[a*w+i])/(ss[b]-ss[a])
      const f=1/Math.sqrt(1+nx*nx+nz*nz)
      nor[at*3]=nx*f;nor[at*3+1]=f;nor[at*3+2]=nz*f
      info[at*4]=shade[k]
      if(track){
        // Unwrap the distance on each tile before interpolation so the
        // finish line never paints the whole course onto one triangle.
        const d=track[k*3+2]
        if(reference===undefined&&track[k*3]>0)reference=d
        info[at*4+1]=track[k*3]
        info[at*4+2]=track[k*3+1]
        info[at*4+3]=nearby(d,reference??d)
      }else{
        info[at*4+1]=moonshot?halfWidth:apron(ss[j])
        info[at*4+2]=moonshot?0:center(ss[j])
        info[at*4+3]=ss[j]
      }
      if(u<width-1&&z<depth-1){
        ids[counter++]=at;ids[counter++]=at+1;ids[counter++]=at+width
        ids[counter++]=at+width;ids[counter++]=at+1;ids[counter++]=at+width+1
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(pos,3))
    g.setAttribute('normal',new T.BufferAttribute(nor,3))
    g.setAttribute('info',new T.BufferAttribute(info,4))
    g.setIndex(new T.BufferAttribute(ids,1))
    const tile=new T.Mesh(g,material)
    tile.receiveShadow=true
    land.add(tile)
  }
  return land
}
// A restart only needs to resample the small groups of vertices occupied
// by a crater or its reflection. Leave all highland tiles and buffers alone.
function activeCraters(root:T.Group){
  const edits:{g:T.BufferGeometry,ids:number[],parts:number}[]=[]
  for(const tile of root.children){
    const g=(tile as T.Mesh).geometry,p=g.getAttribute('position')
    if(p.getX(0)>25||p.getX(p.count-1)<-25||p.getZ(0)<26||p.getZ(p.count-1)>1110)continue
    const ids:number[]=[]
    let parts=0
    for(let i=0;i<p.count;i++){
      const x=Math.abs(p.getX(i)),s=-p.getZ(i)
      if(x>25)continue
      for(const pit of craters){
        if(Math.abs(s-pit.s)>pit.r*1.31+2||Math.abs(x-Math.abs(pit.x))>pit.r*1.31+2)continue
        ids.push(i)
        parts|=1<<pit.part
        break
      }
    }
    if(ids.length)edits.push({g,ids,parts})
  }
  let previous=-1
  return (layout:number)=>{
    if(previous===layout)return
    const pits=field(layout).craters
    const y=(x:number,s:number)=>basinFloor(x,s,pits)
    for(const {g,ids,parts} of edits){
      if(previous>=0&&!((previous^layout)&parts))continue
      const p=g.getAttribute('position'),normal=g.getAttribute('normal'),info=g.getAttribute('info')
      for(const i of ids){
        const x=p.getX(i),s=-p.getZ(i),z=y(x,s)
        p.setY(i,z)
        const nx=y(x-.5,s)-y(x+.5,s),nz=y(x,s+.5)-y(x,s-.5)
        const n=1/Math.hypot(nx,1,nz)
        normal.setXYZ(i,nx*n,n,nz*n)
        const rim=y(x-2,s-1.134)-.712
        info.setX(i,1-smooth(0,.26,rim-z))
      }
      p.needsUpdate=normal.needsUpdate=info.needsUpdate=true
      g.boundingSphere=null
    }
    previous=layout
  }
}

const vertex=`
  #include <common>
  #include <shadowmap_pars_vertex>
  attribute vec4 info;
  varying vec3 point,slope;
  varying vec4 sunlight;
  void main(){
    vec4 worldPosition=vec4(position,1.);
    vec3 transformedNormal=normalMatrix*normal;
    vec4 mvPosition=viewMatrix*worldPosition;
    point=position;slope=normal;sunlight=info;
    gl_Position=projectionMatrix*mvPosition;
    #include <shadowmap_vertex>
  }
`
const fragment=`
  #include <common>
  #include <packing>
  #include <shadowmap_pars_fragment>
  varying vec3 point,slope;
  varying vec4 sunlight;
  uniform sampler2D soil,stones,tracks;
  uniform vec3 vehicle[4],key;
  uniform int cars;
  uniform float record;
  void main(){
    vec2 p=point.xz;
    float s=sunlight.w;
    #ifdef CIRCUIT
      s=mod(s,${length}.);
    #endif
    float range=length(cameraPosition-point);
    vec4 macro=texture2D(soil,p*.0018+point.y*.0007);
    vec4 gravel=texture2D(soil,p*.0177+macro.rg*.012);
    vec4 grains=texture2D(soil,mat2(.81,.59,-.59,.81)*p*.119);
    vec4 fine=texture2D(soil,p*.66);
    #ifdef CIRCUIT
    float x=sunlight.z;
    float edge=abs(x)-sunlight.y;
    float bowl=max(smoothstep(458.,480.,s)*(1.-smoothstep(976.,1055.,s)),
                   smoothstep(2955.,2970.,s)*(1.-smoothstep(3230.,3272.,s)));
    float road=(1.-smoothstep(-3.,2.,edge+(gravel.b-.5)*4.+grains.r))*(1.-bowl);
    #elif defined(MOONSHOT)
    float x=p.x;
    float edge=abs(x)-sunlight.y;
    float road=(1.-smoothstep(-2.,2.,edge+(gravel.r-.5)*3.))*(1.-smoothstep(-.25,1.,s));
    #else
    float x=p.x-sunlight.z;
    float edge=abs(x)-sunlight.y;
    float bowl=smoothstep(0.,7.,s)*(1.-smoothstep(214.,235.,s));
    float road=(1.-smoothstep(-5.,1.,edge+(gravel.b-.5)*6.+grains.r))*(1.-bowl)
              *smoothstep(-452.,-413.,s)*(1.-smoothstep(652.,697.,s));
    #endif
    vec2 bump=macro.rg*.31+gravel.rg*.69+grains.rg*.74+fine.rg*.85-1.295;
    vec3 n=normalize(normalize(slope)+vec3(bump.x,0.,bump.y)*mix(.92,.34,road));
    float noise=macro.b*.24+gravel.b*.39+grains.b*.23+fine.b*.14;
    float ao=clamp(.7*(grains.a+fine.a)*.52+.34*gravel.a+.23,0.,1.);
    float albedo=.221+mix(.57,.34,road)*(noise-.5)-.041*road;
    // Regolith packed into longitudinal grooves by previous test runs.
    #ifdef CIRCUIT
    vec2 drift=texture2D(soil,vec2(x*.11,s*.0017)).rb-.5;
    #else
    vec2 drift=texture2D(soil,vec2(p.x*.11,p.y*.0017)).rb-.5;
    #endif
    float axle=abs(x+drift.y*.43+sin(s*.042)*.14+.26*sin(.024*s+.7)+.043*grains.r);
    float footprint=abs(axle-1.52);
    float pressed=1.-smoothstep(.193,.43,footprint+.043*(gravel.g-.5));
    float ripple=abs(fract((s+footprint*.41)*5.1)-.5);
    float rippleFade=1.-smoothstep(.012,.105,fwidth(s));
    float rib=(1.-smoothstep(.08,.23,ripple))*rippleFade;
    float scar=1.-smoothstep(.18,.583,abs(abs(x-.39*drift.x)-3.95));
    float lane=(1.-smoothstep(3.8,7.8,axle))*smoothstep(-433.,-388.,s);
    float bank=smoothstep(-3.,-1.6,edge)*(1.-smoothstep(-1.6,-.5,edge));
    albedo*=1.+road*(drift.x*.36-.167*pressed-.15*scar-.102*lane+.209*bank-.24*pressed*rib);
    // Beacon inlays at the launch and a pair of reflective borders on the receiver.
    float clips=1.-smoothstep(.32,.48,abs(fract(s*.1)-.5));
    float outer=abs(abs(x)-(sunlight.y-2.06));
    #ifdef CIRCUIT
    float verge=1.-smoothstep(.16,.33,abs(outer-.55));
    float blocks=1.-smoothstep(.35,.48,abs(fract(s*.15)-.5));
    float margin=(1.-smoothstep(.28,.48,outer))*blocks;
    float border=max(.76*verge,margin)*road;
    float run=max(smoothstep(335.,340.,s)*(1.-smoothstep(454.,459.,s)),
                  smoothstep(2884.,2889.,s)*(1.-smoothstep(2951.,2956.,s)));
    float pad=max(smoothstep(1043.,1050.,s)*(1.-smoothstep(1200.,1214.,s)),
                  smoothstep(3265.,3269.,s)*(1.-smoothstep(3380.,3390.,s)));
    float arrow=abs(fract((s+abs(x)*.54)*.096)-.49);
    float wing=(1.-smoothstep(.065,.101,arrow))*smoothstep(2.7,3.,axle)*(1.-smoothstep(12.3,12.7,axle))*run;
    float ribbon=1.-smoothstep(.22,.42,abs(axle-13.));
    float threshold=max(wing,pad*ribbon*clips)*road;
    float entry=1.-smoothstep(.5,.77,min(abs(s-456.),abs(s-2953.)));
    float coating=max(max(entry*road,threshold),border);
    float tracksOuter=1.-smoothstep(.28,.55,abs(abs(axle-7.)-1.53));
    albedo*=1.-road*(.22*tracksOuter+.07+.12*pad+.18*run);
    #elif defined(MOONSHOT)
    float border=road*(1.-smoothstep(.155,.36,abs(outer-.64)));
    float pad=smoothstep(-329.,-310.,s)*road;
    float scallop=(1.-smoothstep(.53,.76,outer))*(1.-smoothstep(.31,.39,abs(fract(s*.094)-.5)));
    float arrow=abs(fract((s+abs(x)*.63)*.068)-.5);
    float wing=(1.-smoothstep(.046,.073,arrow))*smoothstep(3.,3.25,axle)*(1.-smoothstep(14.7,15.,axle));
    float entry=1.-smoothstep(.39,.63,abs(s+1.65));
    float coating=max(max(border,scallop*road),max(entry*road,wing*pad));
    albedo*=1.-.21*pad;
    #else
    float bend=1.-smoothstep(-236.,-156.,s)+smoothstep(345.,418.,s);
    float paint=(1.-smoothstep(.128+.242*bend,.27+.241*bend,outer))*clips;
    float entry=(1.-smoothstep(.17,.39,abs(s+1.5)))*(1.-smoothstep(8.,9.,axle));
    float line=(1.-smoothstep(.18,.47,abs(abs(s-290.)-40.)))*(1.-smoothstep(17.4,18.6,axle));
    float pad=smoothstep(249.,250.,s)*(1.-smoothstep(330.,331.,s));
    // An outbound pair of bars at both ends of the graded landing.
    float landingEdge=abs(abs(p.x)-16.6);
    float marker=1.-smoothstep(.48,.59,landingEdge);
    float window=1.-smoothstep(.91,1.05,abs(fract((s-250.)/10.)-.5)*3.);
    float border=max(marker*window,1.-smoothstep(.11,.2,abs(landingEdge-1.06)))*pad;
    float gate=abs(abs(s-290.)-37.);
    float threshold=(1.-smoothstep(.6,.9,gate))*smoothstep(4.,4.25,axle)*(1.-smoothstep(14.3,14.6,axle));
    float coating=max(max(threshold,border),max(max(line,entry),paint*road));
    float arrow=abs(fract((s+abs(p.x)*.48)*.114)-.49);
    float wing=(1.-smoothstep(.046,.091,arrow))*smoothstep(3.8,4.25,axle)*(1.-smoothstep(7.91,8.4,axle));
    coating=max(coating,wing*smoothstep(-48.,-45.,s)*(1.-smoothstep(-11.,-9.,s)));
    albedo*=1.-.27*pad*road;
    #endif
    albedo*=1.-.46*max(0.,.91-slope.y);
    #ifdef CIRCUIT
    vec2 stoneUV=(vec2(point.x,-point.z)+vec2(${-stoneBounds.left}.,${-stoneBounds.south}.))/vec2(${stoneBounds.w}.,${stoneBounds.h}.);
    #elif defined(MOONSHOT)
    vec2 stoneUV=(vec2(point.x,s)+vec2(${-stonesBox.left}.,${-stonesBox.south}.))/vec2(${stonesBox.w}.,${stonesBox.h}.);
    #else
    vec2 stoneUV=(vec2(point.x,s)+vec2(196.,${-shadowStart}.))/vec2(392.,${shadowLength}.);
    #endif
    float stone=texture2D(stones,clamp(stoneUV,0.,1.)).r;
    float sunlit=sunlight.x;
    if(all(equal(stoneUV,clamp(stoneUV,0.,1.))))sunlit*=stone;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      if(range<155.){
        DirectionalLightShadow shadow=directionalLightShadows[0];
        sunlit*=getShadow(directionalShadowMap[0],shadow.shadowMapSize,shadow.shadowIntensity,
          shadow.shadowBias,shadow.shadowRadius,vDirectionalShadowCoord[0]);
      }
    #endif
    // Four independent live prints per rover. Finite tread width tapers in the distance.
    #ifdef CIRCUIT
    float station=s*${printResolution};
    float samples=${printSamples}.;
    float lateral=x;
    #elif defined(MOONSHOT)
    float station=clamp((s+${-printStart}.)*${printScale},0.,${printCount-2}.);
    float samples=${printCount}.;
    float lateral=p.x;
    #else
    float station=clamp((s+${-shadowStart}.)*${trackResolution}.,0.,${trackSamples-2}.);
    float samples=${trackSamples}.;
    float lateral=p.x;
    #endif
    float footprintDist=1.;
    if(range<155.&&edge<12.){
      for(int i=0;i<4;i++){
        if(i>=cars)break;
        float column=(float(i)+.5)*.25;
        vec4 u=texture2D(tracks,vec2(column,(floor(station)+.5)/samples));
        vec4 vNext=texture2D(tracks,vec2(column,(floor(station)+1.5)/samples));
        vec4 gap=abs(mix(u,vNext,fract(station))-lateral);
        footprintDist=min(footprintDist,min(min(gap.x,gap.y),min(gap.z,gap.w)));
      }
    }
    float stamp=1.-smoothstep(.262,.321,footprintDist+(fine.r-.5)*.05);
    float lug=abs(fract((s+footprintDist*.33)*8.85)-.5);
    float grooves=1.-smoothstep(.21,.32,lug);
    float depth=mix(.11,.24+.24*grooves,1.-smoothstep(.04,.136,fwidth(s)));
    albedo*=1.-depth*stamp;
    float shade=max(0.,dot(n,key));
    float view=max(.08,dot(n,normalize(cameraPosition-point)));
    float light=(shade*.73+.34*shade/(view+shade))*sunlit;
    vec3 color=(vec3(1.15,1.09,1.01)*light+vec3(.042,.05,.072)*(.4+.6*n.y))*max(.063,albedo)*ao;
    float pigment=clamp(coating*(.7+grains.a*.28-.46*gravel.r),0.,1.);
    #ifdef CIRCUIT
    vec3 sign=mix(vec3(1.,.26,.035),vec3(.84,.88,.92),max(pad,verge*.91));
    pigment=max(pigment,max(border,threshold)*(.96-.24*grains.r));
    color=mix(color,sign*(.19+light),pigment)+vec3(.51,.11,.009)*threshold*run;
    // Twin reflective bands line up with the last pair of landing pylons.
    float limit=min(abs(s-${jumps[0].lip+jumps[0].span}.),abs(s-${jumps[1].lip+jumps[1].span}.));
    float bar=1.-smoothstep(.81,1.05,abs(limit-1.8));
    float hash=1.-smoothstep(.39,.49,abs(fract((x+.8*s)*.19)-.5));
    vec3 orange=vec3(1.,.205,.018)*(.52+light);
    color=mix(color,orange,bar*road*(.6+.4*hash));
    float delta=mod(s+.5*${length}.,${length}.)-.5*${length}.;
    float stripe=1.-smoothstep(1.3,1.42,abs(delta));
    float check=mod(floor((x+.5)/1.33)+step(0.,delta),2.);
    #elif defined(MOONSHOT)
    vec3 sign=mix(vec3(1.,.28,.03),vec3(.15,.78,1.),pad);
    float line=max(coating*.82,pigment);
    color=mix(color,mix(sign,vec3(.94,.93,.96),border)*(.16+light),line);
    color+=vec3(.07,.35,.62)*wing*pad;
    // Lines across the measuring field, with a cyan stripe at the best jump.
    float halfKm=abs(mod(s+250.,500.)-250.);
    float tick=abs(mod(s+50.,100.)-50.);
    float lineAA=max(.26,fwidth(s)*.55);
    float zone=step(200.,s)*(1.-smoothstep(3650.,4350.,s));
    float marker=(1.-smoothstep(1.,1.+lineAA,halfKm))*(1.-smoothstep(36.,38.,axle));
    float minor=(1.-smoothstep(.33,.33+lineAA,tick))*smoothstep(11.,12.,axle)*(1.-smoothstep(21.,22.,axle));
    color=mix(color,vec3(1.,.36,.042)*(.29+light),zone*max(marker*.8,minor*.6)/max(1.,lineAA*.3));
    float passed=(1.-smoothstep(.88,.88+lineAA,abs(s-record)))*(1.-smoothstep(21.,22.,axle));
    color=mix(color,vec3(.09,.72,1.)*(.54+light),passed*step(1.,record));
    float stripe=0.,check=0.;
    #else
    vec3 sign=mix(vec3(.98,.32,.059),vec3(.83,.88,.93),step(200.,s)*(1.-border));
    pigment=max(pigment,max(border,threshold)*(.88-.29*grains.r));
    color=mix(color,sign*(.086+.93*light),pigment);
    float stripe=1.-smoothstep(1.1,1.35,abs(s-${finishLine}.));
    float check=mod(floor((x+.5)/1.18)+step(${finishLine}.,s),2.);
    #endif
    color=mix(color,vec3(.021+.67*check)*(.09+light),stripe*(1.-smoothstep(-2.,-.96,edge))*.89);
    float lens=smoothstep(400.,4100.,range);
    color=mix(color,color*vec3(.685,.737,.812)+vec3(.009,.012,.018),lens);
    for(int i=0;i<4;i++){
      if(i>=cars)break;
      vec3 v=(point-vehicle[i])/vec3(1.75,1.35,2.21);
      color*=1.-.83*exp(-dot(v,v)*.84);
    }
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`
export function landscape(compact:boolean,tracks:T.Texture,loop=false,moonshot=false){
  const rocks=moonshot?basinRocks(compact):loop?circuitRocks(compact):ejecta(compact)
  const uniforms={...T.UniformsUtils.clone(T.UniformsLib.lights),record:{value:0},soil:{value:regolith()},stones:{value:rocks.shadow},tracks:{value:tracks},vehicle:{value:Array.from({length:4},()=>new T.Vector3())},cars:{value:1},key:{value:sun}}
  const material=new T.ShaderMaterial({defines:moonshot?{MOONSHOT:1}:loop?{CIRCUIT:1}:{},lights:true,uniforms,vertexShader:vertex,fragmentShader:fragment})
  const root=surface(material,loop,compact,moonshot)
  const craterLayout=moonshot?activeCraters(root):undefined
  root.add(rocks.root)
  return {root,craterLayout,soil:uniforms.soil.value,record:uniforms.record,positions:uniforms.vehicle.value,cars:uniforms.cars}
}

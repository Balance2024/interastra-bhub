import * as T from 'three'
import {type Pose,type Course,type Ice,locate,extent,forecastBuffer,forecast,warning,random,fullSizeRange,sightRange} from './course.ts'
import {shape,spin,basis} from './bodies.ts'
import {fragmentMeshes} from './fragmentMesh.ts'

function iceMaterial(grain:T.Texture,frostMap:T.Texture,atlas:T.DataTexture,rows:number){
  return new T.ShaderMaterial({
    uniforms:{grain:{value:grain},frostMap:{value:frostMap},atlas:{value:atlas},shadow:{value:0},flash:{value:0}},
    vertexShader:`
      attribute vec4 edgeA,edgeB;
      varying vec3 N,V,point,geom,axisX,axisY;
      varying float light,range,rock,danger,side,tone;
      #ifdef PASSING
        varying float opacity;
      #endif
      uniform highp sampler2D atlas;
      vec4 surface(int id,int vertex){
        return texelFetch(atlas,ivec2(vertex%1024,id*${rows}+vertex/1024),0);
      }
      void main(){
        mat3 r=mat3(instanceMatrix);
        int id=int(instanceColor.z);
        tone=fract(instanceColor.z);
        danger=step(1.5,instanceColor.x);
        float blend=instanceColor.x-danger*2.;
        vec4 profile=surface(id,gl_VertexID);
        point=position*profile.w;
        if(blend<1.&&edgeA.w>=0.){
          vec4 a=surface(id,int(edgeA.w)),b=surface(id,int(edgeB.w));
          point=mix((edgeA.xyz*a.w+edgeB.xyz*b.w)*.5,point,blend);
          profile.xyz=mix((a.xyz+b.xyz)*.5,profile.xyz,blend);
        }
        vec4 p=instanceMatrix*vec4(point,1.);
        vec3 axes=vec3(length(r[0]),length(r[1]),length(r[2]));
        axisX=r[0]/axes.x;axisY=r[1]/axes.y;
        light=length(profile.xyz);
        // The inverse transpose keeps the light on the surface of a slab.
        geom=normalize(profile.xyz/axes);
        N=mat3(axisX,axisY,r[2]/axes.z)*geom;
        V=cameraPosition-p.xyz;
        range=length(V);
        rock=dot(axes,vec3(.33333));
        side=instanceColor.y;
        #ifdef PASSING
          // As ice crosses behind the tail, fade the whole silhouette
          // together so we never see a hollow rim. Keep threats visible.
          float rear=length(vec3(r[0].z,r[1].z,r[2].z));
          float passed=smoothstep(17.,49.,instanceMatrix[3].z+rear*.9);
          opacity=1.-passed*(1.-smoothstep(0.,.5,side));
        #endif
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 N,V,point,geom,axisX,axisY;
      varying float light,range,rock,danger,side,tone;
      #ifdef PASSING
        varying float opacity;
      #endif
      uniform float shadow,flash;
      uniform sampler2D grain,frostMap;
      void main(){
        vec3 v=normalize(V);
        vec3 facet=normalize(cross(dFdx(V),dFdy(V)));
        vec3 n=normalize(mix(normalize(N),facet,.41));
        vec3 key=normalize(vec3(-.86,.46,-.69));
        float frost=.44,veins=0.,variation=1.;
        if(rock>2.4&&range<1050.){
          vec3 p=point*(.38+min(.77,rock*.012))+vec3(.33,1.8,5.67)*tone;
          vec3 w=pow(abs(geom),vec3(4.));w/=max(.0001,dot(w,vec3(1.)));
          vec4 a=texture2D(frostMap,p.yz);
          vec4 b=texture2D(frostMap,p.zx+.62);
          vec4 c=texture2D(frostMap,p.xy+.34);
          vec4 sampleIce=a*w.x+b*w.y+c*w.z;
          vec3 d=vec3(0.,a.rg-.494)*w.x+vec3(b.g-.494,0.,b.r-.494)*w.y+vec3(c.rg-.494,0.)*w.z;
          vec3 fine=texture2D(grain,(p.xz+p.y*vec2(-.71,1.27))*.39).rgb-.5;
          mat3 turn=mat3(axisX,axisY,cross(axisX,axisY));
          n=normalize(n+turn*(d*1.36+fine*.34));
          frost=sampleIce.b;
          veins=(sampleIce.a-.50)*2.;
          variation=.50+1.05*frost+.19*fine.g-.15*veins;
        }
        float rim=pow(clamp(1.-abs(dot(n,v)),0.,1.),2.35);
        float lit=dot(n,key);
        float sheen=pow(max(0.,dot(n,normalize(v+key))),24.);
        float f=smoothstep(.09,.86,frost+.17*(tone-.5));
        float ice=.1+.8*smoothstep(.04,.92,tone);
        vec3 sun=mix(vec3(1.,.787,.552),vec3(.147,.338,.8),shadow);
        vec3 cold=vec3(.326,.687,.98);
        vec3 shade=mix(vec3(.071,.079,.096),vec3(.048,.099,.162),ice);
        shade+=mix(vec3(.078,.086,.096),vec3(.122,.174,.211),ice)*f;
        float wrap=smoothstep(-.1,.24,lit);
        vec3 base=mix(vec3(.43,.399,.362),vec3(.62,.82,.956),ice);
        vec3 color=shade*(.8+.42*n.y+.3*rim);
        color+=vec3(.086,.089,.105)*max(0.,dot(n,normalize(vec3(.53,-.63,.43))));
        color+=base*(.26+f*.64)*wrap*(.42+.72*max(0.,lit));
        color+=sun*max(0.,lit)*(.23+.45*f)+sun*sheen*(.21+.62*veins);
        color+=cold*(.22*rim+.23*veins)*smoothstep(-.65,.28,lit+.13);
        color+=sun*.24*max(.0,dot(n,normalize(vec3(.74,.4,-.65))))*frost;
        color+=cold*pow(max(0.,dot(n,normalize(vec3(.69,.13,-.73)))),2.)*.31;
        color+=sun*rim*wrap*.43;
        color*=light*variation*mix(.84,1.10,tone);
        color*=mix(vec3(1.),vec3(.35,.58,.91),shadow);
        color+=rim*vec3(.071,.122,.172)*(.33+.67*light);
        // Preserve the texture in a directly sunlit face at close range.
        float peak=max(max(color.r,color.g),color.b);
        if(peak>.61)color*=(.61+.39*(1.-exp(-2.56*(peak-.61))))/peak;
        // Distant surfaces retain the same terminator and relief as nearby
        // ones. The high sun catches a little dust close to its direction.
        float glint=pow(max(0.,dot(normalize(vec3(.07,.04,1.)),v)),28.);
        float haze=smoothstep(170.,1070.,range)*.087;
        vec3 dust=mix(vec3(.21,.273,.345),vec3(.059,.105,.183),shadow);
        color=mix(color,dust,haze)+sun*(.043*glint+.039*flash)*smoothstep(130.,600.,range);
        if(danger<.5)color*=vec3(.77,.85,.94);
        // The glint follows the predicted encounter, never a chosen route.
        float warning=.29+.59*rim+.38*max(0.,veins);
        color=mix(color,color*vec3(1.38,.78,.54)+vec3(1.,.29,.052)*warning,side);
        gl_FragColor=vec4(color,1.);
        #ifdef PASSING
          gl_FragColor.a=opacity;
        #endif
      }`
  })
}

export async function iceField(grain:T.Texture,compact:boolean){
  const load=new T.TextureLoader().loadAsync(new URL('./frost.png',import.meta.url).href)
  const {geometry,atlas,rows}=fragmentMeshes()
  const frost=await load
  frost.wrapT=frost.wrapS=T.RepeatWrapping
  const mat=iceMaterial(grain,frost,atlas,rows)
  const group=new T.Group()
  const skyCount=compact?1150:2300
  function batch(surface:T.BufferGeometry,material:T.ShaderMaterial,count:number){
    const mesh=new T.InstancedMesh(surface,material,count)
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.setColorAt(0,new T.Color())
    mesh.instanceColor!.setUsage(T.DynamicDrawUsage)
    mesh.count=0
    group.add(mesh)
    return mesh
  }
  const pools=geometry.map((surface,id)=>batch(surface,mat,[skyCount+520,1300,750,380,160][id]))
  // Keep depth testing and opaque draws for the field. Only nearby
  // fragments crossing the chase camera use the additional blended draw.
  const passing=batch(geometry[4],new T.ShaderMaterial({
    uniforms:mat.uniforms,vertexShader:mat.vertexShader,fragmentShader:mat.fragmentShader,
    defines:{PASSING:1},transparent:true,depthWrite:false
  }),64)
  const batches=[...pools,passing]
  const m=new T.Matrix4(),rotation=basis(),color=new T.Color()
  const asteroid:Ice={x:0,y:0,s:0,r:0,key:0}
  const path=forecastBuffer()
  const levels=[0,.006,.018,compact?.063:.043,compact?.165:.114]
  let time=0
  const put=(x:number,y:number,z:number,r:number,key:number,hit=false,warning=0)=>{
    const style=shape(key)
    const ratio=style.bound*r/Math.max(1,76-z)
    let level=4
    while(level>0&&ratio<levels[level])level--
    const blend=level?smooth(ratio,levels[level],levels[level]*1.39):1
    const mesh=hit&&z+style.bound*r>17?passing:pools[level]
    if(mesh.count>=mesh.instanceMatrix.count)return
    const q=spin(rotation,key,time)
    const a=r*style.x,b=r*style.y,c=r*style.z
    m.set(q.xx*a,q.yx*b,q.zx*c,x,
          q.xy*a,q.yy*b,q.zy*c,y,
          q.xz*a,q.yz*b,q.zz*c,z,0,0,0,1)
    mesh.setMatrixAt(mesh.count,m)
    color.setRGB((hit?2:0)+blend,warning,style.id+style.tone)
    mesh.setColorAt(mesh.count,color)
    mesh.count++
  }
  const rng=random(73713)
  // Use large decorative shapes only on the title screen. During flight
  // coarse ice comes from the same world cells that drive collisions.
  const belt=Array.from({length:skyCount+390},(_,i)=>{
    const far=i>=370
    const r=far?.38+5.3*rng()**3:2+29*rng()**3
    const s=rng()*1550-60
    const side=rng()<.5?-1:1
    const high=rng()<.082
    const below=rng()<.37
    let x=side*(121+r*1.76+rng()**1.57*(far?1190:480))
    let y=(rng()-.5)*(high?480:far?121:174)-31
    if(below){
      x=side*rng()*(far?1040:380)
      y=-79-r*1.89-rng()**2*(far?147:74)
    }
    return {x,y:y+x*.091*(Math.min(1,Math.abs(x)/400)),s,r,key:i+5}
  })
  const grit=Array.from({length:skyCount},(_,i)=>{
    const x=(rng()-.5)*2370
    return {x,y:(rng()-.5)*(rng()<.68?226:846)+x*.083-38,s:rng()*1510,
      r:.36+4.28*rng()**3,key:i+5}
  })
  const wrap=(v:number,n:number)=>v-n*Math.floor(v/n+.5)
  const smooth=T.MathUtils.smoothstep
  // Sub-metre splinters share a parent body's translation and drift
  // apart slowly along its fracture. Like the fine ring dust, these are
  // much smaller than Meridian and fade out before the ship passes.
  const chips=Array.from({length:41},()=>{
    const angle=rng()*Math.PI*2,along=Math.cos(angle),across=Math.sin(angle)
    const side=rng()-.5
    return Array.from({length:6+Math.floor(rng()*11)},()=>{
      const d=.74+rng()*1.78,w=(rng()-.5)*.68+.23*d
      return {x:d*along-across*w,y:.69*(d*across+along*w),z:side*d+rng()-.43,
        r:.26+.72*rng()**2,phase:rng()*6.28,key:Math.floor(rng()*1e6)}
    })
  })
  function splinters(x:number,y:number,z:number,r:number,key:number,fade:number){
    if(r<23||z> -18||z< -618||Math.abs(x)>420||Math.abs(y)>396)return
    const amount=fade*smooth(-z,18,84)*(1-smooth(-z,397,618))*smooth(r,23,36)
    if(amount<.05)return
    for(const c of chips[key%chips.length]){
      const wobble=Math.sin(c.phase+time*.38)
      const s=z+(c.z+wobble*.086)*r
      if(s> -8)continue
      const size=c.r*amount*smooth(-s,8,55)
      if(size>.12)put(x+(c.x+wobble*.13)*r,y+(c.y+wobble*.12)*r,s,size,c.key)
    }
  }
  const hero=[
    [-68,6,-28,22],[93,14,-33,20],[156,45,-124,29],[-123,32,-156,31],
    [-32,-37,-19,18],[49,-66,-39,28],[25,5,-93,6],[-54,3,-139,9],
    [3,-27,-55,9],[-118,-28,-46,26],[65,42,-95,10],[-23,27,-52,5]
  ]
  function draw(p:Pose,course:Course,menu:number,clock:number,shadow:number,flash:number,portrait=false){
    const vertical=portrait?2:1.45
    time=p.t
    mat.uniforms.shadow.value=shadow
    mat.uniforms.flash.value=flash
    for(const mesh of batches)mesh.count=0
    if(menu<.99){
      forecast(p,path)
      for(const b of course.ice){
        if(b.s<p.s-128||b.s>p.s+sightRange+11||Math.abs(b.x-p.x)>510||Math.abs(b.y-p.y)>470)continue
        const a=locate(b,p.t,asteroid)
        const x=a.x-p.x,y=a.y-p.y,z=p.s-a.s
        const reach=extent(b)
        if(z>Math.max(49,reach+18)||Math.abs(x)>2.28*(92-z)+a.r*2||Math.abs(y)>vertical*(116-z)+a.r*2)continue
        const lateral=Math.max(Math.abs(x),Math.abs(y)*1.12)
        // Preserve true scale through the approach and the entire pass.
        // Only taper silhouettes near the far and lateral streaming edges.
        const k=(1-smooth(-z,fullSizeRange,sightRange))*(1-smooth(lateral,312,448))
        if(k<.012)continue
        put(x,y,z,a.r*k*(1-menu),a.key,true,warning(p,b,path))
        splinters(x,y,z,a.r,a.key,k*(1-menu))
      }
    }
    const travel=p.s+menu*14*Math.sin(clock*.15)
    if(menu>.01){
      time=clock
      hero.forEach(([x,y,z,r],i)=>put(x+Math.sin(time*.29+i)*4.9,y+Math.cos(time*.28+i)*3.8,z,r*menu,i+93))
      for(const b of belt){
        const z=(b.s+60-(travel%1550)+1550)%1550-60
        if(Math.abs(b.x)>2.15*(90+z)+b.r*2)continue
        const drift=time*(.28+.023*(b.key%13))+b.key
        put(b.x+11*Math.sin(drift),b.y+9*Math.cos(drift*.817),-z,b.r*menu*Math.min(1,(1490-z)/174),b.key)
      }
    }
    if(menu<.99){
      time=p.t
      for(const b of grit){
        const z=T.MathUtils.euclideanModulo(b.s-travel,1510)
        const x=wrap(b.x-p.x,2370),y=wrap(b.y-p.y,846)
        if(Math.abs(x)>2.25*(90+z)||Math.abs(y)>vertical*(110+z))continue
        const d=(travel+z)%12000
        const divide=smooth(d,4560,5200)*(1-smooth(d,6650,7450))
        const fade=smooth(z,58,159)*(1-smooth(z,1250,1510))*(1-.72*divide)*
          (1-smooth(Math.max(Math.abs(x)/1185,Math.abs(y)/423),.73,1))
        if(fade<.04)continue
        put(x,y,-z,b.r*fade*(1-menu),b.key)
      }
    }
    for(const mesh of batches){
      mesh.instanceMatrix.needsUpdate=true
      mesh.instanceColor!.needsUpdate=true
    }
  }
  return {group,draw}
}

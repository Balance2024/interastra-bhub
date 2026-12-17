import * as T from 'three'
import {Vector3 as V} from 'three'
import {radius,type ImpactSample} from './event.ts'
import {fracture,centreAt,rotation,attitude,crush} from './fracture.ts'
import {groundClip,solarMask} from './umbra.ts'

// Displace shared vertices rather than a screen-facing impostor. Broad
// broken planes, scalloped crater rims and two scales of shattered rock.
export function geology(steps:number,heights?:Uint8Array){
  const geo=new T.BoxGeometry(2,2,2,steps,steps,steps)
  const p=geo.getAttribute('position')
  const basin=[
    [.25,.42,.87,.32,.105],[-.31,-.18,.92,.235,.069],
    [.44,-.2,.87,.37,.147],[-.68,.54,.49,.195,.085],
    [.04,-.46,.92,.125,.041],[.74,-.32,.61,.109,.048],
    [.58,.3,.76,.11,.032],[.21,.115,.96,.07,.026],
    [.64,.74,.2,.29,.12],[-.21,-.85,-.45,.38,.14]
  ].map(([x,y,z,r,d])=>({c:new V(x,y,z).normalize(),r,d}))
  const table=new Float32Array(65536)
  let s=3563
  for(let k=0;k<table.length;k++)table[k]=(s=s*16807%2147483647)/1073741824-1
  function noise(p:V,k:number){
    const x=p.x*k+173.3,y=p.y*k+12.56,z=p.z*k+95.49
    const i=Math.floor(x),j=Math.floor(y),l=Math.floor(z)
    const a=x-i,b=y-j,c=z-l,m=i+j*247+l*13817
    const plane=(o:number)=>(1-b)*((1-a)*table[o&65535]+a*table[(o+1)&65535])+
      b*((1-a)*table[(o+247)&65535]+a*table[(o+248)&65535])
    return (1-c)*plane(m)+c*plane(m+13817)
  }
  const attrib=new Float32Array(p.count*2),n=new V()
  for(let i=0;i<p.count;i++){
    n.fromBufferAttribute(p,i).normalize()
    let depth=0,rim=0
    for(const b of basin){
      const d=n.distanceTo(b.c)/b.r
      if(d>1.55)continue
      depth+=b.d*Math.min(.85,Math.max(0,1-d*d))
      rim+=b.d*.28*Math.exp(-((d-1)**2)*56)
    }
    const fracture=.038*Math.abs(noise(n,8.79))+.029*Math.abs(noise(n,18.69))
    const floor=T.MathUtils.smoothstep(depth,0,.12)
    const h=.994+.138*noise(n,2.25)-depth+rim+
      (.071*noise(n,4.76)-fracture+.027*noise(n,12.13)+.014*noise(n,28.47)+.007*noise(n,52.4))*(1-.76*floor)
    const r=radius*h
    p.setXYZ(i,r*(1.093*n.x-.07*n.y),r*n.y,r*.947*n.z)
    attrib[i*2]=T.MathUtils.clamp(1-depth*4+rim*3-fracture*6,.27,1.3)
    attrib[i*2+1]=.52+.39*noise(n,4.5)+.23*noise(n,17.6)
  }
  // For an irregular body diameter means the sphere with the same
  // volume. Preserve that measure exactly across all topography.
  const ix=geo.getIndex()!.array,a=new V(),b=new V(),c=new V()
  let volume=0
  for(let i=0;i<ix.length;i+=3){
    a.fromBufferAttribute(p,ix[i])
    b.fromBufferAttribute(p,ix[i+1])
    c.fromBufferAttribute(p,ix[i+2])
    volume+=a.dot(b.cross(c))/6
  }
  const ratio=Math.cbrt(4*Math.PI*radius**3/(3*volume))
  geo.scale(ratio,ratio,ratio)
  if(heights)for(let i=0;i<p.count;i++){
    n.fromBufferAttribute(p,i)
    n.set((n.x+.07*n.y)/1.093,n.y,n.z/.947)
    heights[i]=Math.round(T.MathUtils.clamp((n.length()/radius-.5)*320,0,255))
  }
  geo.setAttribute('facies',new T.BufferAttribute(attrib,2))
  geo.computeVertexNormals()
  return geo
}
export function asteroidShape(){
  // BoxGeometry's six grids have the same axis order and orientation
  // as a cube sampler. Reuse their radial heights for terrain shadows.
  const size=89,layer=size*size
  const heights=new Uint8Array(layer*6)
  const geo=geology(size-1,heights)
  const map=new T.CubeTexture(Array.from({length:6},(_,i)=>
    new T.DataTexture(heights.subarray(i*layer,(i+1)*layer),size,size,T.RedFormat)))
  map.format=T.RedFormat
  map.unpackAlignment=1
  map.minFilter=T.LinearFilter
  map.generateMipmaps=false
  map.needsUpdate=true
  const pieces=fracture(geo)
  geo.dispose()
  return {map,pieces}
}
export type AsteroidShape=ReturnType<typeof asteroidShape>

export function stone(noise:T.Data3DTexture,{map,pieces}:AsteroidShape){
  const scene=new T.Scene()
  // The bow shocks need to see the solid silhouette of every fragment.
  // Keep a high-resolution depth and colour crop of the tumbling pieces.
  const slab=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)})
  const crop=new T.Vector4(0,0,0,0)
  const depthToKm=new T.Vector2()
  const clear=new T.Color(),view=new T.Vector3()
  const mask=solarMask()
  const cover={...mask.uniforms,stoneColor:{value:slab.texture},stoneDepth:{value:slab.depthTexture},
    crop:{value:crop},depthToKm:{value:depthToKm}}
  const heads=pieces.map(()=>new T.Vector4())
  const tails=pieces.map(()=>new T.Vector4())
  const bounds=pieces.map(()=>new T.Vector3())
  const common={
    crop:{value:crop},
    rockfield:{value:noise},relief:{value:map},key:{value:new V()},up:{value:new V()},velocity:{value:new V()},
    entryHeat:{value:0},flightAge:{value:0},earthToRock:{value:new V()}
  }
  const views=pieces.map(piece=>{
    const uniforms={...common,earthPlane:{value:new T.Vector4()},earthCurve:{value:new T.Vector4()},
      spin:{value:new T.Matrix3()},pivot:{value:new V()},split:{value:0}}
    const material=new T.ShaderMaterial({
    uniforms,
    vertexShader:`
      attribute vec4 facies;
      uniform vec4 crop;
      varying vec4 surface;
      varying vec3 vPos,vNormal,ray;
      void main(){
        surface=facies;vPos=position;vNormal=normal;
        vec4 world=modelMatrix*vec4(position,1.);
        ray=world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
        gl_Position.xy=gl_Position.xy*crop.xy+gl_Position.w*crop.zw;
      }`,
    fragmentShader:`
      uniform highp sampler3D rockfield;
      uniform samplerCube relief;
      uniform vec3 key,up,velocity,pivot,earthToRock;
      ${groundClip}
      uniform float entryHeat,flightAge,split;
      uniform mat3 spin;
      varying vec3 vPos,vNormal,ray;
      varying vec4 surface;
      vec3 spherePoint(vec3 p){
        return vec3((p.x+.07*p.y)/1.093,p.y,p.z/.947)/${radius.toFixed(1)};
      }
      float visibleSun(vec3 pos,vec3 direction){
        vec3 o=spherePoint(pos),d=spherePoint(direction);
        float through=1.;
        for(int i=0;i<10;i++){
          float distance=.277*exp2(.6*float(i));
          vec3 p=o+distance*d;
          float h=textureCube(relief,p).r*(255./320.)+.5;
          float clear=length(p)-h;
          through=min(through,smoothstep(-.009,.004,clear+.0001*distance));
        }
        return through;
      }
      // Impact bowls and ejected rims stamped into the solid in rock
      // coordinates. Each support fits inside its cell. Filter out
      // features smaller than a pixel before they can shimmer in flight.
      vec4 scar(vec3 pos,vec3 face,float pitch,float footprint){
        float visible=1.-smoothstep(.047,.164,footprint*pitch);
        if(visible<=.0)return vec4(0.);
        vec3 at=pos*pitch;
        vec3 box=floor(at);
        vec4 seed=texelFetch(rockfield,ivec3(box)&ivec3(127),0);
        float radius=.13+.182*seed.w;
        vec3 r=(at-box-.5+(seed.xyz-.5)*(.92-2.62*radius))/radius;
        float d=length(r);
        if(d>1.30)return vec4(0.);
        vec3 tangent=r-face*dot(face,r);
        float steep=smoothstep(.16,.93,d)*(1.-smoothstep(.83,1.,d));
        float outer=smoothstep(.97,1.034,d)*(1.-smoothstep(1.05,1.3,d));
        float bowl=1.-smoothstep(.51,1.,d);
        float rim=1.-smoothstep(.0,.18,abs(d-1.));
        float strength=visible*(.55+.45*seed.r);
        return strength*vec4(tangent*(.54*outer-1.46*steep),.34*rim-.68*bowl);
      }
      void main(){
        vec3 offset=spin*vPos;
        if(heightAboveGround(offset)<0.)discard;
        vec3 n=normalize(vNormal);
        vec3 flatFace=normalize(cross(dFdx(vPos),dFdy(vPos)));
        n=normalize(mix(n,flatFace,.32));
        vec3 p=vPos*.062;
        vec4 block=texture(rockfield,p*.061);
        vec4 vein=texture(rockfield,p*.233+.009*block.yzw);
        vec4 grit=texture(rockfield,p*.89+.023*vein.rgb);
        vec4 dust=texture(rockfield,p*2.62);
        float crack=smoothstep(.008,.042,abs(vein.g-.55+.12*(grit.g-.5)));
        float albedo=(.58+.89*grit.g)*(.62+.69*dust.b)*(.74+.26*crack)*(.63+.89*block.x);
        vec3 face=n;
        float footprint=max(length(dFdx(vPos)),length(dFdy(vPos)));
        vec4 pits=scar(vPos,n,.347,footprint);
        pits+=scar(vPos+vec3(.72,2.8,4.1),n,1.17,footprint)*.82;
        pits+=scar(vPos,n,3.81,footprint)*.67;
        // Loose breccia on the benches, darker angular seams along
        // the walls. Keep the material attached to each broken slab.
        float slab=smoothstep(.29,.62,vein.a*.67+grit.g*.36);
        float chips=smoothstep(.38,.76,dust.b*.48+grit.r*.52);
        vec3 splinter=grit.gar-vec3(.52);
        vec3 strata=abs(fract(vein.bgr*3.8+block.raa)-.5)-.25;
        float detail=1.-smoothstep(.08,.31,footprint);
        vec3 coarse=normalize(splinter+.81*strata)*(.05+.35*slab);
        vec3 fines=(dust.rgb-.5)*(.26+.48*chips);
        n=normalize(n+pits.xyz+coarse*detail+fines);
        albedo*=max(.33,1.+pits.w)*(.82+.34*chips)*(.83+.31*slab);
        albedo*=.73+.27*smoothstep(.065,.21,abs(grit.b-.5)+.27*dust.r);
        vec3 v=normalize(-ray);
        vec3 s=normalize(spin*n),radial=normalize(spin*(vPos-pivot));
        float mu=max(0.,dot(v,s)),nl=max(0.,dot(s,key));
        vec3 centre=earthToRock+offset;
        float sunClear=length(centre-key*min(0.,dot(centre,key)))-6371.;
        float solarFlux=mix(.025,1.,smoothstep(-37.,48.,sunClear));
        float terminator=mix(visibleSun(vPos,key*spin),1.,split)*smoothstep(-.26,.16,dot(radial,key));
        float light=nl*solarFlux*terminator*(1.79/(mu+nl+.26));
        // Earthshine grazes the lower facets on the night side. Its
        // brightest direction tracks the sunward limb of the planet.
        vec3 rim=normalize(key-up*(dot(key,up)+.38));
        float clear=mix(visibleSun(vPos,rim*spin),1.,split);
        // Soft blue light from the Earth below the passing rock.
        float earthshine=smoothstep(-.56,.04,dot(key,up));
        vec3 broad=normalize(spin*face);
        float slope=max(0.,dot(-broad,up));
        float bounce=.122+.52*max(0.,dot(-s,up))+.23*slope;
        bounce+=earthshine*.097;
        float rake=.92*max(0.,dot(s,rim))*clear*smoothstep(-.21,.34,dot(radial,rim));
        bounce+=(1.-solarFlux*.78)*rake;
        vec3 tint=mix(vec3(.78,.83,.92),vec3(1.,.77,.55),surface.y);
        vec3 lit=tint*(vec3(.891,.79,.702)*light+vec3(.362,.516,.767)*bounce);
        float flake=pow(max(0.,dot(normalize(v+key),s)),21.)*terminator*solarFlux;
        lit+=vec3(.41,.356,.311)*flake*chips*crack;
        lit*=albedo*surface.x;
        vec3 c=pow(max(vec3(.0),lit),vec3(.68));
        float rimView=pow(1.-max(0.,dot(v,radial)),3.);
        c+=vec3(.058,.098,.173)*rimView*(.62+.55*dust.b);
        c+=vec3(.078,.095,.104)*pow(1.-mu,4.)*smoothstep(-.21,.87,dot(s,rim));
        float wake=dot(velocity,radial);
        float hot=entryHeat*max(0.,.47+1.5*wake+.38*(grit.r-.42)+.41*(vein.g-.56)-.12*surface.x);
        float edge=pow(1.-mu,2.)*entryHeat*(.18+.84*smoothstep(-.67,.4,wake));
        // Freshly exposed interiors are cold. Only gas threaded
        // through the opening seam and the windward lip can glow.
        bool facet=surface.w<0.;
        float elapsed=flightAge+(facet?-surface.w:surface.w/max(.01,surface.z));
        float seam=smoothstep(.31,.92,surface.z+.36*(grit.r-.41));
        float impulse=smoothstep(-1.42,-.01,elapsed)*(1.-smoothstep(.12,2.36,elapsed));
        float flow=.26*grit.r+.27*vein.g+.13*dust.b+.34*block.r;
        float baked=smoothstep(.47,.749,flow+.17*(vein.a-.42));
        float rind=smoothstep(.764,.984,length(spherePoint(vPos))+.065*(grit.r-.51));
        if(facet){
          float front=smoothstep(-.33,.73,dot(velocity,s));
          float gas=.048+.81*baked+.37*(1.-crack);
          hot=gas*(.11+.61*rind+1.29*front)*entryHeat+.77*impulse*baked;
          c*=.73+.27*vein.g;
          edge*=.62;
        }else{
          hot+=.78*impulse*seam+.53*(1.-crack)*vein.r*entryHeat;
          hot*=.23+flow*.77+.63*baked;
        }
        vec3 heat=vec3(1.,.153,.032)*hot+vec3(.79,.71,.39)*hot*hot;
        c+=heat+vec3(1.,.58,.29)*edge*1.53;
        // A turbulent boundary layer slides over each moving surface.
        // Its column is thicker along the limb, hottest on windward lips.
        vec3 point=spin*(vPos-pivot);
        float along=dot(point,velocity);
        vec3 crossflow=point-velocity*along;
        vec3 advect=crossflow+.166*along*velocity;
        vec4 scarf=texture(rockfield,(advect+velocity*(1.77*flightAge))*.0063);
        vec4 roll=texture(rockfield,(advect+velocity*(2.13*flightAge))*.0281+.017*scarf.brg);
        float lobe=smoothstep(.27,.81,.53*scarf.x+.39*roll.g+.14*dust.r);
        float filament=smoothstep(.47,.84,scarf.r*.39+roll.b*.49+grit.g*.21);
        float side=smoothstep(-.45,.84,.67*wake+.33*dot(s,velocity));
        float stream=smoothstep(-.57,.42,wake+.44*scarf.b-.17);
        float lip=pow(1.-mu,1.84);
        float sheath=(.02+.39*side+.21*stream+.81*lip)*(.17+.84*lobe+.43*filament);
        float shimmer=entryHeat*split;
        c+=vec3(1.23,.66,.28)*shimmer*sheath;
        c+=vec3(.52,.83,1.27)*sheath*sheath*side*shimmer;
        // Retain over-white hot faces through the display-space crop.
        gl_FragColor=vec4(c/3.,1.);
      }`
    })
    const mesh=new T.Mesh(piece.geometry,material)
    // A piece outside the crop can still throw its shadow into it.
    mesh.frustumCulled=false
    scene.add(mesh)
    return {piece,mesh,uniforms}
  })
  const basis=new T.Quaternion(),priorSpin=new T.Quaternion()
  const axis=new V(),offset=new V(),before=new V(),pivot=new V(),originShift=new V()
  const inverse=new T.Quaternion(),aim=new V(),across=new V(),front=new V(),vertex=new V(),advance=new V()
  function render(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,event:ImpactSample,origin:V,scale:number,width:number,height:number,detail:0|1|2){
    const {age,rock,toWorld,inbound,sunlight,entry,side}=event
    crop.set(0,0,0,0)
    if(age>9)return
    const zoom=camera.projectionMatrix.elements[5]
    let x0=1,y0=1,x1=-1,y1=-1
    const M=T.MathUtils
    axis.copy(inbound).normalize()
    rotation(age,side,basis)
    rotation(age-.86,side,priorSpin)
    common.key.value.copy(sunlight).applyQuaternion(toWorld)
    common.velocity.value.copy(axis).applyQuaternion(toWorld)
    common.up.value.set(0,1,0).applyQuaternion(toWorld)
    common.earthToRock.value.copy(rock).sub(event.earthCentre).applyQuaternion(toWorld)
    common.entryHeat.value=Math.max(entry,M.smoothstep(age,-1,0))
    common.flightAge.value=age
    for(const [i,{piece,mesh,uniforms}] of views.entries()){
      const seconds=Math.max(0,age-piece.when)
      const split=uniforms.split.value=M.smoothstep(seconds,0,1.18)
      centreAt(piece,age,basis,axis,offset)
      centreAt(piece,age-.86,priorSpin,axis,before)
      const position=originShift.copy(rock).add(offset)
      const elapsed=age-event.sites[i].w
      const compression=crush(position,elapsed,piece.r,event)
      const size=(i===0?M.lerp(radius,piece.r,split):piece.r*split)*compression
      bounds[i].set(size,size,0)
      heads[i].set(position.x,position.y,position.z,size)
      before.sub(offset).multiplyScalar(1/.86)
      tails[i].set(before.x,before.y,before.z,seconds)
      mesh.visible=compression>.006
      if(!mesh.visible)continue
      attitude(piece,age,basis,mesh.quaternion)
      if(seconds>0){
        // A flat plate can present either its broad face or a thin edge
        // to the observer. Fit the local shock to its actual extent on
        // the sky, measured normal to, and along, the projected velocity.
        inverse.copy(mesh.quaternion).invert()
        aim.copy(position).sub(origin).normalize()
        advance.copy(inbound).sub(before).normalize()
        across.crossVectors(aim,advance).normalize()
        front.crossVectors(across,aim)
        const projection=Math.max(.28,front.dot(advance))
        across.applyQuaternion(inverse)
        front.applyQuaternion(inverse)
        let left=0,right=0,nose=0
        const shape=piece.geometry.getAttribute('position')
        for(let k=0;k<shape.count;k++){
          vertex.fromBufferAttribute(shape,k).sub(piece.centre)
          const x=vertex.dot(across)
          left=Math.min(left,x)
          right=Math.max(right,x)
          nose=Math.max(nose,vertex.dot(front))
        }
        bounds[i].set((right-left)*.5+.29,nose/projection+.43,(left+right)*.5)
          .multiplyScalar(compression*split)
      }
      position.addScaledVector(pivot.copy(piece.centre).applyQuaternion(mesh.quaternion),-compression)
      event.surfaceForm(position,uniforms.earthPlane.value,uniforms.earthCurve.value,compression)
      mesh.position.copy(position).sub(origin).applyQuaternion(toWorld).multiplyScalar(scale)
      mesh.scale.setScalar(scale*compression)
      mesh.quaternion.premultiply(toWorld)
      uniforms.spin.value.setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(mesh.quaternion))
      uniforms.pivot.value.copy(piece.centre).multiplyScalar(split)
      if(!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere()
      const sphere=mesh.geometry.boundingSphere!
      view.copy(sphere.center).multiplyScalar(mesh.scale.x).applyQuaternion(mesh.quaternion)
        .add(mesh.position).applyMatrix4(camera.matrixWorldInverse)
      const r=sphere.radius*mesh.scale.x
      if(view.z>r)continue
      const z=Math.max(camera.near,-view.z)
      const x=view.x/z,y=view.y/z
      const half=zoom*r*(1+Math.max(Math.abs(x),Math.abs(y)))/Math.max(.001,z-r)
      x0=Math.min(x0,(zoom*x-half)/camera.aspect)
      y0=Math.min(y0,zoom*y-half)
      x1=Math.max(x1,(zoom*x+half)/camera.aspect)
      y1=Math.max(y1,zoom*y+half)
    }
    const previous=renderer.getRenderTarget(),alpha=renderer.getClearAlpha()
    renderer.getClearColor(clear)
    renderer.setClearColor(0,0)
    mask.cast(renderer,scene,camera,event,origin,scale)
    if(x0>=1||x1<=-1||y0>=1||y1<=-1){
      renderer.setRenderTarget(previous)
      renderer.setClearColor(clear,alpha)
      return
    }
    // During the pass the sphere can straddle the eye plane. Spend
    // the texture on the visible rock, with room for the shutter taps.
    const margin=28/Math.min(width,height)
    x0=Math.max(x0,-1-margin)
    x1=Math.min(x1, 1+margin)
    y0=Math.max(y0,-1-margin)
    y1=Math.min(y1, 1+margin)
    // Fit the crop to the closest useful sample grid. Snap to the output
    // pixel grid so the edge stays steady during the long-lens move.
    // Keep the larger allocation through a two-view dissolve.
    const edge=Math.max(slab.width,detail===2?1536:detail===1?896:448)
    const cx=Math.round(.25*(x0+x1)*width)
    const cy=Math.round(.25*(y0+y1)*height)
    const span=Math.max((x1-x0)*width,(y1-y0)*height)*.5+8
    const factor=Math.min(2,edge/span)/edge
    crop.set(width*factor,height*factor,-2*cx*factor,-2*cy*factor)
    const {near,far}=camera
    depthToKm.set(scale/near,scale*(1/far-1/near))
    slab.setSize(edge,edge)
    slab.depthTexture!.image.width=slab.depthTexture!.image.height=edge
    renderer.setRenderTarget(slab)
    renderer.clear()
    renderer.render(scene,camera)
    renderer.setRenderTarget(previous)
    renderer.setClearColor(clear,alpha)
  }
  return {render,heads,tails,bounds,cover,dispose(){
    mask.dispose()
    slab.dispose()
    map.dispose()
    for(const {mesh} of views){mesh.geometry.dispose();mesh.material.dispose()}
  }}
}

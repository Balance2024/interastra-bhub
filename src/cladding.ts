import * as T from 'three'
import {Vector3 as V} from 'three'
import {painted} from './finish.ts'

// Parametric outside skins. The four original corners and the edges of
// each glazing unit remain coincident with the inside pressure frame.
// A small crown and a rolled return change the reflection across a panel.
export function skin(a:V,b:V,c:V,d:V,reverse:boolean,glazed=false,flatLeft=false){
  const w=(a.distanceTo(b)+d.distanceTo(c))*.5
  const h=(a.distanceTo(d)+b.distanceTo(c))*.5
  const xs=[0,.013,.033,.082,.184,.344,.5,.656,.816,.918,.967,.987,1]
  const ys=[0,.023,.076,.218,.406,.594,.782,.924,.977,1]
  const p=[],uv=[],indices=[]
  const rise=Math.min(glazed?.037:.0067,Math.min(w,h)*(glazed?.018:.024))
  for(const [j,v] of ys.entries())for(const [i,u] of xs.entries()){
    const corner=a.clone().lerp(b,u).lerp(d.clone().lerp(c,u),v)
    const across=b.clone().sub(a).lerp(c.clone().sub(d),v)
    const up=d.clone().sub(a).lerp(c.clone().sub(b),u)
    const n=across.cross(up).normalize().multiplyScalar(reverse?-1:1)
    const fade=flatLeft?Math.cos(u*Math.PI*.5):Math.sin(u*Math.PI)
    const edge=flatLeft?1-u:Math.min(u,1-u)
    let height=rise*fade*Math.sin(v*Math.PI)
    if(!glazed){
      const du=Math.min(w*edge,.04)/.04
      const dv=Math.min(h*Math.min(v,1-v),.032)/.032
      height+=Math.min(.0085,w*.012,h*.012)*(1.-(1.-Math.min(du,dv))**2)
    }
    p.push(corner.addScaledVector(n,height))
    uv.push(u,v)
    if(i&&j){
      const k=p.length-1,m=xs.length
      if(reverse)indices.push(k-m-1,k,k-m,k-m-1,k-1,k)
      else indices.push(k-m-1,k-m,k,k-m-1,k,k-1)
    }
  }
  const geo=new T.BufferGeometry().setFromPoints(p)
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices);geo.computeVertexNormals()
  return geo
}

// The two short facets of each outer corner have no dividing post.
// Form a single continuous bent laminate between the real posts. At
// each seal it follows the exact polygonal cut of the pressure skin.
export function cornerPane(lower:V[],upper:V[],reverse:boolean){
  const points:V[]=[],uv:number[]=[],index:number[]=[]
  const nx=32
  const sections=[0,.006,.012,.021,.04,.075,.13,.19,.27,.36,.45,.55,.64,.73,.81,.87,.925,.96,.979,.988,.994,1]
  for(const [j,v] of sections.entries()){
    const [,a,m,b,c]=lower.map((p,i)=>p.clone().lerp(upper[i],v))
    const length=a.distanceTo(m)+m.distanceTo(b)
    const start=a.clone().add(new V(Math.sign(a.x)*.474*length,0,0))
    const end=b.clone().addScaledVector(c.clone().sub(b).normalize(),-.446*length)
    const bend=new T.CubicBezierCurve3(a,start,end,b)
    const roll=T.MathUtils.smoothstep(Math.min(v,1-v),0,.159)
    for(let i=0;i<=nx;i++){
      const u=i/nx
      const edge=u<.5?a.clone().lerp(m,u*2):m.clone().lerp(b,2*u-1)
      points.push(edge.lerp(bend.getPoint(u),roll))
      uv.push(u,v)
      if(i&&j){
        const k=points.length-1,w=nx+1
        if(reverse)index.push(k-w-1,k,k-w,k-w-1,k-1,k)
        else index.push(k-w-1,k-w,k,k-w-1,k,k-1)
      }
    }
  }
  const geo=new T.BufferGeometry().setFromPoints(points)
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

// Registration and two latch alignment marks printed directly on the
// raked aft sheet. Resample the ink row by row so the baseline remains
// straight as the trapezoid narrows toward the crown.
export function fleetMark(s:number){
  const mat=enamel(0xd7cebf)
  if(!globalThis.document)return mat
  const source=document.createElement('canvas'),plate=document.createElement('canvas')
  source.width=plate.width=1024
  source.height=plate.height=512
  const paint=source.getContext('2d')!,finish=plate.getContext('2d')!
  if(!finish?.drawImage)return mat
  paint.fillStyle='#fff';paint.fillRect(0,0,1024,512)
  paint.fillStyle='#474440'
  paint.font='bold 122px Helvetica Neue,Arial,sans-serif'
  const mid=s>0?118:906
  paint.textAlign='center'
  paint.fillText('07',mid,404)
  paint.fillStyle='#a14517'
  paint.fillRect(mid-66,418,132,7)
  paint.fillStyle='#645f57'
  paint.font='bold 14px Menlo,monospace'
  paint.fillText(s<0?'MERIDIAN  •  L':'MERIDIAN  •  R',mid,448)
  for(const x of [mid+167*s,mid+244*s]){
    paint.fillStyle='#746e67'
    paint.fillRect(x-4,421,43,15)
    paint.fillRect(x,440,36,4)
    paint.fillStyle='#f5eee7'
    paint.fillRect(x+2,425,22,7)
  }
  for(let y=0;y<512;y++){
    const w=1024*(1-2.743/3.737*(1-(y+.5)/512))
    finish.drawImage(source,s>0?0:1024-w,y,w,1,0,y,1024,1)
  }
  const map=new T.CanvasTexture(plate)
  map.flipY=true
  if(s>0){map.wrapS=T.RepeatWrapping;map.repeat.x=-1}
  map.anisotropy=8;map.colorSpace=T.SRGBColorSpace;mat.map=map
  return mat
}

export function enamel(color:number){
  const m=painted(color,.246,.426,1.06)
  const setup=m.onBeforeCompile
  m.customProgramCacheKey=()=> 'enamel-2'
  m.onBeforeCompile=(shader,renderer)=>{
    setup.call(m,shader,renderer)
    shader.vertexShader='varying vec2 plateCoord;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nplateCoord=uv;')
    shader.fragmentShader='varying vec2 plateCoord;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 inset=min(plateCoord,1.-plateCoord);
      float dist=min(inset.x,inset.y);
      float edgeWidth=clamp(fwidth(dist),.001,.085);
      float shadow=1.-smoothstep(.002-edgeWidth,.007+edgeWidth,dist);
      float sand=(.74+.53*blotch+.62*enamel+.6*satin)*exp(-dist*19.);
      float pepper=1.-texture2D(grain,toolUV*.082+.418).a;
      float scars=1.-texture2D(grain,toolUV*.029).a;
      float burr=texture2D(grain,toolUV*.019).r-.5;
      float film=texture2D(grain,toolUV*.0021).r-.5;
      float chip=max(0.,-.082-abrasion.z)*sand+(.57*scars+.56*pepper)*(.105+sand);
      float patina=(.063+.14*sand)*burr+.125*film;
      float panel=fract(dot(floor(shopPosition*vec3(.53,.77,.89)+.3),vec3(.376,.419,.581)));
      float stain=texture2D(grain,toolUV*vec2(.026,.004)).g-.5;
      float streak=texture2D(grain,toolUV*vec2(.173,.0081)).r-.5;
      float dirt=(stain*.62+streak*.43)*(.178+.32*sand);
      vec2 seat=inset-vec2(.052,.082);
      float hole=length(seat*vec2(1.,.89));
      float size=clamp(fwidth(hole),.0005,.11);
      float fixing=1.-smoothstep(.005-size*.36,.012+size*.43,hole);
      fixing*=1.-smoothstep(.031,.088,size);
      diffuseColor.rgb*=1.+dirt+patina+.056*(panel-.5)-.354*shadow-.224*sand-1.25*chip-.813*fixing;
      diffuseColor.rgb+=.015*exp(-abs(dist-.015)*143.);
      diffuseColor.rgb=max(diffuseColor.rgb,vec3(.003));
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+dirt*.26+.145*shadow-.187*fixing-.37*chip+.08*film,.135,.94);
    `)
  }
  return m
}

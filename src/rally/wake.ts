import * as T from 'three'
import {gravity,random,clamp,trackResolution,trackSamples,shadowStart} from './terrain.ts'
import {type Rover,tick} from './physics.ts'

import {printSamples,printResolution,wrap} from './circuit.ts'
import {printStart,printScale,printCount} from './basin.ts'
import {ArcadeRover} from './arcade.ts'

// Per-wheel imprints. An unloaded tire leaves a gap, including on rebound.
const none=512,cars=4,stride=cars*4
const ref=(s:number)=>Math.round((s-shadowStart)*trackResolution)
export function wake(compact:boolean,loop=false,moonshot=false){
  const count=moonshot?printCount:loop?printSamples:trackSamples
  let rng=random(32368)
  const lines=new Float32Array(count*stride).fill(none)
  const tracks=new T.DataTexture(lines,cars,count,T.RGBAFormat,T.FloatType)
  tracks.needsUpdate=true
  const previous=new Int32Array(stride).fill(-1)
  const size=compact?6800:16400
  const geo=new T.BufferGeometry()
  const births=new T.Float32BufferAttribute(new Float32Array(size*3).fill(-1000),3)
  const emission=new T.Float32BufferAttribute(new Float32Array(size*3),3)
  const detail=new T.Float32BufferAttribute(new Float32Array(size*3),3)
  for(const [name,attr] of Object.entries({position:births,velocity:emission,detail})){
    geo.setAttribute(name,attr);attr.setUsage(T.DynamicDrawUsage)
  }
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{now:{value:0},zoom:{value:900}},
    vertexShader:`
    attribute vec3 velocity,detail;
    varying vec3 density;
    uniform float now,zoom;
    void main(){
      float t=now-detail.x;
      if(t<0.||t>detail.y){
        gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
      }
      vec3 p=position+velocity*t;
      p.y-=${.5*gravity}*t*t;
      vec4 mv=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*mv;
      float sz=abs(detail.z)*zoom/max(.3,-mv.z);
      float sheet=step(detail.z,0.);
      gl_PointSize=clamp(sz,1.,mix(12.,65.,sheet));
      density=vec3((1.-smoothstep(.7-.6*sheet,1.,t/detail.y))*min(1.,sz*.82),fract(detail.z*500.),sheet);
    }`,
    fragmentShader:`
    varying vec3 density;
    void main(){
      float r=length(gl_PointCoord-.5);
      float falloff=1.-smoothstep(.11-.18*density.z,.5,r);
      falloff*=mix(1.,.165,density.z);
      gl_FragColor=vec4(mix(vec3(.39,.38,.37),vec3(.96,.922,.884),density.y),density.x*falloff*.85);
    }`
  })
  const points=new T.Points(geo,mat)
  points.frustumCulled=false
  let cursor=0,dirty=false
  function reset(){
    lines.fill(none);tracks.needsUpdate=true;previous.fill(-1)
    births.array.fill(-1000);births.needsUpdate=true
    detail.array.fill(0);detail.needsUpdate=true
    cursor=0;rng=random(32368)
  }
  function tickWake(r:Rover,car=0){
    const speed=r.speed
    // Cold regolith scatters from a striking tyre or sliding hull.
    const hit=Math.max(r.bottomStrike,r.strike)
    const scraping=r.hullContact&&speed>1
    if(hit>1.2||scraping){
      const burst=clamp(hit/12)
      const point=hit>1.2?r.strikePoint:r.position
      const floor=r.ground(point.x,-point.z)
      const grains=(compact?.46:1)*(burst*186+(scraping?Math.min(speed,20)*.46:0))
      for(let i=0;i<grains;i++){
        const spread=1.3+burst*5,lift=(rng()**2+.15)*(2+burst*3.2)
        births.setXYZ(cursor,point.x+(rng()-.5)*1.76,floor+.1+rng()*.26,point.z+rng()-.5)
        emission.setXYZ(cursor,(rng()-.5)*spread+r.velocity.x*.23,lift,(rng()-.5)*spread+r.velocity.z*.18)
        detail.setXYZ(cursor,r.time,Math.min(4,lift*2/gravity),.015+rng()**2*.07)
        cursor=(cursor+1)%size
      }
      dirty=true
    }
    for(let i=0;i<4;i++){
      const w=r.wheels[i],slot=car*4+i
      if(!w.normalLoad){previous[slot]=-1;continue}
      const p=w.contact
      let id=moonshot?Math.round((-p.z-printStart)*printScale):ref(-p.z),x=p.x
      if(r instanceof ArcadeRover){
        const dx=p.x-r.position.x,dn=r.position.z-p.z
        id=Math.round(wrap(r.s+dx*r.path.dx+dn*r.path.dn)*printResolution)
        x=r.lane+dx*r.path.dn-dn*r.path.dx
      }
      if(id>=0&&id<count){
        const last=previous[slot],n=id-last
        if(last>=0&&n>1&&n<4){
          for(let j=1;j<n;j++)lines[(last+j)*stride+slot]=lines[last*stride+slot]+(x-lines[last*stride+slot])*j/n
        }
        lines[id*stride+slot]=x;previous[slot]=id;tracks.needsUpdate=true
      }
      if(speed<1)continue
      const burst=clamp(w.normalLoad/8900+(loop||moonshot?r.impact*.055:0))
      const skid=clamp(w.slip/4)
      const amt=(compact?.48:1)*(car?.52:1)*tick*(Math.min(1,speed/18)*(142+380*skid)+burst*3180)
      const grains=Math.floor(amt+rng())
      const right=w.x>0?1:-1
      for(let j=0;j<grains;j++){
        const edge=rng()-.5
        const lift=(.08+rng()**2)*(1.85+.066*speed+burst*4)
        const speedScale=rng()*.32-.17
        const y=r.velocity.y*speedScale+lift
        const lateral=edge*(1.6+burst*4)+right*(rng()*1.55+burst*1.32)
        const dx=r instanceof ArcadeRover?r.path.dx:0,dn=r instanceof ArcadeRover?r.path.dn:1
        births.setXYZ(cursor,p.x+edge*.62*dn-dx*.31,p.y+.042+rng()*.049,p.z+.31*dn+dx*edge*.62)
        const toss=lateral-(r instanceof ArcadeRover?r.slide*speed*.28:0)
        emission.setXYZ(cursor,r.velocity.x*speedScale+toss*dn,y,r.velocity.z*speedScale+toss*dx)
        detail.setXYZ(cursor,r.time,Math.min(3.2,lift*2/gravity),.008+rng()**2*(.028+burst*.017))
        cursor=(cursor+1)%size
      }
      if(r instanceof ArcadeRover&&w.z>0&&!r.disabled){
        // The fine fraction of a sliding tire's spray stays low and fans
        // out sideways. It follows the same ballistic path as the pebbles.
        const drift=clamp((Math.abs(r.slide)-.075)*2.65)
        const spray=Math.max(drift,r.surge*.58,r.thrust*.86,burst>.8?3:0)
        const number=Math.floor(tick*spray*(compact?92:168)*(car?.58:1)+rng())
        for(let k=0;k<number;k++){
          const carry=.13+rng()*.34
          const lift=.5+rng()*1.52
          const toss=right*(.68+1.7*rng())-r.slide*speed*(.12+rng()*.3)
          births.setXYZ(cursor,p.x+(rng()-.5)*.68,p.y+.117,p.z+(rng()-.5)*.68)
          emission.setXYZ(cursor,r.velocity.x*carry+toss*r.path.dn,r.velocity.y*carry+lift,r.velocity.z*carry+toss*r.path.dx)
          detail.setXYZ(cursor,r.time,.34+rng()*.38,-(.18+rng()*.4))
          cursor=(cursor+1)%size
        }
        dirty=dirty||number>0
      }
      dirty=dirty||grains>0
    }
  }
  function draw(t:number,pixels:number){
    if(dirty){
      births.needsUpdate=emission.needsUpdate=detail.needsUpdate=true
      dirty=false
    }
    mat.uniforms.now.value=t
    mat.uniforms.zoom.value=pixels
  }
  return {points,tracks,reset,tickWake,draw}
}

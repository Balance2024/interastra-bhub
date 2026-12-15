import {clamp,random} from './math.ts'
import {step,advance,launchSpeed,arrival,skimDuration} from './motion.ts'
import {basis,spin,shape,envelope} from './bodies.ts'
export {clamp,mix,random} from './math.ts'

// All positions are in metres in a local frame co-moving with the simulated ring.
// Forward travel is positive s. The renderer rebases it around the pilot every frame.
export type Point={x:number,y:number}
export type Ice=Point & {s:number,r:number,key:number,t?:number}
export type Drifter=Ice & {dx:number,dy:number,ds:number,rate:number,epoch:number}
export type Pose=Point & {s:number,t:number,vx:number,vy:number,speed:number,boost:number,rush:number,pan:number}
export {step} from './motion.ts'
export function daySeed(date=new Date()){
  return Number(date.toISOString().slice(0,10).replaceAll('-',''))
}
export const sectors=['Outer rim','Ice canyon','The divide','Nightfall','First light']
export function sector(s:number){return Math.floor(s/2400)%sectors.length}

// Small independent excursions in a frame moving with the rest of the ring.
// Physics, the renderer, the warning reflections and the replay all sample
// the same orbit. t is the simulation clock, so a pause freezes everything.
export function locate(b:Drifter,t:number,out:Ice={...b}){
  const phase=(t-b.epoch)*b.rate
  const drift=Math.sin(phase)
  out.x=b.x+b.dx*drift
  out.y=b.y+b.dy*drift+Math.sin(phase*.61)*b.ds*.61
  out.s=b.s+b.ds*drift
  out.key=b.key;out.r=b.r;out.t=t
  return out
}

export type Position=Point & {s:number}
const tile=256
// Include the entire draw range even just before a cell boundary, plus
// the maximum longitudinal drift (10.5 m). Never reveal a newly loaded cell.
export const fullSizeRange=640
export const sightRange=990
const ahead=Math.ceil((sightRange+11)/tile)
// Keep the opening silhouettes learnable from all four sides. The last
// entry in a row, when present, selects a specific fracture and spin.
const launch=[
  [-68,-15,214,28,19,14,.57,110],[84,26,312,42,-24,-13,.54,109],[-84,47,435,14,-18,19,.59],
  [36,-60,524,19,27,-9,.48],[0,0,649,24,24,-9,.55,495391],[96,42,738,11,-27,14,.5],
  [-68,-49,795,23,19,11,.64]
]

// Every cell is addressed by absolute coordinates. The seed and address
// determine its contents. Crossing a seam, flying back or replaying a turn
// never rerolls a rock. No safe strip, outer wall or steering target.
function scatter(seed:number,i:number,j:number,k:number){
  const rng=random(seed^Math.imul(i,0x5bd1e995)^Math.imul(j,0x9e3779b9)^Math.imul(k,0x85ebca6b))
  const ice:Drifter[]=[]
  const add=(x:number,y:number,s:number,r:number,dx:number,dy:number,rate:number,introKey?:number)=>{
    const ds=(rng()-.5)*21,id=Math.floor(rng()*1e6),key=introKey??id
    // Bound the longest tip, including on an unusually elongated piece.
    r=Math.min(r,86/shape(key).bound)
    ice.push({x,y,s,r,dx,dy,rate,ds,epoch:arrival(s),key})
  }
  if(i===0&&j===0&&k<=3){
    const sign=seed%2===0?1:-1
    for(const [x,y,s,r,dx,dy,rate,key] of launch)if(Math.floor(s/tile)===k){
      add(s>700?x*sign:x,y,s,r,s>600?dx*sign:dx,dy,rate,key)
    }
    if(k<3)return ice
  }
  // Give a hard turn at launch the same breathing room as the centre.
  // Stagger the first outer fragments so they never form a flat wall.
  if(k===0)return ice
  const level=1-Math.exp(-k*tile/6900)
  const canyon=sector((k+.5)*tile)===1
  const stream=k%10===6||k%10===7
  const draw=6+level*7+rng()*3
  const normal=Math.floor(draw)
  // Add roughly one rock for every four originals without changing the
  // random sequence or trajectories of the existing obstacles.
  const count=normal+Math.floor(normal*.25+(draw-normal))
  const direction=rng()<.5?-1:1
  for(let attempt=0;attempt<count*4&&ice.length<count;attempt++){
    const x=(i+rng()-.5)*tile,y=(j+rng()-.5)*tile,s=(k+rng())*tile
    if(!i&&!j&&s<850)continue
    const big=canyon&&ice.length===0
    // A long tail of sizes. Numerous small fragments interleave with
    // occasional large remnants and much larger canyon walls.
    const r=big?44+12*rng():7.8+rng()**2.23*(stream?25:37)+2.7*level
    if(ice.some(b=>(b.x-x)**2+(b.y-y)**2+(b.s-s)**2<((b.r+r)*1.28)**2))continue
    const angle=stream?(rng()-.5)*.98+(direction<0?Math.PI:0):rng()*Math.PI*2
    const drift=(stream?32:17)+rng()*19+level*6
    add(x,y,s,r,Math.cos(angle)*drift,Math.sin(angle)*drift*.77,.4+.22*rng()+level*.19)
  }
  return k===1?ice.filter(b=>b.s>=Math.max(390+b.key%117,375+extent(b))):ice
}

// Stream a moving volume around the pilot. The renderer fades at the far
// periphery before a cell is released. A smaller list drives 120 Hz physics.
export class Course {
  seed:number
  ice:Drifter[]=[]
  nearby:Drifter[]=[]
  private cells=new Map<string,Drifter[]>()
  private ix=NaN
  private iy=NaN
  private iz=NaN
  constructor(seed:number){
    this.seed=seed
    this.extend({x:0,y:0,s:0})
  }
  extend(p:Position){
    const ix=Math.floor(p.x/tile+.5),iy=Math.floor(p.y/tile+.5),iz=Math.floor(p.s/tile)
    if(this.ix===ix&&this.iy===iy&&this.iz===iz)return
    this.ix=ix;this.iy=iy;this.iz=iz
    const cells=new Map<string,Drifter[]>()
    this.ice.length=this.nearby.length=0
    for(let k=Math.max(0,iz-1);k<=iz+ahead;k++){
      for(let j=iy-2;j<=iy+2;j++)for(let i=ix-2;i<=ix+2;i++){
        const key=i+','+j+','+k
        const chunk=this.cells.get(key)??scatter(this.seed,i,j,k)
        cells.set(key,chunk)
        for(const b of chunk){
          this.ice.push(b)
          if(Math.abs(b.x-ix*tile)<tile/2+196&&Math.abs(b.y-iy*tile)<tile/2+196&&
              b.s>iz*tile-128&&b.s<(iz+1)*tile+128)this.nearby.push(b)
        }
      }
    }
    this.cells=cells
  }
}
export type RunEvent='skim'|'crash'
export const freshPose=():Pose=>({x:0,y:0,vx:0,vy:0,s:0,t:0,speed:launchSpeed,boost:0,rush:0,pan:0})

export function extent(b:Ice){return shape(b.key).bound*b.r}

// Sample the hull and both nacelles in the same tumbling frame as the
// visible rock. This admits a close flight past the flat side of a slab.
// The last few per cent of tiny surface chips are deliberately forgiving.
const sections=[
  [0,-14,2.1],[0,-9,2.5],[0,-4,2.55],[0,1,2.55],[0,6,2.4],[0,11,2.15],
  [-5,5,1.9],[-5,10,2.1],[-5,15,1.9],[5,5,1.9],[5,10,2.1],[5,15,1.9]
]
const rotation=basis()
export function clearance(p:Position & {vx?:number,vy?:number},rock:Ice){
  const x=p.x-rock.x,y=p.y-rock.y,z=rock.s-p.s
  const body=shape(rock.key)
  const broad=Math.sqrt(x*x+y*y+z*z)-rock.r*body.bound-18
  if(broad>38)return broad
  const q=spin(rotation,rock.key,rock.t??0)
  const pitch=(p.vy??0)*.00172,yaw=-(p.vx??0)*.00172,roll=-(p.vx??0)*.59/188
  const a=Math.cos(pitch),b=Math.sin(pitch),c=Math.cos(yaw),d=Math.sin(yaw),e=Math.cos(roll),f=Math.sin(roll)
  let gap=Infinity
  for(const [wing,along,r] of sections){
    const px=x+wing*(c*e+d*b*f)+along*d*a
    const py=y+wing*a*f-along*b
    const pz=z+wing*(c*b*f-d*e)+along*c*a
    const distance=Math.sqrt(px*px+py*py+pz*pz)
    if(distance-rock.r*body.bound-r>=gap)continue
    const u=(px*q.xx+py*q.xy+pz*q.xz)/body.x
    const v=(px*q.yx+py*q.yy+pz*q.yz)/body.y
    const w=(px*q.zx+py*q.zy+pz*q.zz)/body.z
    const length=Math.sqrt(u*u+v*v+w*w)
    if(length<.001)return -r
    const h=envelope(body.id,u/length,v/length,w/length)
    gap=Math.min(gap,distance*(1-.968*h*rock.r/length)-r)
  }
  return gap
}

// Project the same forward integrator once per rendered frame, including
// any remaining boost. Steering is extrapolated along the current heading.
const horizon=2.5
const samples=Math.round(horizon/step)
export const forecastBuffer=()=>new Float64Array(samples+1)
export function forecast(p:Pose,path=forecastBuffer()){
  const future={s:p.s,speed:p.speed,boost:p.boost}
  path[0]=p.s
  for(let i=1;i<=samples;i++){
    advance(future)
    path[i]=future.s
  }
  return path
}

// Time the reflection from the first surface the hull would reach. A
// canyon wall can hit the nose long before its centre passes the pilot.
const incoming:Ice={x:0,y:0,s:0,r:0,key:0}
const projected={x:0,y:0,s:0,vx:0,vy:0}
export function warning(p:Pose,b:Drifter,path=forecast(p)){
  const limit=extent(b)+25
  const reach=limit+Math.abs(b.ds)
  if(b.s<p.s-reach||b.s>path[samples]+reach)return 0
  if(Math.abs(b.x-p.x)>limit+Math.abs(b.dx)+Math.abs(p.vx)*horizon||
     Math.abs(b.y-p.y)>limit+Math.abs(b.dy)+Math.abs(b.ds)*.61+Math.abs(p.vy)*horizon)return 0
  projected.vx=p.vx;projected.vy=p.vy
  // Start at the first possible overlap on the forward axis.
  let lo=0,hi=samples
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(path[mid]<b.s-reach)lo=mid+1
    else hi=mid
  }
  let strength=0
  for(let i=lo;i<=samples&&path[i]<=b.s+reach;i+=3){
    const dt=i*step
    projected.x=p.x+p.vx*dt;projected.y=p.y+p.vy*dt;projected.s=path[i]
    locate(b,p.t+dt,incoming)
    if((projected.x-incoming.x)**2+(projected.y-incoming.y)**2+(projected.s-incoming.s)**2>limit*limit)continue
    const gap=clearance(projected,incoming)
    if(gap>=6)continue
    const u=clamp((dt-.9)/(horizon-.9),0,1)
    const intensity=1-u*u*(3-2*u)
    strength=Math.max(strength,clamp((6-gap)/8,0,1)*intensity)
    if(gap<=-2)break
  }
  return strength
}

export class Run {
  course:Course
  pose=freshPose()
  crashed=false
  contact?:Ice
  skims=0
  chain=0
  topSpeed=launchSpeed
  private lastSkim=-Infinity
  private near=new Set<Drifter>()
  private current:Ice={x:0,y:0,s:0,key:0,r:0}
  constructor(seed:number){this.course=new Course(seed)}
  // At 120 Hz even a boost moves less than three metres per tick.
  tick(target:Point):RunEvent|undefined{
    if(this.crashed)return
    const p=this.pose,dt=step
    const dx=target.x-p.x,dy=target.y-p.y
    const accel=1-Math.exp(-23*dt)
    const gain=Math.min(11,188/Math.max(.001,Math.hypot(dx,dy)))
    p.vx+=(gain*dx-p.vx)*accel
    p.vy+=(gain*dy-p.vy)*accel
    p.x+=p.vx*dt
    p.y+=p.vy*dt
    p.t+=dt
    advance(p)
    this.topSpeed=Math.max(this.topSpeed,p.speed)
    this.course.extend(p)
    p.rush=0
    for(const b of this.course.nearby){
      if(Math.abs(b.s-p.s)>128||Math.abs(p.x-b.x)>180||Math.abs(p.y-b.y)>180)continue
      const rock=locate(b,p.t,this.current)
      const d=clearance(p,rock)
      if(d<0){this.crashed=true;this.contact={...rock};return 'crash'}
      const rush=1-d/36
      if(rush>p.rush){
        p.rush=rush
        p.pan=clamp((rock.x-p.x)/28,-1,1)
      }
      if(d<7.5&&p.s-rock.s<extent(b)+18)this.near.add(b)
    }
    let skim=false
    for(const b of this.near){
      // Award the boost only after the tail clears that particular object.
      if(p.s-locate(b,p.t,this.current).s<extent(b)+18)continue
      this.near.delete(b)
      this.skims++
      this.chain=p.t-this.lastSkim<3.75?this.chain+1:1
      this.lastSkim=p.t
      p.boost=skimDuration
      skim=true
    }
    if(skim)return 'skim'
  }
}

// Only completed simulation ticks count. A pause, the title transition
// and slow-motion playback cannot add to survival time.
export function survivalTime(seconds:number){
  const ticks=Math.floor(seconds*100+1e-6)
  const padded=(n:number)=>String(n).padStart(2,'0')
  const minutes=Math.floor(ticks/6000)
  const prefix=minutes>=60?Math.floor(minutes/60)+':'+padded(minutes%60):String(minutes)
  return prefix+':'+padded(Math.floor(ticks/100)%60)+'.'+padded(ticks%100)
}

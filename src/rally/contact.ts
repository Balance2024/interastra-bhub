import {Vector3 as V} from 'three'
import {Rover,droop,mass} from './physics.ts'
import {apron,center,clamp,finishLine,height} from './terrain.ts'

// All physical course furniture uses these same coordinates in the renderer.
// Light markers hinge at the ground. The launch towers and gantry stay put.
export type Marker={x:number,y:number,s:number,side:number,h:number,kind:'pole'|'tower'|'chevron'|'finish'}
export const markers:Marker[]=[]
function add(s:number,side:number,kind:Marker['kind'],h:number,offset:number){
  const x=center(s)+side*offset
  const y=kind==='finish'?height(center(s),s)-2.2:height(x,s)
  markers.push({x,y,s,side,h,kind})
}
for(const s of [-407,-388,-368,-348,-328,-308,-288,-268,-248,-228,-200,-175,-150,-125,-100,-75,-50,-25,-2,249,269,289,309,329,355,375,395,415,435,455,475,495,515,535,555,575,595,615,645,672]){
  const main=s===-2||s===249||s===329
  for(const side of [-1,1])add(s,side,main?'tower':'pole',main?6:s<0?1.65:2.9,apron(s)-.5)
}
for(const s of [-360,-343,-325,-295,-272,-249,-226,385,424,463,502,541,580]){
  add(s,s< -300?-1:1,'chevron',s>0?3.75:2.65,apron(s)+.82)
}
for(const side of [-1,1])add(finishLine,side,'finish',12,11.4)

type Ball={p:V,r:number}
type Solid=Ball&{post?:Marker,top?:number}
type Fall={time:number,axis:V,speed:number}
// Individual rocks are part of the course, independent of the device's
// decorative pebble budget. They leave room to get back onto the track.
export const boulders:Ball[]=[]
for(const [s,side,offset,r] of [
  [-343,1,8,1.75],[-306,-1,5.5,1.87],[-275,-1,9,2.1],[-246,1,6.3,2.32],
  [-202,-1,12.3,2.8],[-176,1,8.2,2.35],[-142,-1,9,2.12],[-116,1,4.9,1.37],
  [-87,-1,6,1.89],[-70,1,8,2.51],[-36,-1,10,2.28],[-18,1,6.2,1.72],
  [229,-1,12,2.1],[261,1,7,2.45],[286,-1,5,1.65],[313,1,8,2.7],
  [364,-1,12,2.29],[411,1,6.5,1.85],[447,-1,9,1.7],[480,1,6,2.36],
  [511,-1,7,2.37],[532,1,7.6,2.61],[562,1,14,3.15],[598,-1,6,2.33],
  [620,1,6.8,1.77],[656,-1,12,2.86],[686,1,7.3,2.34]
]){
  const x=center(s)+side*(apron(s)+offset)
  boulders.push({p:new V(x,height(x,s)-r*.135,-s),r})
}
const solids=new Map<number,Solid[]>()
function index(solid:Solid){
  const {p,r}=solid
  const last=Math.floor((-p.z+4+r)/16)
  for(let i=Math.floor((-p.z-4-r)/16);i<=last;i++){
    if(!solids.has(i))solids.set(i,[])
    solids.get(i)!.push(solid)
  }
}
for(const rock of boulders)index(rock)
for(const m of markers){
  const {x,y,s,kind,h,side}=m
  const r=kind==='finish'?.48:kind==='tower'?.205:.116
  if(kind==='chevron'){
    const scale=s>0?1.42:1
    for(const k of [-1,0,1]){
      index({p:new V(x+k*.92*scale,y+.45*scale,-s+k*.5*side*scale),r:.4*scale,top:y+2.3*scale,post:m})
    }
  }else{
    index({p:new V(x,y,-s),r,top:y+h,post:m})
    if(kind==='tower')index({p:new V(x+side*.53,y+2.6,-s),r:.36,top:y+5.6,post:m})
  }
}

// Rounded contact proxies for each wheel, bumper, sill and cab corner.
// Buffers are reused across all pairs. Longitudinal and vertical separation
// therefore work in the air as well as on opposite sides of a bank.
function proxy(){
  return Array.from({length:14},()=>({p:new V(),r:0}))
}
const left=proxy(),right=proxy()
function fit(rover:Rover,balls:Ball[]){
  let count=0
  function put(x:number,y:number,z:number,r:number){
    const ball=balls[count++]
    ball.p.set(x,y,z).applyQuaternion(rover.orientation).add(rover.position)
    ball.r=r
  }
  for(const w of rover.wheels)put(w.x*.852,w.compression-droop,w.z,.668)
  for(const sign of [-1,1]){
    put(.84*sign,.03,0,.53)
    for(const end of [-1,1]){
      put(.53*sign,.21,end*1.61,.663)
      put(.4*sign,.79,end*.512-.295,.604)
    }
  }
}
const n=new V(),point=new V(),ra=new V(),rb=new V(),relative=new V(),other=new V(),j=new V(),tangent=new V()
function record(r:Rover,speed:number,dv:number){
  if(speed>r.strike){r.strike=speed;r.strikePoint.copy(point)}
  r.shock=Math.max(r.shock,dv)
}
function resolve(a:Rover,b:Rover|undefined,depth:number,breakaway=false){
  ra.copy(point).sub(a.position)
  relative.crossVectors(a.rotation,ra).add(a.velocity)
  if(b){
    rb.copy(point).sub(b.position)
    relative.sub(other.crossVectors(b.rotation,rb).add(b.velocity))
  }
  const closing=-relative.dot(n)
  if(closing>0){
    const inverse=a.inverseMass(ra,n)+(b?b.inverseMass(rb,n):breakaway?1/12:0)
    const intensity=closing*(closing>1.4?1.17:1)/inverse
    j.copy(n).multiplyScalar(intensity)
    tangent.copy(relative).addScaledVector(n,closing)
    const speed=tangent.length()
    if(speed>1e-6&&!breakaway){
      tangent.multiplyScalar(1/speed)
      const slide=a.inverseMass(ra,tangent)+(b?b.inverseMass(rb,tangent):0)
      j.addScaledVector(tangent,-Math.min(intensity*.24,speed/slide))
    }
    const change=j.length()/mass
    a.impulse(ra,j)
    record(a,breakaway?Math.min(2.4,closing):closing,change)
    if(b){
      b.impulse(rb,j.negate())
      record(b,closing,change)
    }
  }
  if(!breakaway){
    // Remove overlap without adding velocity or energy to either chassis.
    const correction=Math.max(0,depth-.003)*(b?.38:.76)
    a.position.addScaledVector(n,correction)
    if(b)b.position.addScaledVector(n,-correction)
  }
}

export function bump(a:Rover,b:Rover){
  if(a.position.distanceToSquared(b.position)>40)return false
  fit(a,left);fit(b,right)
  let touched=false
  for(const u of left)for(const v of right){
    const gap=u.r+v.r
    const d2=u.p.distanceToSquared(v.p)
    if(d2>=gap*gap||d2<1e-12)continue
    const d=Math.sqrt(d2)
    n.subVectors(u.p,v.p).multiplyScalar(1/d)
    point.copy(u.p).addScaledVector(n,(gap-d)*.5-u.r)
    resolve(a,b,gap-d)
    touched=true
  }
  return touched
}

export class Course {
  readonly fallen=new Map<Marker,Fall>()
  contact(a:Rover){
    const list=solids.get(Math.floor(a.s/16))
    if(!list)return
    let ready=false
    for(const solid of list){
      const {post,p,r,top}=solid
      if(Math.abs(a.position.x-p.x)>3.4+r||Math.abs(a.position.z-p.z)>3.4+r||post&&this.fallen.has(post))continue
      if(!ready){fit(a,left);ready=true}
      for(const u of left){
        const gap=u.r+r
        n.copy(p)
        if(top!==undefined)n.y=clamp(u.p.y,p.y,top)
        n.subVectors(u.p,n)
        const d2=n.lengthSq()
        if(d2>=gap*gap||d2<1e-12)continue
        const d=Math.sqrt(d2)
        n.multiplyScalar(1/d)
        point.copy(u.p).addScaledVector(n,-u.r)
        if(post&&(post.kind==='pole'||post.kind==='chevron')){
          const axis=new V(a.velocity.z,0,-a.velocity.x).normalize()
          if(axis.lengthSq()<.1)axis.x=-1
          this.fallen.set(post,{time:a.time,axis,speed:clamp(a.speed*.52,2,12)})
          resolve(a,undefined,gap-d,true)
          break
        }
        resolve(a,undefined,gap-d)
        // The preceding impulse has already separated this pair.
        fit(a,left)
      }
    }
  }
}

import {speedLimit} from './motion.ts'
import {clamp,mix,step,type Pose} from './course.ts'

// Keep the most recent five seconds in full precision for instant replay.
// The separate pace recording samples at 15 Hz for the current UTC course.
const tail=5
const rate=15
const maxFrames=rate*60*30
const tickInterval=Math.round(1/(rate*step))
const historySize=Math.round(tail/step)+2
// Recordings from an earlier field no longer line up with moving ice.
// Leave those recordings and the all-time survival result intact.
export const storageKey='interastra.run.ghost.6'
export type Trace=Pick<Pose,'t'|'s'|'x'|'y'>
export type Recording={seed:number,seconds:number,points:Trace[]}
function blend(a:Pose,b:Pose,r:number):Pose{
  return {
    t:mix(a.t,b.t,r),s:mix(a.s,b.s,r),x:mix(a.x,b.x,r),y:mix(a.y,b.y,r),
    vx:mix(a.vx,b.vx,r),vy:mix(a.vy,b.vy,r),
    speed:mix(a.speed,b.speed,r),boost:mix(a.boost,b.boost,r),
    rush:mix(a.rush,b.rush,r),pan:mix(a.pan,b.pan,r)
  }
}
export class FlightTape {
  private recent:Pose[]=new Array(historySize)
  private ticks=0
  points:Trace[]=[]
  record(p:Pose){
    if(this.ticks%tickInterval===0&&this.points.length<maxFrames){
      this.points.push({t:p.t,s:p.s,x:p.x,y:p.y})
    }
    const index=this.ticks%historySize
    if(this.recent[index])Object.assign(this.recent[index],p)
    else this.recent[index]={...p}
    this.ticks++
  }
  get duration(){return Math.min(tail,Math.max(0,(this.ticks-1)*step))}
  sample(time:number):Pose{
    const end=this.ticks-1
    const tick=end-(this.duration-clamp(time,0,this.duration))/step
    const first=Math.max(0,Math.floor(tick)),second=Math.min(first+1,end)
    return blend(this.recent[first%historySize],this.recent[second%historySize],tick-first)
  }
}
export function pace(data:Recording,time:number):Trace|undefined{
  const i=Math.floor(time*rate)
  const a=data.points[i],b=data.points[i+1]
  if(!a||!b)return
  const r=time*rate-i
  return {t:time,s:mix(a.s,b.s,r),x:mix(a.x,b.x,r),y:mix(a.y,b.y,r)}
}

// Quantise absolute coordinates without assuming a limited flight area.
// Two UTF-16 words retain each signed 32-bit value. JSON preserves the
// resulting code units, including isolated surrogate pairs.
const pack=(v:number)=>String.fromCharCode(v&65535,v>>>16)
export function encode(data:Recording){
  let raw=''
  for(const p of data.points){
    raw+=pack(Math.round(p.x*10))+pack(Math.round(p.y*10))+pack(Math.round(p.s*100))
  }
  return JSON.stringify([data.seed,data.seconds,raw])
}
export function decode(value:string,seed:number):Recording|undefined{
  try{
    const [day,seconds,raw]=JSON.parse(value)
    if(seed!==day||!Number.isFinite(seconds)||seconds<=0||typeof raw!=='string'||
      !raw.length||raw.length%6||raw.length>maxFrames*6)return
    const unpack=(i:number)=>raw.charCodeAt(i)|(raw.charCodeAt(i+1)<<16)
    const points:Trace[]=[]
    for(let i=0;i<raw.length;i+=6){
      const x=unpack(i)/10,y=unpack(i+2)/10,s=unpack(i+4)/100,t=i/(6*rate)
      if(t>seconds+.001||Math.hypot(x,y)>188*t+.1||s>speedLimit*t+.01||s<(points.at(-1)?.s??0))return
      points.push({x,y,s,t})
    }
    return {seed,seconds,points}
  }catch{return}
}
export function loadGhost(seed:number){
  try{return decode(localStorage.getItem(storageKey)??'',seed)}catch{return}
}
export function saveGhost(run:Recording){
  try{
    const saved=loadGhost(run.seed)
    if(!saved||saved.seconds<run.seconds)localStorage.setItem(storageKey,encode(run))
  }catch{/* Session-only play still works with storage disabled. */}
}

import {Box3,Vector3 as V} from 'three'
import {active,bodies,center,helio,type Level} from './system.ts'
import {levelFor,stateOnTrip,type Trip,type Orbit} from './navigation.ts'
import {chartSpace,moon,symbol,type Scope} from './chartProjection.ts'
import {breadth} from './chartLens.ts'

// Keep map compression outside the physics. At low cruise speed the world
// can advance through a significant part of its orbit during a flight.
export function chartCourse(p:Trip,local:Scope){
  const track:V[]=[],path:V[]=[],times:number[]=[]
  const body=p.body
  const place=(t:number)=>typeof local!=='boolean'&&local.included.has(body)?local.point(body,t):chartSpace(center(body,t),t,local)
  const depart=place(p.start),arrival=place(p.destination.start)
  const r=symbol(body,local)
  if(p.valid){
    const sample=(t:number)=>chartSpace(stateOnTrip(p,t).position,t,local)
    // A single cruise can span many orders of magnitude in km. Refine
    // long display chords near departure and capture in simulation time.
    // Bound the extra work even when the ship crosses a very dense family.
    let refinements=0
    function append(t:number,pt=sample(t),depth=0){
      const last=times.at(-1)
      if(!active.solar&&last!==undefined&&depth<10&&refinements<240&&t-last>1e-5&&path.at(-1)!.distanceToSquared(pt)>.024**2){
        const mid=(last+t)*.5
        refinements++
        append(mid,sample(mid),depth+1)
        append(t,pt,depth+1)
        return
      }
      times.push(t);path.push(pt)
    }
    if(p.departure){
      for(let k=0;k<=8;k++){
        const t=p.start+(p.legs[0].start-p.start)*k/8
        append(t)
      }
    }
    for(const leg of p.legs){
      const count=leg.total<p.total*.05?40:128
      for(let k=0;k<=count;k++){
        if(!k&&path.length)continue
        const t=leg.start+leg.total*(.5-.5*Math.cos(Math.PI*k/count))
        append(t)
      }
    }
    // Show the final part of the world's own path once. Short visits get
    // no extra line. This estimate chooses only the drawing interval.
    if(arrival.distanceTo(depart)>r*.72){
      const pair=local===true&&body===moon
      const d=pair?center(body,p.start).length():helio(body,p.start).length()
      const cycle=active.solar?2*Math.PI*Math.sqrt(d**3/bodies[pair?active.home:active.root].mu):
        bodies[body].period??Infinity
      const span=Math.min(cycle*.998,p.total)
      if(span>0){
        const count=Math.min(128,Math.max(12,Math.ceil(span/cycle*124)))
        for(let n=0;n<=count;n++)track.push(place(p.destination.start-span*(1-n/count)))
      }
    }
  }
  const insertion=p.valid&&!active.solar?orbitalPath(p.destination,p.destination.start,local,96):[]
  const origin=new Box3().setFromPoints([depart,arrival,...path,...insertion]).getCenter(new V())
  const border=active.solar?(bodies[body].rings?2.36:1.12):1.12*breadth(bodies[body])
  const radius=Math.max(...path.map(v=>v.distanceTo(origin)),...insertion.map(v=>v.distanceTo(origin)),
    Math.max(depart.distanceTo(origin),arrival.distanceTo(origin))+r*border)
  return {path,times,track,arrival,origin,radius,local,route:p,insertion}
}

// The instantaneous orbit is drawn in the same frame and at the same
// epoch as its parent. The first sample is the point of insertion at o.start.
// Pairing alternate vertices gives a dashed depth-tested arrival orbit.
export function orbitalPath(o:Orbit,t:number,local:Scope,steps=128){
  const x=new V().fromArray(o.radial),y=new V().fromArray(o.tangent)
  const family=typeof local!=='boolean'&&local.included.has(o.body)?local:undefined
  const c=family?family.point(o.body,t):center(o.body,t)
  const radius=family?family.radiusAt(o.body,o.radius):o.radius
  return Array.from({length:steps+1},(_,j)=>{
    const a=j*2*Math.PI/steps
    const pt=c.clone().addScaledVector(x,radius*Math.cos(a)).addScaledVector(y,radius*Math.sin(a))
    return family?pt:chartSpace(pt,t,local)
  })
}

// A ceiling or orbital change is a proposal. Returning to the same exact
// settings restores the committed plan, including its intercept and ETA.
export function currentRoute(p:Trip|null,body:number,limit:number,level:Level,pass?:string){
  return p&&p.body===body&&Math.abs(p.limit-limit)<1e-6&&levelFor(p.destination)===level&&p.destination.pass===pass?p:null
}

export function splitCourse(course:ReturnType<typeof chartCourse>,t:number,at:V){
  let low=0,high=course.times.length
  while(low<high){
    const mid=(low+high)>>1
    if(course.times[mid]<=t)low=mid+1
    else high=mid
  }
  const past=course.path.slice(0,low)
  if(low&&t===course.times[low-1])past.pop()
  past.push(at)
  const future=course.path.slice(low)
  future.unshift(at)
  return {past,future}
}

// A local view remains useful during final approach from another planet,
// but fitting that entire flight needs the compressed heliocentric chart.
export function fitsPair(p:Trip){
  return active.solar&&(p.body===active.home||p.body===moon)&&p.legs.every(l=>Math.hypot(...l.from)<=750000&&Math.hypot(...l.to)<=750000)
}

export function fitCourse(radius:number,aspect:number){
  // The bounding sphere must fit inside both perspective planes, even
  // when the pilot rotates the chart end-on.
  const half=Math.atan(Math.tan(Math.PI/10)*Math.min(1,Math.max(.1,aspect)))
  return Math.max(active.solar?.48:.035,1.24*radius/Math.sin(half))
}

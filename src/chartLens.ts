import {Vector3 as V, MathUtils as M} from 'three'

// Coordinate compression belongs entirely to the chart. Each parent gets
// a radial scale of its own, so even a small moon on an outer planet has
// room for a marker, a real orbital phase and a ship in low orbit.
type Body={
  parent?:number,barycentric?:boolean,type:string,radius:number,equator?:number,
  rings?:{outerKm:number},source?:{disk?:unknown},heights:{low:number,high:number}
}
export type Model={
  bodies:Body[],order:number[],root:number,binary?:[number,number],
  center:(i:number,t:number)=>V,orbitPath:(i:number,t:number,steps:number)=>V[]
}
export const breadth=(b:Body)=>b.rings?Math.max(1,b.rings.outerKm/b.radius):b.source?.disk?1.74:(b.equator??b.radius)/b.radius

export function orbitalAtlas(model:Model,planeAxis?:(i:number,t:number)=>V){
  const {bodies,root,order,center}=model
  const barycentric=bodies[root].barycentric
  // External orbits are closed Kepler ellipses. Preserve their inclinations
  // and periapses. During flight translate each ellipse with its parent.
  const arcs=bodies.map(({parent},i)=>{
    const origin=parent===undefined?new V():center(parent,0)
    const points=model.orbitPath(i,0,128).map(v=>v.clone().sub(origin))
    const radii=points.map(v=>v.length())
    return {points,inner:Math.min(...radii),outer:Math.max(0,...radii)}
  })
  const family=bodies.map((_,i)=>order.filter(j=>bodies[j].parent===i))
  function layout(focus?:number){
    const local=focus!==undefined
    const origin=local?focus:barycentric?undefined:root
    const members=local?[focus,...family[focus]]:order.slice()
    const included=new Set(members)
    const density=M.clamp(Math.sqrt(12/members.length),.57,1)
    const size=bodies.map((b,i)=>{
      const extent=breadth(b)
      const role=b.type==='star'||b.type==='black-hole'?.077:
        b.type==='moon'||b.type==='asteroid'||b.type==='comet'?.019:
        b.type.endsWith('giant')?.054:.035
      const bulk=M.clamp(1+.059*Math.log10(b.radius/4200),.68,1.12)
      const scale=members.length===1?.298:focus===i?.139:
        role*bulk*density*(local?1.85:1)
      return scale/Math.max(1,extent/2.12)
    })
    const rim=size.map((r,i)=>r*breadth(bodies[i]))
    const parking=bodies.map(b=>b.radius+b.heights.high)
    const envelope=parking.slice()
    for(const i of [...members].reverse()){
      const parent=bodies[i].parent
      if(parent!==undefined&&included.has(parent)){
        envelope[parent]=Math.max(envelope[parent],arcs[i].outer+envelope[i])
      }
    }
    function space(i?:number){
      const separation=model.binary?.reduce((s,j)=>s+arcs[j].inner,0)??0
      const pair=model.binary?.reduce((s,j)=>s+rim[j],0)??0
      const core=i===undefined?pair*1.45:rim[i]*1.66
      const low=i===undefined?Math.max(1,separation):bodies[i].radius+bodies[i].heights.low
      const high=i===undefined?0:envelope[i]
      const children=i===undefined?order.filter(j=>bodies[j].parent===undefined):
        family[i].filter(j=>included.has(j))
      const inner=Math.min(...children.map(j=>model.binary?.includes(j)?separation*.5:arcs[j].inner))
      const outer=Math.max(0,...children.map(j=>arcs[j].outer))
      const reach=Math.max(high,outer)
      const top=i===origin
      const spread=top?.98-core:Math.min(.22,.062+.026*Math.sqrt(children.length))
      // Use a linear inner region before compressing far orbits. Move
      // the knee inward if the nearest orbit would meet the parent glyph.
      let knee=outer?inner*2:reach
      const gap=i===undefined?0:Math.max(0,...children.map(j=>rim[i]+rim[j]+.032))
      if(top&&outer)while(knee>inner*1e-5&&core*inner/(inner+.24*low)+spread*Math.log1p(inner/knee)/Math.log1p(outer/knee)<gap)knee*=.5
      // A solitary object still needs a chart edge. Distant transfers
      // should enter the local view from off-screen, not lie on a circle.
      // Ease out of an enlarged satellite system continuously. An abrupt
      // radial clamp produces a false turn at the outermost moon.
      const scaled=(d:number)=>top?d:outer?d/Math.cbrt(1+(d/outer)**3):0
      const weight=outer?spread/Math.log1p(scaled(outer)/knee):top?.22:0
      const radial=(d:number)=>core*d/(d+.24*low)+weight*Math.log1p(scaled(d)/knee)
      return {i,children,radial,reach,span:radial(reach)}
    }
    const scales=bodies.map((_,i)=>space(i)),base=origin===undefined?space():scales[origin]
    const zero=new V()
    type Space=typeof base
    const parentOf=(i:number)=>bodies[i].parent===undefined?base:scales[bodies[i].parent!]
    const at=(i:number|undefined,t:number)=>i===undefined?zero:center(i,t)
    const tracks=members.filter(i=>i!==origin&&arcs[i].points.length).map(i=>{
      const parent=parentOf(i)
      return {i,parent:parent.i,points:arcs[i].points.map(p=>p.clone().setLength(parent.radial(p.length())))}
    })
    const positions=bodies.map(()=>new V()),points=bodies.map(()=>new V())
    let last=NaN
    function prepare(t:number){
      if(last===t)return
      for(const j of members)positions[j].copy(center(j,t))
      // Parents precede their children in the registry's traversal, never
      // necessarily in the JSON file or the uploaded texture list.
      for(const j of members){
        if(j===origin){points[j].setScalar(0);continue}
        const edge=parentOf(j)
        const delta=points[j].subVectors(positions[j],edge.i===undefined?zero:positions[edge.i])
        delta.setLength(edge.radial(delta.length()))
        if(edge.i!==undefined)delta.add(points[edge.i])
      }
      last=t
    }
    function projectAt(p:V,scale:Space):V{
      const here=scale.i===undefined?zero:positions[scale.i]
      const direct=p.clone().sub(here)
      const distance=direct.length()
      direct.setLength(scale.radial(distance))
      if(scale.i!==undefined)direct.add(points[scale.i])
      const envelope=scale===base?1:1-M.smootherstep(distance,scale.reach,scale.reach*2)
      if(envelope===0||scale.i!==undefined&&distance<=parking[scale.i])return direct
      // Inside a body's own orbital zone use its exact chart coordinates.
      // Outside it blend back to the parent. Distance weighting keeps a
      // transfer continuous where two enlarged neighbourhoods overlap.
      const correction=new V()
      let weight=0
      for(const j of scale.children){
        const {reach,span}=scales[j]
        const d=p.distanceTo(positions[j])
        if(d<=reach)return projectAt(p,scales[j])
        const u=direct.distanceTo(points[j])
        const gap=u*(1-reach/d)
        const start=scale.i===undefined?0:parking[scale.i]
        const nearParent=scale.i===undefined?1:M.smootherstep(distance,start,M.lerp(start,here.distanceTo(positions[j])-reach,.3))
        const influence=nearParent*envelope*(1-M.smootherstep(gap,0,span*2.7))
        if(influence<=0)continue
        const raised=projectAt(p,scales[j]).sub(points[j])
        const original=direct.clone().sub(points[j])
        // Add the enlarged neighbourhood in chart volume. A linear fade
        // of display radius can fold a straight transfer back through the
        // destination's moons, especially for a distant ringed giant.
        const outside=u*(1-influence*reach/d),inside=raised.length()
        const volume=Math.cbrt(outside**3+inside**3*influence)
        const length=M.lerp(volume,outside+inside*influence,.47)
        const bearing=influence/(1+(gap/span)**2)
        const blended=raised.normalize().lerp(original.clone().normalize(),1-bearing)
        blended.setLength(length)
        const gain=influence*span/Math.max(1e-22,gap)
        correction.addScaledVector(blended.sub(original),gain)
        weight+=gain
      }
      return weight?direct.addScaledVector(correction,1/weight):direct
    }
    function project(p:V,t:number){prepare(t);return projectAt(p,base)}
    function point(i:number,t:number){prepare(t);return points[i].clone()}
    function radiusAt(i:number|undefined,km:number){return (i===undefined?base:scales[i]).radial(km)}
    function near(p:V,t:number){return !local||p.distanceTo(at(focus,t))<base.reach*1.65}
    const reach=size.map(()=>0)
    for(const {i,parent} of tracks){
      reach[i]=(parent===undefined?0:reach[parent])+parentOf(i).radial(arcs[i].outer)
    }
    const radius=members.length===1?.82:Math.max(1.04,...members.map(i=>reach[i]+rim[i]))
    // Fit the current hierarchy through a 36° perspective camera. A bound
    // based on the sum of all satellite distances would leave most of the
    // chart empty when the moons happen to be on the inside of a system.
    function distance(t:number,az:number,tilt:number,w:number,h:number){
      prepare(t)
      const eye=new V().setFromSphericalCoords(1,Math.PI/2-tilt,az)
      const right=new V(Math.cos(az),0,-Math.sin(az)),up=eye.clone().cross(right)
      const tan=Math.tan(Math.PI/10)
      const across=tan*Math.max(.15,(w-105)/h)
      const above=tan*Math.max(.58,1-78/h)
      const below=tan*Math.max(.56,1-108/h)
      let range=members.length===1?2.9:radius*2.54
      const fit=(p:V,r=0)=>{
        const x=p.dot(right),y=p.dot(up),z=p.dot(eye)
        range=Math.max(range,z+Math.max((Math.abs(x)+r)/across,(Math.abs(y)+r)/(y>0?above:below)))
      }
      for(const j of members){
        const radius=members.length===1?scales[j].radial(parking[j])*1.08:rim[j]*1.2
        fit(points[j],radius)
      }
      const v=new V()
      for(const track of tracks){
        const offset=track.parent===undefined?zero:points[track.parent]
        for(const p of track.points)fit(v.addVectors(p,offset))
      }
      return range
    }
    // Pick a legible opening angle only when framing the chart. A pilot's
    // subsequent drag is always authoritative. Don't chase the moving target.
    const poles=tracks.map(({points:p})=>p[0].clone().cross(p[Math.floor(p.length/4)]).normalize())
    function framing(t:number){
      prepare(t)
      const ribbons=planeAxis?members.filter(i=>bodies[i].rings||bodies[i].source?.disk).map(i=>planeAxis(i,t)):[]
      let best={az:.47,tilt:1.046,penalty:Infinity}
      const eye=new V(),axis=new V()
      for(const tilt of [1.046,1.23,.72,.25,-.51])for(let k=0;k<8;k++){
        const az=.47+k*Math.PI/4
        eye.setFromSphericalCoords(1,Math.PI/2-tilt,az)
        let penalty=.5*Math.abs(tilt-1.046)+.01*Math.min(k,8-k)
        // Prefer the populous side of the orrery near the viewer where
        // perspective naturally opens a little more room between labels.
        for(const i of members)penalty-=.28*points[i].dot(eye)/members.length
        for(const pole of poles)penalty+=Math.max(0,.55-Math.abs(pole.dot(eye)))**2*3
        for(const pole of ribbons){
          const height=Math.abs(pole.dot(eye))
          penalty+=Math.max(0,.21-height,height-.74)**2*4
        }
        for(let n=1;n<members.length;n++)for(let m=0;m<n;m++){
          const i=members[n],j=members[m]
          axis.subVectors(points[i],points[j])
          const separation=Math.sqrt(Math.max(0,axis.lengthSq()-axis.dot(eye)**2))
          penalty+=Math.max(0,1-separation/(rim[i]+rim[j]+.048))**2*16
        }
        if(penalty<best.penalty)best={az,tilt,penalty}
      }
      return best
    }
    return {focus,members,included,size,rim,tracks,radius,radiusAt,distance,framing,project,point,near}
  }
  const system=layout()
  const zooms=new Map<number,typeof system>()
  function nearby(i:number){
    const parent=bodies[i].parent
    const anchor=family[i].length||parent===undefined||(!barycentric&&parent===root)?i:parent
    if(!zooms.has(anchor))zooms.set(anchor,layout(anchor))
    return zooms.get(anchor)!
  }
  return {system,nearby}
}
export type ChartLens=ReturnType<typeof orbitalAtlas>['system']

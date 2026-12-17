import {BufferGeometry,Euler,Float32BufferAttribute,MathUtils,Quaternion,ShapeUtils,Vector2,Vector3 as V,Vector4} from 'three'

export const radius=12.5

interface Trajectory {
  side:number
  inbound:V
  surface:(point:V)=>number
  path:(age:number,out:V)=>V
}

// A train of outer slabs stripped from an otherwise coherent mass.
// Normal, offset in radii, release time (s), transverse speed and
// lag (km/s). Only the small, ablating chips have long wakes.
const faults=[
  [-.66,.72,.26,.94,-5.46,.082,.186],
  [.37,-.85,.36,.939,-5.24,.068,.21],
  [.93,.26,.21,.979,-4.97,.081,.16],
  [-.9,-.2,.46,.969,-4.63,.062,.156],
  [.27,.83,.61,.906,-4.28,.103,.242],
  [-.17,-.95,.26,.831,-4.01,.12,.088],
  [.71,-.13,-.78,.928,-3.77,.107,.19],
  [-.16,.04,.99,.891,-3.29,.09,.178],
  [-.89,.21,-.35,.946,-2.84,.086,.153],
  [.96,.12,.34,.927,-2.36,.11,.175],
  [0,.99,-.17,.88,-1.93,.096,.134]
]
export const blocks=faults.length+1

// Cut indexed triangles by a plane. Each intersection is calculated once
// and shared by the two adjoining faces. Close every cut on both sides,
// using the same boundary, so the exposed interior has thickness.
export function fracture(geo:BufferGeometry){
  const p=geo.getAttribute('position'),n=geo.getAttribute('normal'),f=geo.getAttribute('facies')
  const points:V[]=[],normals:V[]=[],surface:Vector2[]=[],edges:number[]=[]
  const shared=new Map<string,number>()
  const weld=[]
  for(let i=0;i<p.count;i++){
    const v=new V().fromBufferAttribute(p,i)
    const key=[v.x,v.y,v.z].map(a=>Math.round(a*1e5)).join()
    let index=shared.get(key)
    if(index===undefined){
      index=points.length
      shared.set(key,index)
      points.push(v)
      normals.push(new V().fromBufferAttribute(n,i))
      surface.push(new Vector2(f.getX(i),f.getY(i)))
      edges.push(0)
    }else normals[index].add(new V().fromBufferAttribute(n,i)).normalize()
    weld.push(index)
  }
  let faces:number[]=[]
  const ix=geo.getIndex()!.array
  for(let i=0;i<ix.length;i+=3)faces.push(weld[ix[i]],weld[ix[i+1]],weld[ix[i+2]],0)
  function cut(plane:V,offset:number,when:number){
    // Evaluate the crack field on the uncut mesh. Both sides interpolate
    // exactly the same crossings even where a vein bends back on itself.
    const dist=points.map(v=>{
      const a=v.x*.73+v.z*.37+when,b=v.y*.93-v.x*.26,c=v.z+.24*when
      const seam=.54*Math.sin(a+b)*Math.cos(c-a)+.29*Math.sin(2.3*c+2.9*b)
        +.177*Math.sin(4.31*a-3.18*c+5.31*b)+.085*Math.cos(9.27*c+11.3*a)
      return v.dot(plane)-offset+seam
    })
    const pos:number[]=[],neg:number[]=[]
    const cross=new Map<number,number>(),loop=new Map<number,number>()
    const edge=(a:number,b:number)=>{
      const key=Math.min(a,b)*1e6+Math.max(a,b)
      const known=cross.get(key)
      if(known!==undefined)return known
      const t=dist[a]/(dist[a]-dist[b])
      const id=points.length
      points.push(points[a].clone().lerp(points[b],t))
      normals.push(normals[a].clone().lerp(normals[b],t).normalize())
      surface.push(surface[a].clone().lerp(surface[b],t))
      edges.push(when)
      cross.set(key,id)
      return id
    }
    for(let j=0;j<faces.length;j+=4){
      const a=faces[j],b=faces[j+1],c=faces[j+2],kind=faces[j+3]
      const aboveA=dist[a]>0,aboveB=dist[b]>0,aboveC=dist[c]>0
      if(aboveA===aboveB&&aboveB===aboveC){
        (aboveA?pos:neg).push(a,b,c,kind)
        continue
      }
      const lone=aboveA===aboveB?c:aboveB===aboveC?a:b
      const left=lone===a?b:lone===b?c:a
      const right=lone===a?c:lone===b?a:b
      const u=edge(lone,left),v=edge(lone,right)
      if(dist[lone]>0){
        pos.push(lone,u,v,kind)
        neg.push(u,left,right,kind,u,right,v,kind)
        loop.set(u,v)
      }else{
        neg.push(lone,u,v,kind)
        pos.push(u,left,right,kind,u,right,v,kind)
        loop.set(v,u)
      }
    }
    const x=new V(0,0,1).cross(plane).normalize(),y=plane.clone().cross(x)
    while(loop.size){
      const start=loop.keys().next().value!
      const ring:number[]=[]
      let i=start
      do{
        ring.push(i)
        const next=loop.get(i)
        if(next===undefined)throw Error('Open fracture boundary at '+when+' / '+i+' in ring '+start+' / '+ring.length)
        loop.delete(i)
        i=next
      }while(i!==start)
      const coords=ring.map(k=>new Vector2(points[k].dot(x),points[k].dot(y)))
      const triangles=ShapeUtils.triangulateShape(coords,[])
      // A further cut can meet a collinear run inside an earlier cap.
      // Retain every edge even if the triangulator elides flat corners.
      if(triangles.length<ring.length-2){
        const centre=new V()
        for(const i of ring)centre.add(points[i])
        const id=points.length
        points.push(centre.divideScalar(ring.length))
        normals.push(plane)
        surface.push(new Vector2(.76,.62))
        edges.push(when)
        for(let j=0;j<ring.length;j++){
          const a=ring[j],b=ring[(j+1)%ring.length]
          neg.push(a,b,id,when)
          pos.push(b,a,id,when)
        }
        continue
      }
      const reverse=ShapeUtils.isClockWise(coords)
      for(const [a,j,k] of triangles){
        // Earcut always returns CCW triangles. Keep the original signed
        // winding for smaller return loops on a deeply concave surface.
        const b=reverse?k:j,c=reverse?j:k
        neg.push(ring[a],ring[b],ring[c],when)
        pos.push(ring[a],ring[c],ring[b],when)
      }
    }
    faces=neg
    return pos
  }
  function section(data:number[],when:number,speed:number,lag:number){
    const local=new Map<number,number>(),index:number[]=[],verts:number[]=[],ns:number[]=[],attrib:number[]=[]
    const centre=new V(),cross=new V()
    let volume=0
    for(let i=0;i<data.length;i+=4){
      const cap=data[i+3],a=points[data[i]],b=points[data[i+1]],c=points[data[i+2]]
      const dv=a.dot(cross.crossVectors(b,c))/6
      centre.addScaledVector(a,dv).addScaledVector(b,dv).addScaledVector(c,dv)
      volume+=dv
      const face=cap?b.clone().sub(a).cross(c.clone().sub(a)).normalize():undefined
      for(let j=i;j<i+3;j++){
        const k=data[j]
        let id=cap?undefined:local.get(k)
        if(id===undefined){
          id=verts.length/3
          if(!cap)local.set(k,id)
          points[k].toArray(verts,verts.length)
          ;(face??normals[k]).toArray(ns,ns.length)
          // Negative time labels fresh interior triangles. On the outer
          // skin, interpolate positive time and edge weight together.
          attrib.push(surface[k].x,surface[k].y,edges[k]?1:0,cap||-edges[k])
        }
        index.push(id)
      }
    }
    centre.divideScalar(4*volume)
    const geometry=new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(verts,3))
    geometry.setAttribute('normal',new Float32BufferAttribute(ns,3))
    geometry.setAttribute('facies',new Float32BufferAttribute(attrib,4))
    geometry.setIndex(index)
    return {geometry,centre,volume,r:Math.cbrt(3*volume/(4*Math.PI)),when,speed,lag}
  }
  const parts=faults.map(([x,y,z,d,t,v,w])=>section(cut(new V(x,y,z).normalize(),d*radius,t),t,v,w))
  const pieces=[section(faces,-3.05,0,0),...parts]
  const mass=pieces.reduce((v,p)=>v.addScaledVector(p.centre,p.volume),new V())
    .divideScalar(pieces.reduce((v,p)=>v+p.volume,0))
  return pieces.map((piece,i)=>{
    // The surface grid is centred on its relief map. The physical
    // spin pivots around the volume centroid of all twelve solids.
    const arm=piece.centre.clone().sub(mass)
    const release=spinFrames.map(({axis},k)=>{
      const start=arm.clone().applyQuaternion(rotation(piece.when,k*2-1,new Quaternion()))
      const velocity=new V().crossVectors(axis,start).multiplyScalar(spinRate)
      return {start,velocity}
    })
    const axis=new V(Math.cos(i*4.17),Math.sin(i*7.16),.72*Math.sin(i*2.2)).normalize()
    return {...piece,axis,arm,release}
  })
}

export type Section=ReturnType<typeof fracture>[number]

// Relative motion from the same point of release. The lighter plates
// decelerate first and expose their hotter interiors. Motion is continuous
// in position and speed at release. Separation is exaggerated for clarity.
export function displacement(piece:Section,age:number,axis:V,target:V){
  const t=Math.max(0,age-piece.when)
  const cross=target.copy(piece.release[axis.x>0?1:0].start).projectOnPlane(axis).normalize()
  const duration=t-.61*(1-Math.exp(-t/.61))
  const lag=duration*(.81+.27*MathUtils.smoothstep(age,-6,1))
  cross.multiplyScalar(piece.speed*duration*.93).addScaledVector(axis,-piece.lag*lag)
  return cross
}

// Follow the rotating parent until release. Then carry the fragment's
// instantaneous tangent velocity in addition to the aerodynamic impulse.
export function centreAt(piece:Section,age:number,spin:Quaternion,axis:V,target:V){
  if(age<=piece.when)return target.copy(piece.arm).applyQuaternion(spin)
  const {start,velocity}=piece.release[axis.x>0?1:0]
  return displacement(piece,age,axis,target).add(start).addScaledVector(velocity,age-piece.when)
}

// Continue travelling into the ground as each section is crushed.
// Contract about the surface below the centre, so the point of contact
// cannot rise back into clear air when the visible mass gets smaller.
export function crush(centre:V,elapsed:number,r:number,track:Trajectory){
  if(elapsed<=0)return 1
  const fraction=1-MathUtils.smoothstep(elapsed,0,r*.134)
  centre.addScaledVector(track.inbound,-.28*elapsed)
  centre.y-=track.surface(centre)*(1-fraction)
  return fraction
}

// Spin about one fixed, oblique axis through the volume centroid. The
// phase is anchored at contact, so every render and collision solve
// gets the same orientation, independent of frame rate or replay.
// One turn in three hours. The changing sightline at close approach
// reveals the rock's relief much faster than its axial rotation.
const spinRate=2*Math.PI/(3*3600)
const spinFrames=[-1,1].map(side=>({
  axis:new V(-.34,side*.61,-side*.74).normalize(),
  atContact:new Quaternion().setFromEuler(new Euler(.219,-side*.15,side*.331))
}))
export function rotation(age:number,side:number,q:Quaternion){
  const {axis,atContact}=spinFrames[side>0?1:0]
  return q.setFromAxisAngle(axis,age*spinRate).multiply(atContact)
}

// Draw and solve contact using the very same tumble around the volume
// centroid. Small sections can present their long or short axis first.
export function attitude(piece:Section,age:number,basis:Quaternion,q:Quaternion){
  const t=Math.max(0,age-piece.when)
  return q.setFromAxisAngle(piece.axis,(piece.speed*.32/piece.r)*t*MathUtils.smoothstep(t,0,1.48)).premultiply(basis)
}

function support(piece:Section,side:number,inbound:V){
  const axis=inbound.clone().normalize(),spin=new Quaternion(),pose=new Quaternion()
  const origin=new V(),pivot=new V(),vertex=new V()
  const shape=piece.geometry.getAttribute('position')
  return (age:number,lowest:V,sample?:Trajectory)=>{
    rotation(age,side,spin)
    attitude(piece,age,spin,pose)
    centreAt(piece,age,spin,axis,origin)
    if(sample)origin.add(sample.path(age,pivot))
    origin.sub(pivot.copy(piece.centre).applyQuaternion(pose))
    let best=Infinity
    for(let i=0;i<shape.count;i++){
      vertex.fromBufferAttribute(shape,i).applyQuaternion(pose).add(origin)
      const h=sample?sample.surface(vertex):vertex.y
      if(h<best){
        best=h
        lowest.copy(vertex)
      }
    }
    return best
  }
}

export function leadingPoint(pieces:Section[],side:number,inbound:V){
  const tip=new V(0,Infinity,0),v=new V()
  for(const piece of pieces)if(support(piece,side,inbound)(0,v)<tip.y)tip.copy(v)
  return tip
}

// This narrow-phase solve runs once, before the first frame. At impact
// the shell may extend several km past the equal-volume sphere.
export function touchdown(piece:Section,sample:Trajectory){
  const lowest=support(piece,sample.side,sample.inbound),v=new V()
  if(lowest(0,v,sample)<=1e-6)return new Vector4(v.x,v.y,v.z,0)
  let a=0,b=9,above=0,below=0
  for(let i=0;i<18;i++){
    const age=(a+b)/2,gap=lowest(age,v,sample)
    if(gap>0){a=age;above=gap}
    else{b=age;below=gap}
  }
  // Final secant step keeps the crater origin on the ellipsoid even
  // when the bisection interval still spans a few tenths of a metre.
  const t=a+(b-a)*above/(above-below)
  lowest(t,v,sample)
  return new Vector4(v.x,v.y,v.z,t)
}

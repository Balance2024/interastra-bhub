import * as T from 'three'
import {Vector2 as U,Vector3 as V} from 'three'
import type {Tools} from './metalwork.ts'
import type {Mat} from './ship.ts'

// Cut the attitude-control bays through the actual chin and side sheets.
// In panel coordinates U is along the sheet, V runs up the hull. The two
// sides have opposite winding. Every reveal starts on the same cut edge.
type Finishes={face:Mat,edge:Mat,inside:Mat,dark:Mat,rim:Mat,metal:Mat}
export function bleedBay(t:Tools,corners:V[],s:number,side:boolean,m:Finishes){
  const [a,b,c,d]=corners
  const du=b.clone().sub(a).add(c.clone().sub(d)).normalize()
  const dv=d.clone().sub(a).add(c.clone().sub(b)).normalize()
  const normal=du.clone().cross(dv).normalize().multiplyScalar(-s)
  const tilt=new T.Quaternion().setFromUnitVectors(new V(0,1,0),normal)
  const spot=({x,y}:U,h=0)=>a.clone().lerp(b,x).lerp(d.clone().lerp(c,x),y).addScaledVector(normal,h)
  const outline=[new U(0,0),new U(1,0),new U(1,1),new U(0,1)]
  const aperture=side?
    [[.126,.164],[.739,.164],[.834,.267],[.874,.628],[.808,.781],[.25,.781],[.183,.697],[.096,.321]]:
    [[.188,.12],[.786,.12],[.873,.231],[.843,.502],[.779,.585],[.229,.585],[.148,.489],[.119,.214]]
  const center=new U(.5,side?.463:.35)
  const ring=(k:number)=>aperture.map(([u,v])=>new U(u,v).lerp(center,1-k))
  const outer=ring(1)
  function fill(mat:Mat,border:U[],hole:U[],offset:number){
    const pts=[...border,...hole]
    const geometry=new T.BufferGeometry().setFromPoints(pts.map(p=>spot(p,offset)))
    const triangles=T.ShapeUtils.triangulateShape(border,hole.length?[hole]:[])
    geometry.setIndex(triangles.flatMap(f=>s>0?f.reverse():f))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(pts.flatMap(p=>p.toArray()),2))
    geometry.computeVertexNormals()
    t.add(mat,geometry)
  }
  fill(m.face,outline,outer,0)
  let prev=outer.map(p=>spot(p))
  function bevel(mat:Mat,scale:number,z:number){
    const next=ring(scale).map(p=>spot(p,z))
    for(let i=0;i<next.length;i++){
      const j=(i+1)%next.length
      t.quad(mat,prev[i],prev[j],next[j],next[i],s>0)
    }
    prev=next
  }
  bevel(m.edge,.979,.009)
  bevel(m.inside,.949,-.014)
  bevel(m.rim,.913,-.028)
  bevel(m.inside,.848,-.137)
  bevel(m.dark,.826,-.189)
  fill(m.dark,ring(.826),[],-.189)
  function turn(mat:Mat,uv:U,profile:number[][],steps=24){
    const p=spot(uv)
    const g=new T.LatheGeometry(profile.map(([r,y])=>new U(r,y)),steps)
    g.applyQuaternion(tilt)
    t.add(mat,g,p.x,p.y,p.z)
  }
  const spacing=side?.178:.112
  for(const i of side?[-1,0,1]:[-1,1]){
    const k=side?i===0?.204:.137:.149
    const q=center.clone().add(new U(i*spacing,i===0?.063:-.013))
    turn(m.inside,q,[[k*1.11,-.198],[k*1.03,-.095],[k*.87,-.074],[k*.81,-.073]])
    turn(m.metal,q,[[k*.87,-.087],[k*.901,-.061],[k*.944,-.017],[k*.907,-.004],[k*.774,-.002]])
    turn(m.rim,q,[[k*.796,-.012],[k*.798,.006],[k*.701,.011],[k*.68,.002]])
    turn(m.inside,q,[[k*.69,.004],[k*.46,-.071],[k*.4,-.132]])
    turn(m.dark,q,[[k*.463,-.068],[k*.372,-.122],[0,-.123]])
  }
  // Flush countersunk fasteners follow the flange, including the ones
  // outside the angled portions of the side bay.
  for(const v of [side?.096:.052,side?.864:.662]){
    for(const u of [.14,.52,.86]){
      const q=new U(u,v)
      turn(m.metal,q,[[.026,-.004],[.024,.008],[.017,.013],[.012,.013]],12)
      turn(m.dark,q,[[.013,.013],[0,.009]],6)
    }
  }
}

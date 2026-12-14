import * as T from 'three'
import {Vector3 as V} from 'three'
import type {parts,Mat} from './ship.ts'
export type Tools=ReturnType<typeof parts>
export type Point=[number,number,number]
export function conduit(tools:Tools,m:Mat,points:Point[],r:number,detail=10){
  const path=new T.CatmullRomCurve3(points.map(p=>new V(...p)))
  tools.add(m,new T.TubeGeometry(path,(points.length-1)*5,r,detail,false))
}
// Chamfered access panels, machined bezels and inset locks.
export function plate(w:number,h:number,d:number,r:number,b:number){
  const x=w*.5-b,y=h*.5-b
  r=Math.min(r,x-.0001,y-.0001)
  const path=new T.Shape()
  path.moveTo(-x+r,-y);path.lineTo(x-r,-y);path.lineTo(x,-y+r);path.lineTo(x,y-r)
  path.lineTo(x-r,y);path.lineTo(-x+r,y);path.lineTo(-x,y-r);path.lineTo(-x,-y+r);path.closePath()
  const geo=new T.ExtrudeGeometry(path,{depth:d-2*b,bevelSegments:2,bevelSize:b,bevelThickness:b,steps:1})
  geo.translate(0,0,-d/2+b)
  return geo
}
export function chamfer(tools:Tools,m:Mat,x:number,y:number,z:number,w:number,h:number,d:number,r:number,b:number,rx=0,ry=0,rz=0){
  tools.add(m,plate(w,h,d,r,b),x,y,z,rx,ry,rz)
}
// A loft of rounded octagonal sections in local Z. Section radii are in metres.
export function jacket(tools:Tools,m:Mat,x:number,y:number,profile:Point[],shoulder=.33,closed=true){
  const rings=profile.map(([z,w,h])=>{
    const curve=[]
    const r=Math.min(w,h)*shoulder
    for(let i=0;i<4;i++){
      const dx=[1,-1,-1,1][i],dy=[1,1,-1,-1][i]
      for(const step of [0,.048,.108,.193,.285,.388,.612,.715,.807,.892,.952,1]){
        const a=Math.PI/2*(i+step)
        curve.push(new V(x+dx*(w-r)+r*Math.cos(a),y+dy*(h-r)+r*Math.sin(a),z))
      }
    }
    return curve
  })
  const pts=[],uv=[]
  const n=rings[0].length
  for(const [j,ring] of rings.entries())for(const [i,p] of ring.entries()){
    pts.push(p);uv.push(i/n,j/rings.length)
  }
  const geo=new T.BufferGeometry().setFromPoints(pts)
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const indices=[]
  for(let j=0;j<rings.length-1;j++){
    for(let i=0;i<n;i++){
      const a=j*n+i,b=j*n+(i+1)%n
      indices.push(a,b,b+n,b+n,a+n,a)
    }
  }
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const flat=geo.toNonIndexed()
  tools.add(m,flat)
  if(closed)for(const j of [0,rings.length-1]){
    const ring=rings[j],v=new V(x,y,ring[0].z)
    for(let k=0;k<n;k+=2)tools.quad(m,v,ring[k],ring[k+1],ring[(k+2)%n],j===0)
  }
}
export function ring(tools:Tools,m:Mat,x:number,y:number,z:number,r:number,d:number,rx=0,ry=0){
  tools.add(m,new T.TorusGeometry(r,d,8,48),x,y,z,rx,ry)
}

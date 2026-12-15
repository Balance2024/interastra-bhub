import {Vector3 as V} from 'three'
import {Workshop,alloy,pearl,stone,orange,steel,dark,charcoal,amber,white} from './fabrication.ts'
import {height} from './terrain.ts'
import {sun} from './sky.ts'

// The three tracking dishes beyond the runout give scale to the far rim.
// Project the stationary structures onto the same receiver as the boulders.
export function relay(brush:CanvasRenderingContext2D,dx=0,dn=0,sample=height){
  const terrain=(x:number,s:number)=>sample(x+dx,s+dn)
  const a=new Workshop()
  function project(p:V){
    let x=p.x,s=-p.z
    for(let i=0;i<3;i++){
      const t=Math.max(0,(p.y-terrain(x,s))/sun.y)
      x=p.x-sun.x*t;s=-p.z+sun.z*t
    }
    return [x+dx,s+dn] as const
  }
  function shade(...points:V[]){
    brush.beginPath()
    brush.moveTo(...project(points[0]))
    for(let i=1;i<points.length;i++)brush.lineTo(...project(points[i]))
    brush.closePath()
    brush.fill()
  }
  function antenna(x:number,s:number,r:number,dir:V){
    const y=terrain(x,s),z=-s
    const c=new V(x,y+1.31*r,z)
    const n=dir.normalize(),u=new V(n.z,0,-n.x).normalize(),v=new V().crossVectors(n,u)
    const dish=(t:number,k:number,lift=0)=>c.clone().addScaledVector(u,k*r*Math.cos(t))
      .addScaledVector(v,k*r*Math.sin(t)).addScaledVector(n,(.286*k*k+lift)*r)
    a.cyl(charcoal,x,y,z,r*.46,3,'y',12)
    a.cyl(pearl,x,y+r*.49,z,r*.25,r*.98,'y',12,r*.155)
    for(const k of [.22,.74])a.cyl(orange,x,y+k*r,z,r*(.258-.097*k),r*.065,'y',12)
    a.cyl(steel,x,y+.97*r,z,r*.27,r*.15,'y',20)
    a.rod(dark,dish(0,0,-.23),c,r*.184,16)
    const outline:V[]=[]
    for(let j=0;j<40;j++){
      const t=j*Math.PI/20,b=(j+1)*Math.PI/20
      const rim=dish(t,1)
      outline.push(rim)
      for(let k=0;k<5;k++){
        const lo=k*.2,hi=lo+.2
        const p=dish(t,lo),q=dish(t,hi),w=dish(b,hi),d=dish(b,lo)
        a.panel(j%5===0?stone:pearl,p,q,w,d)
        a.panel(stone,d,w,q,p)
      }
      a.rod(j%10===0?orange:steel,rim,dish(b,1),r*.012,6)
      if(j%2===0){
        const base=dish(t,.57,-.105)
        a.rod(steel,base,rim,r*.013,6)
        a.rod(steel,base,dish(t,0,-.15),r*.019,6)
      }
      if(j%10===0)a.rod(charcoal,dish(t,.84),dish(t,0,.897),r*.013,6)
    }
    a.rod(orange,dish(0,0,.791),dish(0,0,.934),r*.082)
    a.rod(steel,dish(0,0,.927),dish(0,0,.99),r*.041)
    for(const sign of [-1,1]){
      const w=x+sign*r*.133
      a.rod(alloy,new V(w,y+r*.91,z),new V(w,y+1.29*r,z),r*.061)
      a.box(steel,w,y+1.22*r,z,.21*r,.133*r,.188*r)
      a.cyl(amber,x+sign*r*.399,y+1.64,z,.123,.33,'y',8)
    }
    shade(...outline)
    shade(new V(x-.22*r,y,z),new V(x+.22*r,y,z),c.clone().addScaledVector(u,r*.17),c.clone().addScaledVector(u,-r*.17))
  }
  brush.fillStyle='rgba(0,0,0,.89)'
  antenna(94,434,12.25,new V(-.68,.54,.614))
  antenna(128,418,7.5,new V(.33,.26,-1))
  antenna(68,457,6.3,new V(-.31,.76,.5))
  for(const [x,s] of [[79,431],[85,425],[111,419]]){
    const y=terrain(x,s)
    a.box(charcoal,x,y+.71,-s,6.2,2.8,3.5,.26)
    a.box(stone,x,y+1.4,-s,6.44,2.52,3.1,.32)
    a.box(orange,x,y+1.4,-s,.54,2.56,3.15,.11)
    a.box(dark,x,y+1.61,-s+1.53,5.36,.55,.14)
    for(const k of [-1,1])a.box(white,x+k*2.63,y+1.65,-s+1.63,.44,.24,.16)
    shade(new V(x-3,y,-s+1.5),new V(x+3,y,-s+1.5),new V(x+3,y+2.66,-s-1.5),new V(x-3,y+2.66,-s-1.5))
  }
  const mesh=a.mesh()
  mesh.position.set(dx,0,-dn)
  return mesh
}

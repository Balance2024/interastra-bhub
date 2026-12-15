import * as T from 'three'
import {Vector3 as V} from 'three'
import {chasm,jumps,length,nearest,offset,openEdge,road,route,spot,stoneBounds,surface,width} from './circuit.ts'
import {random} from './terrain.ts'
import {sun} from './sky.ts'
import {shape} from './ejecta.ts'
import {relay} from './relay.ts'
import {Workshop,amber,charcoal,dark,glass,nameplate,orange,pearl,steel,white} from './fabrication.ts'

export function circuitRocks(compact:boolean){
  const root=new T.Group(),rng=random(84557)
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=compact?2048:4096
  const brush=canvas.getContext('2d')!
  const {left,south,w,h}=stoneBounds
  brush.fillStyle='white';brush.fillRect(0,0,canvas.width,canvas.height)
  brush.scale(canvas.width/w,canvas.height/h);brush.translate(-left,-south)
  brush.fillStyle='rgba(0,0,0,.87)'
  const yaw=Math.atan2(sun.z,-sun.x)
  const mat=new T.MeshLambertMaterial({color:0x999892})
  const batch=Array.from({length:8},(_,i)=>new T.InstancedMesh(shape(221+i,i<3?1:0),mat,compact?2600:5400))
  for(const b of batch)b.count=0
  const unit=new T.Object3D(),color=new T.Color(),pt=route()
  function drop(x:number,n:number,r:number){
    const p=nearest(x,n,pt)
    if(p&&Math.abs(offset(p,x,n))<width(p.s)+r*1.65+1.7)return
    const mesh=batch[r>.84?Math.floor(3*rng()):3+Math.floor(5*rng())]
    if(mesh.count===mesh.instanceMatrix.count)return
    const y=surface(x,n),a=r*(.58+rng()*.45),b=r*(.58+rng()*.42)
    unit.position.set(x,y-.17*r-.035,-n)
    unit.rotation.set(rng()*.65-.3,rng()*6.28,rng()*.55-.27)
    unit.scale.set(r,a,b)
    unit.updateMatrix()
    mesh.setMatrixAt(mesh.count,unit.matrix)
    const value=.38+.47*rng()
    mesh.setColorAt(mesh.count++,color.setRGB(value*1.035,value,value*.982))
    if(r<.1)return
    brush.beginPath()
    brush.ellipse(x+1.12*a,n+.64*a,b+1.34*a,b*.86,yaw,0,Math.PI*2)
    brush.fill()
  }
  for(let i=0;i<(compact?1460:2940);i++){
    const s=rng()*length,sign=rng()<.5?-1:1
    const dist=4+rng()**1.8*149
    const p=spot(s,sign*(width(s)+dist))
    const size=(.28+rng()**3*1.94)*Math.min(3.1,.56+dist*.047)
    drop(p.x,p.n,size)
    for(let j=0;j<7;j++)drop(p.x+(rng()-.5)*size*14,p.n+(rng()-.5)*size*12,size*(.07+.37*rng()**4))
  }
  for(let i=0;i<(compact?4200:9400);i++){
    const s=rng()*length,p=spot(s,(rng()<.5?-1:1)*(width(s)+1+rng()**2*25))
    drop(p.x,p.n,.06+rng()**4*.4)
  }
  for(const b of batch){b.receiveShadow=true;root.add(b)}
  root.add(relay(brush,0,800,surface),relay(brush,802,-205,surface))
  const shadow=new T.CanvasTexture(canvas)
  shadow.flipY=false;shadow.anisotropy=4
  return {root,shadow}
}

// All repeated parts use the rover's material palette. Rail endpoints are
// sampled independently to follow the grade, bank and changing road width.
function barrier(lit:boolean){
  const a=new Workshop()
  a.box(charcoal,0,.32,0,.44,.67,1)
  a.box(lit?orange:pearl,0,.58,0,.54,.28,.97)
  a.box(steel,0,.13,0,.64,.26,.97)
  a.box(lit?amber:white,0,.74,-.37,.32,.045,.075)
  return a.mesh()
}
function beacon(){
  const a=new Workshop()
  a.cyl(steel,0,1.17,0,.077,2.65,'y',8)
  a.cyl(orange,0,1.45,0,.09,1.28,'y',8)
  a.cyl(dark,0,2.4,0,.16,.56,'y',8)
  a.cyl(white,0,2.46,0,.167,.31,'y',8)
  return a.mesh()
}
function signboard(side:number){
  const a=new Workshop()
  for(const d of [-1,1]){
    a.cyl(steel,d*1.66,1.4,0,.108,4.44,'y',8)
    a.cyl(orange,d*1.66,1.4,0,.134,.47,'y',8)
  }
  a.box(orange,0,2.89,0,4.81,2.36,.23)
  a.box(dark,0,2.89,.127,4.63,2.21,.11)
  for(const k of [-1,0,1]){
    for(const d of [-1,1])a.box(amber,k*1.32,2.89+.38*d,.193,.45,1.21,.087,0,0,0,-side*d*.733)
  }
  return a.mesh()
}
function tower(side:number){
  const a=new Workshop()
  a.cyl(steel,0,4.2,0,.31,9.8,'y',12)
  a.cyl(orange,0,4.7,0,.34,7.08,'y',12)
  a.cyl(white,0,9,0,.29,.78,'y',12)
  a.box(orange,side*.59,5,0,1.31,6.69,.38,.08)
  a.box(dark,side*.59,5,.198,1.18,6.33,.11)
  a.box(white,0,5,.38,.147,6.3,.09)
  for(let i=0;i<5;i++)a.box(amber,side*.71,3.18+i*.89,.29,.93,.35,.07,0,0,0,side*.41)
  return a.mesh()
}
function landingLimit(side:number,metres:number){
  const group=new T.Group(),a=new Workshop()
  const x=side*4.15
  a.cyl(steel,0,9.5,0,.23,5,'y',12)
  a.box(orange,x,11.48,0,10.8,3.78,.44,.12)
  a.box(dark,x,11.48,.24,10.42,3.39,.12)
  a.box(amber,x,13.23,.16,10.25,.195,.34)
  const label=nameplate(metres+' m',9.76,2.96,'#ffe8b6')
  label.position.set(x,11.48,.32)
  group.add(a.mesh(),label)
  return group
}
function timing(){
  const a=new Workshop(),gate=new T.Group(),d=width(0)+.71
  for(const side of [-1,1]){
    const x=side*d
    for(const z of [-.62,.62]){
      a.cyl(steel,x,4,z,.28,13.8,'y',10)
      a.cyl(orange,x,5,z,.31,10.3,'y',10)
    }
    a.box(dark,x,4.9,0,.87,11.74,1.22,.13)
    a.box(white,x,4.6,.69,.2,8.76,.12)
    a.box(orange,x,9.8,0,1.86,3,2.25,.18)
    a.cyl(amber,x,11.5,0,.21,.59,'y')
    for(let i=0;i<13;i++)for(let j=-1;j<=1;j++){
      a.box((i+j)%2?pearl:charcoal,side*(d-1.53-i*.642),9.8+j*.642,.92,.64,.64,.05)
    }
  }
  a.box(steel,0,9.8,0,d*2,2.53,1.46,.11)
  a.box(dark,0,9.8,.76,d*2-2,2.24,.22)
  a.box(amber,0,8.62,.74,d*2-.73,.082,.14)
  const label=nameplate('F I N I S H',10.71,1.86,'#fff9f0')
  label.position.set(0,9.8,.936)
  gate.add(a.mesh(),label)
  const p=spot(0)
  gate.position.set(p.x,p.y,-p.n);gate.rotation.y=-p.theta
  return gate
}
function solarPlant(){
  const a=new Workshop()
  for(const s of [1940,4230]){
    for(let row=0;row<3;row++)for(let i=0;i<7;i++){
      const p=spot(s+i*17,(s>3000?-1:1)*(38+row*15))
      const x=p.x,y=p.y,z=-p.n
      a.cyl(steel,x,y+1.7,z,.21,6.2,'y',8)
      a.box(orange,x,y+3.7,z,1.68,1.76,1.92)
      a.box(pearl,x,y+4.48,z,9.9,.32,8.7,0,0,0,1.04)
      for(let k=-2;k<=2;k++)a.box(glass,x-.21,y+4.62,z+k*1.66,9.55,.14,1.56,0,0,0,1.04)
    }
  }
  return a.mesh()
}
export function circuitProps(){
  const group=new T.Group(),pose=new T.Object3D()
  function batch(unit:T.Mesh,matrices:T.Matrix4[]){
    const mesh=new T.InstancedMesh(unit.geometry,unit.material,matrices.length)
    for(const [i,m] of matrices.entries())mesh.setMatrixAt(i,m)
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
  }
  const rails:[T.Matrix4[],T.Matrix4[]]=[[],[]],poles:T.Matrix4[]=[]
  for(const side of [-1,1]){
    const boards:T.Matrix4[]=[],towers:T.Matrix4[]=[]
    const count=Math.round(length/6.15)
    for(let i=0;i<count;i++){
      const s=length*i/count,t=length*(i+1)/count
      if(chasm((s+t)/2)>.22)continue
      const a=spot(s,side*(width(s)+.17)),b=spot(t,side*(width(t)+.17))
      const dx=b.x-a.x,dn=b.n-a.n,dy=b.y-a.y
      pose.position.set((a.x+b.x)*.5,(a.y+b.y)*.5,-(a.n+b.n)*.5)
      pose.rotation.set(Math.atan2(dy,Math.hypot(dx,dn)),-Math.atan2(dx,dn),0,'YXZ')
      pose.scale.set(1,1,Math.hypot(dx,dn,dy)+.052)
      const runoff=openEdge((s+t)/2,side)
      pose.updateMatrix()
      if(!runoff)rails[i%2].push(pose.matrix.clone())
      pose.scale.setScalar(1)
      if(i%(runoff?2:4)===0&&i>0){
        pose.position.set(a.x,a.y,-a.n)
        pose.rotation.set(0,-a.theta,0)
        pose.updateMatrix();poles.push(pose.matrix.clone())
      }
      const bend=road(s-8).k
      if(i%5===0&&bend*side<-.0034&&s>24&&length-s>29){
        const panel=spot(s,side*(width(s)+2.94))
        pose.position.set(panel.x,panel.y,-panel.n)
        pose.rotation.set(0,-panel.theta-side*.53,0)
        pose.updateMatrix();boards.push(pose.matrix.clone())
      }
    }
    for(const j of jumps){
      for(const offset of [-j.run,-45,-2,j.range*.914,j.range*1.065,j.span]){
        const s=j.lip+offset,p=spot(s,side*(width(s)+.7))
        pose.position.set(p.x,p.y,-p.n)
        pose.rotation.set(0,-p.theta,0)
        pose.updateMatrix();towers.push(pose.matrix.clone())
        if(offset===j.span){
          const limit=landingLimit(side,j.span)
          limit.position.copy(pose.position)
          limit.rotation.copy(pose.rotation)
          group.add(limit)
        }
      }
    }
    batch(signboard(side),boards)
    batch(tower(side),towers)
  }
  batch(barrier(true),rails[0]);batch(barrier(false),rails[1]);batch(beacon(),poles)
  const gate=timing()
  group.add(gate,solarPlant())
  return {group,gate,update(){}}
}

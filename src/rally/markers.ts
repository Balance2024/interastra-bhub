import * as T from 'three'
import {type Course,type Marker,markers as layout} from './contact.ts'
import {height,center,finishLine} from './terrain.ts'
import {Workshop,pearl,alloy,orange,dark,amber,white,nameplate,steel,charcoal} from './fabrication.ts'

function post(m:Marker){
  const {kind,s,h,side:sign}=m
  const a=new Workshop(),group=new T.Group()
  const main=kind==='tower'
  const x=0,y=0,z=0
  const scale=main?1.5:1
  a.cyl(dark,x,y+.155,z,.29*scale,.63,'y',8,.21*scale)
  a.cyl(alloy,x,y+h/2,z,main?.115:.052,h,'y',10)
  a.cyl(orange,x,y+h*.52,z,main?.135:.08,h*.72,'y',10)
  for(let j=-1;j<=1;j++)a.cyl(charcoal,x,y+h*.55+j*.18,z,main?.139:.084,.071,'y',10)
  a.cyl(dark,x,y+h-.13,z,.134*scale,.47,'y',10)
  a.cyl(s>=0?white:amber,x,y+h-.13,z,.137*scale,.27,'y',10)
  if(main){
    a.box(orange,x+sign*.46,y+h-1.81,z,.89,3.19,.092,.034)
    a.box(dark,x+sign*.46,y+h-1.71,z+.064,.68,2.81,.063)
    for(let i=0;i<3;i++)a.box(amber,x+sign*.46,y+h-1.88+i*.39,z+.11,.58,.156,.026,0,0,sign*.36)
    a.box(white,x,y+h-1.72,z+.151,.127,2.97,.05)
  }
  if(s===-150||s===-100||s===-50||s===249||s===329){
    const u=x+sign*1.035
    a.box(dark,u,y+1,z,2.03,1.19,.115)
    a.box(orange,u,y+1.59,z,2.03,.09,.136)
    const label=nameplate(String(s<0?-s:s+1),1.93,.94,'#fff7ed')
    label.position.set(u,y+1,z+.07)
    group.add(label)
  }
  group.add(a.mesh())
  return group
}

function arrow(m:Marker){
  const {s,side}=m
  const group=new T.Group()
  const sign=new Workshop(),scale=s>0?1.42:1
  for(const t of [-1,1]){
    sign.cyl(steel,t*1.02,.93,0,.052,3.23,'y',8)
    sign.cyl(orange,t*1.02,.65,0,.066,.36,'y',8)
    sign.box(white,t*1.27,2.675,.01,.25,.085,.11)
  }
  sign.box(orange,0,1.86,0,3.04,1.57,.162,.053)
  sign.box(dark,0,1.86,.092,2.91,1.44,.044)
  for(const k of [-1,0,1]){
    for(const d of [-1,1])sign.box(amber,k*.827,1.86+.265*d,.137,.291,.772,.048,.019,0,0,-side*d*.728)
  }
  const mesh=sign.mesh()
  mesh.scale.setScalar(scale);mesh.rotation.y=-side*.49
  group.add(mesh)
  return group
}

export function markers(){
  const group=new T.Group(),a=new Workshop()
  const moving=new Map<Marker,T.Group>()
  const templates=new Map<string,T.Group>()
  for(const m of layout){
    if(m.kind==='finish')continue
    const key=m.kind==='chevron'?'arrow'+m.h+','+m.side:
      m.kind==='tower'||[-150,-100,-50].includes(m.s)?m.s+','+m.side:'post'+m.h
    if(!templates.has(key))templates.set(key,m.kind==='chevron'?arrow(m):post(m))
    const unit=templates.get(key)!.clone()
    unit.position.set(m.x,m.y,-m.s)
    moving.set(m,unit)
    group.add(unit)
  }
  const x=center(finishLine),y=height(x,finishLine),z=-finishLine
  for(const side of [-1,1]){
    const u=x+side*11.4
    for(const d of [-1,1]){
      a.cyl(steel,u,y+3.06,z+d*.42,.174,12,'y',10)
      a.cyl(orange,u,y+3.24,z+d*.42,.214,9.8,'y',10)
    }
    a.box(dark,u,y+3.78,z,.72,10.37,.87,.13)
    a.box(white,u,y+4.2,z+.49,.16,7.48,.102)
    a.box(orange,u,y+8.37,z,1.41,2.21,1.71,.212)
    a.cyl(amber,u,y+9.68,z,.16,.43,'y')
  }
  a.box(steel,x,y+8.32,z,23.06,1.77,1.12,.08)
  a.box(dark,x,y+8.32,z+.56,22.12,1.602,.172)
  for(const side of [-1,1])for(let i=0;i<10;i++){
    const u=x+side*(6.45+i*.44)
    for(let j=-1;j<=1;j++)a.box((i+j)%2?pearl:charcoal,u,y+8.32+j*.442,z+.67,.44,.44,.04)
  }
  const banner=nameplate('F I N I S H',8.17,1.24,'#fff9f0')
  banner.position.set(x,y+8.31,z+.67)
  group.add(banner)
  group.add(a.mesh())
  let current:Course|undefined
  function update(course:Course,time:number){
    if(current!==course){
      for(const mesh of moving.values())mesh.quaternion.identity()
      current=course
    }
    for(const [marker,fall] of course.fallen){
      const t=Math.max(0,time-fall.time)
      const angle=Math.min(Math.PI*.495,fall.speed*t+.32*t*t)
      moving.get(marker)?.quaternion.setFromAxisAngle(fall.axis,angle)
    }
  }
  return {group,update}
}

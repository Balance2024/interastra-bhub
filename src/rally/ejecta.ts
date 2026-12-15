import * as T from 'three'
import {Vector3 as V} from 'three'
import {noise,random,height,shoulder,center,shadowStart,shadowLength} from './terrain.ts'
import {sun} from './sky.ts'
import {relay} from './relay.ts'
import {boulders} from './contact.ts'

export function shape(seed:number,detail:number){
  const rng=random(seed)
  const rock=new T.IcosahedronGeometry(1,detail)
  const attr=rock.getAttribute('position')
  const axis=new V()
  const planes=Array.from({length:6},()=>({
    dir:new V(rng()-.5,rng()-.5,rng()-.5).normalize(),offset:.56+rng()*.38
  }))
  for(let i=0;i<attr.count;i++){
    axis.fromBufferAttribute(attr,i)
    const grain=noise(seed+axis.x*3+axis.y,axis.z*2-axis.y*2)*.102
    for(const plane of planes){
      const dist=axis.dot(plane.dir)-plane.offset
      if(dist>0)axis.addScaledVector(plane.dir,-dist)
    }
    axis.multiplyScalar(1+grain)
    attr.setXYZ(i,axis.x,axis.y,axis.z)
  }
  rock.computeVertexNormals()
  // Preserve large cut facets, knock down pinprick highlights on small ones.
  const normal=rock.getAttribute('normal')
  for(let i=0;i<attr.count;i++){
    const v=new V().fromBufferAttribute(normal,i)
    v.lerp(axis.fromBufferAttribute(attr,i).normalize(),.36).normalize()
    normal.setXYZ(i,v.x,v.y,v.z)
  }
  return rock
}

export function ejecta(compact:boolean){
  const rng=random(91283),root=new T.Group()
  const mat=new T.MeshLambertMaterial({color:0x999892})
  const batches=Array.from({length:12},(_,k)=>new T.InstancedMesh(
    shape(k+259,k<4?1:0),mat,compact?720:1460))
  const count=batches.map(()=>0)
  const m=new T.Object3D(),shade=new T.Color()
  // Static receiver lives in world coordinates, independent of the moving
  // camera. Real geometry supplies the silhouette and lit face of each rock.
  const c=document.createElement('canvas')
  c.width=compact?1024:2048;c.height=compact?2048:4096
  const brush=c.getContext('2d')!
  brush.fillStyle='white';brush.fillRect(0,0,c.width,c.height)
  brush.scale(c.width/392,c.height/shadowLength);brush.translate(196,-shadowStart)
  const yaw=Math.atan2(sun.z,-sun.x)
  const footprint=(x:number,s:number,w:number,h:number)=>{
    brush.beginPath()
    brush.ellipse(x+h*1.04,s+h*.57,w*.98+h*1.29,w*.78,yaw,0,Math.PI*2)
    brush.fillStyle='rgba(0,0,0,.82)';brush.fill()
  }
  function place(x:number,s:number,rad:number,bucket:number){
    if(s>396&&s<474&&x>58&&x<141&&rad>.51)return
    const b=batches[bucket]
    if(count[bucket]>=b.instanceMatrix.count)return
    const w=rad*(.76+rng()*.32),h=rad*(.46+rng()*.44)
    const y=height(x,s)
    m.position.set(x,y-.084*rad,-s)
    m.rotation.set(rng()*.62-.31,rng()*Math.PI*2,rng()*.48-.24)
    m.scale.set(rad,h,w)
    m.updateMatrix()
    const i=count[bucket]++
    b.setMatrixAt(i,m.matrix)
    const value=.35+rng()*.6
    b.setColorAt(i,shade.setRGB(value*(1+rng()*.08),value,value*(.966+rng()*.105)))
    footprint(x,s,w,h)
  }
  // Keep the run-up and the accepted landing free of collision-sized blocks.
  for(let i=0;i<(compact?490:1020);i++){
    const sign=rng()<.5?-1:1,s=rng()*1180-465,x=sign*(12+rng()**1.53*169)
    const edge=shoulder(x,s)
    const rad=(.13+rng()**3*1.52)*Math.min(2.8,Math.abs(x)*.032)
    if(edge<2*rad+3||rad>.23&&Math.abs(x)<78&&!(s>18&&s<193))continue
    place(x,s,rad,i&3)
    for(let j=0;j<11;j++){
      const size=rad*(.054+.38*rng()**4)
      const a=x+(rng()-.5)*rad*13
      if(shoulder(a,s)<2)continue
      place(a,s+(rng()-.5)*rad*11,size,4+(j+i)%8)
    }
  }
  for(let i=0;i<(compact?4400:9800);i++){
    const sign=rng()<.5?-1:1,s=rng()*1100-433,x=center(s)+sign*(6.3+rng()**1.55*49)
    const edge=shoulder(x,s)
    const r=edge<2?.019+rng()*.036:.025+rng()**4*.219
    place(x,s,r,4+i%8)
  }
  for(const [i,{p,r}] of boulders.entries()){
    const k=i%4,b=batches[k],n=count[k]++
    m.position.copy(p)
    m.rotation.set(.11*Math.sin(i),i*2.48,.19*Math.cos(i))
    m.scale.set(1.08*r,1.13*r,1.12*r)
    m.updateMatrix()
    b.setMatrixAt(n,m.matrix)
    b.setColorAt(n,shade.setScalar(.51+.21*Math.sin(i*15)))
    footprint(p.x,-p.z,r,.89*r)
  }
  for(let i=0;i<batches.length;i++){
    const b=batches[i]
    b.count=count[i]
    b.receiveShadow=true
    root.add(b)
  }
  root.add(relay(brush))
  const shadow=new T.CanvasTexture(c)
  shadow.flipY=false;shadow.anisotropy=4
  return {root,shadow}
}

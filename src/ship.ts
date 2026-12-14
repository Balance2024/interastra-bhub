import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {Vector3 as V} from 'three'
export const pilot=new V(0,.34,-13.03)
export const drives=[-5.22,5.22].map(x=>new V(x,0,17.4))
import {bleedBay} from './recess.ts'
import {enamel,skin,fleetMark,cornerPane} from './cladding.ts'
import {painted as paint} from './finish.ts'
export {paint}
export const lit=(color:number)=>new T.MeshBasicMaterial({color,toneMapped:false})
export const ivory=paint(0xd7cdbd),gray=paint(0x847f75),steel=paint(0xa19b92,.8,.32),graphite=paint(0x313641),deep=paint(0x11151b),orange=paint(0xcb551e),lamp=lit(0xffa64a)
lamp.color.multiplyScalar(2.88)
export type Mat=T.Material
export function parts(){
  const group=new T.Group()
  const batches=new Map<Mat,T.BufferGeometry[]>()
  function add(m:Mat,g:T.BufferGeometry,x=0,y=0,z=0,rx=0,ry=0,rz=0){
    if(g.index)g=g.toNonIndexed()
    if(rx)g.rotateX(rx)
    if(ry)g.rotateY(ry)
    if(rz)g.rotateZ(rz)
    if(x||y||z)g.translate(x,y,z)
    if(!batches.has(m))batches.set(m,[])
    batches.get(m)!.push(g)
  }
  function box(m:Mat,x:number,y:number,z:number,w:number,h:number,d:number,r=0,rx=0,ry=0,rz=0){
    add(m,r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),x,y,z,rx,ry,rz)
  }
  function tube(m:Mat,x:number,y:number,z:number,r:number,len:number,rx=Math.PI/2,ry=0,rt=r,sides=20){
    add(m,new T.CylinderGeometry(rt,r,len,sides),x,y,z,rx,ry)
  }
  function bar(m:Mat,a:V,b:V,w:number,d=w,r=0){
    const mid=a.clone().lerp(b,.5),v=b.clone().sub(a)
    const g=r?new RoundedBoxGeometry(w,v.length(),d,1,r):new T.BoxGeometry(w,v.length(),d)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new V(0,1,0),v.normalize()))
    add(m,g,mid.x,mid.y,mid.z)
  }
  function quad(m:Mat,a:V,b:V,c:V,d:V,flip=false){
    const geo=new T.BufferGeometry().setFromPoints(flip?[a,c,b,a,d,c]:[a,b,c,a,c,d])
    geo.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,0,1,1,0,1],2))
    geo.computeVertexNormals()
    add(m,geo)
  }
  function finish(){
    for(const [mat,list] of batches){
      const mesh=new T.Mesh(mergeGeometries(list),mat)
      mesh.castShadow=mesh.receiveShadow=!!(mat as T.MeshStandardMaterial).isMeshStandardMaterial&&!mat.transparent
      group.add(mesh)
    }
    return group
  }
  return {group,add,box,tube,bar,quad,finish}
}
// The window openings are shared by the outer skin and the pressure frame.
export const rows=[
  [-2.137,2.725,-15.36,3.64,-10.047],
  [-1.563,3.086,-16.06,4.272,-10.77],
  [-.54,3.41,-16.75,4.45,-10.9],
  [-.18,3.59,-16.67,4.54,-10.89],
  [-.135,3.55,-16.61,4.47,-10.87],
  [1.55,2.04,-15.65,4.13,-10.61],
  [1.64,2.24,-15.67,4.18,-10.56],
  [1.93,2.10,-15.17,4,-10.43],
  [2.43,1.75,-13.33,3.24,-9.88]
]
export function sections([y,w,z,side,back]:number[],s:number){
  // Terminate the glazing on a raked pressure post. Continue the
  // same seam into the aft fairing above and below the side windows.
  const aft=-7.937+2.743*T.MathUtils.clamp((y+.135)/1.685,0,1)
  return [new V(0,y,z),new V(w*.9*s,y,z),new V(w*s,y,z+.1),new V((w+.27)*s,y,z+.44),
    new V(side*s,y,back),new V((side+.06)*s,y,aft),new V(side*s,y,-4.2)]
}
export function shell(pane:Mat){
  const form=parts()
  const {quad,add,box,bar,finish}=form
  const enamelSet=[enamel(0xddd4c5),enamel(0xccc6b6),enamel(0xd4cab9),enamel(0xdbd3c7)]
  const belly=enamel(0xa59b8d)
  const trim=paint(0x1d2022,.39,.526)

  for(const s of [1,-1]){
    const curves=rows.map(row=>sections(row,s))
    for(let j=0;j<curves.length-1;j++){
      const a=curves[j],b=curves[j+1]
      for(let i=1;i<a.length;i++){
        if(j===4&&i!==6){
          if(i===2)add(pane,cornerPane(a,b,s>0))
          else if(i!==3)add(pane,skin(a[i-1],a[i],b[i],b[i-1],s>0,true,i===1))
          continue
        }
        if(j===3||j===5){
          quad(trim,a[i-1],a[i],b[i],b[i-1],s>0)
          continue
        }
        const stops=(j===4&&i===6||j===1&&i===5)?[0,1]:i===4?[0,.23,.49,.76,.94,1]:i===1?[0,.21,.77,1]:i===5?[0,.37,.706,1]:i===6?[0,.5,1]:[0,1]
        for(let k=1;k<stops.length;k++){
          const x=stops[k-1],y=stops[k]
          const start=a[i-1].clone().lerp(a[i],x),end=a[i-1].clone().lerp(a[i],y)
          const top=b[i-1].clone().lerp(b[i],y),bottom=b[i-1].clone().lerp(b[i],x)
          const m=j===4?fleetMark(s):j===0?belly:enamelSet[(i*5+j*7+k*k+Number(k%3===0))%enamelSet.length]
          if(j===1&&(i===1&&k===2||i===5)){
            bleedBay(form,[start,end,top,bottom],s,i===5,
              {face:m,edge:gray,inside:trim,dark:deep,rim:steel,metal:graphite})
            continue
          }
          add(m,skin(start,end,top,bottom,s>0))
        }
      }
    }
    for(const cap of [0,curves.length-1]){
      const curve=curves[cap],axis=curve[0]
      for(let i=2;i<curve.length;i++){
        const a=curve[i-1],b=curve[i]
        quad(cap?ivory:gray,new V(0,axis.y,a.z),a,b,new V(0,axis.y,b.z),cap===0?s<0:s>0)
      }
    }
    const lower=curves[4],upper=curves[5]
    for(const [j,w] of [[1,.1],[3,.12],[4,.11],[5,.14],[6,.25]]){
      bar(trim,lower[j],upper[j],w,.18,.026)
      bar(gray,lower[j].clone().add(new V(-s*.03,0,.071)),upper[j].clone().add(new V(-s*.03,0,.071)),w*.76,.13,.022)
    }
    for(const [line,off] of [[lower,-.1],[upper,.12]] as const){
      for(let j=1;j<line.length;j++){
        // Inset each backing strip along this facet's actual horizontal
        // normal. A fixed Z inset would pierce the sloping side cladding.
        const t=line[j].clone().sub(line[j-1]).normalize()
        const h=new V(-s*t.z*.241,off,s*t.x*.241)
        bar(deep,line[j-1].clone().add(h),line[j].clone().add(h),.185,.183,.031)
      }
    }
  }
  box(graphite,0,1.791,-13.141,4.069,.278,3.73,.106)
  box(graphite,0,-.697,-15.273,5.13,.911,1.215,.136)
  box(deep,0,.06,-4.46,8.11,4.5,.51,.19)
  box(graphite,0,0,.02,7.95,4.093,6.46,.92)
  box(deep,0,0,10,11.48,2.167,3.444,.46)
  return finish()
}

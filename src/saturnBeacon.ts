import * as T from 'three'
import type {Flight} from './flight.ts'
import {lit,parts} from './ship.ts'
import './saturnBeacon.css'

function projector(scene:T.Scene){
  const face=parts(),halo=parts()
  const amber=lit(0xffa049),core=lit(0xffdd92),edge=lit(0x895635)
  core.color.multiplyScalar(2.6)
  face.tube(lit(0x0d1822),0,0,0,.82,.1,Math.PI/2,0,.82,72)
  face.add(edge,new T.TorusGeometry(.806,.045,8,80),0,0,.055)
  face.add(amber,new T.TorusGeometry(.788,.025,8,80),0,0,.102)
  const play=new T.Shape()
  play.moveTo(-.22,-.39)
  play.lineTo(.43,0)
  play.lineTo(-.22,.39)
  play.closePath()
  face.add(core,new T.ExtrudeGeometry(play,{depth:.035,bevelSize:.037,bevelThickness:.025,bevelSegments:3}),0,0,.09)
  for(let i=0;i<3;i++){
    const arc=i*Math.PI*2/3
    halo.add(amber,new T.RingGeometry(.923,.985,32,1,arc,1.43))
    for(let j=0;j<4;j++){
      halo.add(j===0?core:edge,new T.RingGeometry(.905,1,3,1,arc+1.56+j*.13,.063))
    }
  }
  const marker=face.finish(),dial=halo.finish()
  marker.add(dial)
  scene.add(marker)
  return {marker,dial,amber}
}

// Keep the invitation in the orbital frame. Turning the pilot's head or
// swinging the chase camera moves it across (and out of) the field of view.
export function saturnBeacon(scene:T.Scene,hull:T.Group,hitsGlass:(ray:T.Raycaster)=>boolean){
  const shell=hull.children.slice()
  const link=document.createElement('a')
  link.id='runBeacon'
  link.hidden=true
  link.href='/saturn-run/'
  link.target='_blank'
  link.rel='noopener'
  link.draggable=false
  link.setAttribute('aria-label','Enter Saturn Run (opens in a new tab)')
  link.innerHTML='<span>Enter Saturn Run <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2 10 10 2M3 2h7v7"/></svg></span>'
  document.body.append(link)
  const ray=new T.Raycaster(),point=new T.Vector3(),screen=new T.Vector3(),inverse=new T.Quaternion()
  let model:ReturnType<typeof projector>|undefined
  function hide(){
    if(!link.hidden)link.hidden=true
    if(model)model.marker.visible=false
  }
  function draw(f:Flight,attitude:T.Quaternion,eye:T.PerspectiveCamera,seat:boolean,motion:number,ref:T.Quaternion){
    const orbit=f.anchor
    if(!orbit)return hide()
    // Project the distant bearing inside the ship scene's far plane,
    // beyond the hull. A portrait windshield has less room beside Saturn.
    const bearing=seat?Math.min(.46,eye.aspect*.34):.325
    point.set(bearing,seat?.225:.265,-1).applyQuaternion(ref).applyQuaternion(inverse.copy(attitude).invert())
    point.setLength(120).add(eye.position)
    eye.updateMatrixWorld()
    screen.copy(point).applyMatrix4(eye.matrixWorldInverse)
    const depth=-screen.z
    if(depth<=eye.near||depth>=eye.far)return hide()
    screen.applyMatrix4(eye.projectionMatrix)
    const x=(screen.x+1)*innerWidth/2,y=(1-screen.y)*innerHeight/2
    const pixels=innerHeight*eye.projectionMatrix.elements[5]/(2*depth)
    const radius=T.MathUtils.clamp(5.65*pixels,26,42)
    if(Math.min(x,innerWidth-x,y,innerHeight-y)<radius)return hide()
    ray.ray.origin.copy(eye.position)
    ray.far=ray.ray.direction.subVectors(point,eye.position).length()
    ray.ray.direction.normalize()
    if(seat?!hitsGlass(ray):ray.intersectObjects(shell,false).length>0)return hide()
    model??=projector(scene)
    const {marker,dial,amber}=model
    marker.visible=true
    marker.position.copy(point)
    marker.quaternion.copy(eye.quaternion)
    marker.scale.setScalar(radius/pixels)
    const t=(f.t-orbit.start)*motion
    dial.rotation.z=t*.24+.3
    amber.color.setHex(0xffa049).multiplyScalar(link.matches(':hover,:focus-visible')?7:3.7+.55*Math.sin(2*t))
    const size=Math.round(2*radius)+'px'
    if(link.style.width!==size)link.style.width=link.style.height=size
    link.style.transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0) translate(-50%,-50%)'
    link.style.setProperty('--shift',Math.round(T.MathUtils.clamp(x,86,innerWidth-86)-x)+'px')
    link.classList.toggle('above',y+radius+42>innerHeight*(seat?.56:1))
    if(link.hidden)link.hidden=false
  }
  return {link,hide,draw}
}

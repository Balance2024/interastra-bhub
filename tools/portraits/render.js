// Offline stills only. This entry is built separately from the playable app.
// It includes the sky and generated surfaces, without any flight deck or hull.
import * as T from 'three'
import {readPreview} from '../../src/packages/archive.ts'
import {preparePreview} from '../../src/universe/session.ts'
import {instant,rad} from '../../src/universe/physics.ts'

const packageData=await readPreview(await (await fetch('/world.interastra')).blob())
// In comparison mode vary just one property on a temporary render copy.
const variant=window.variant
if(variant){
  const body=packageData.world.bodies.find(b=>b.id===variant.body)
  const [area,key]=variant.property.split('.')
  if(!body[area]||!(key in body[area]))throw Error('Missing property '+variant.property)
  body[area][key]=variant.value
}
preparePreview({...packageData,channel:'test'})
const {active,bodies,center,bodyIndex,planeAxis,sunward}=await import('../../src/system.ts')
const {world}=await import('../../src/generatedWorld.ts')
const {Flight}=await import('../../src/flight.ts')
const space=world(),camera=space.camera
const render=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:true})
render.autoClear=false
render.toneMapping=T.ACESFilmicToneMapping
render.toneMappingExposure=1.13
render.setClearColor(0x02050b,1)
space.setEffect(0)
const gl=render.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info')
const renderer=gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER)
const v=(...xyz)=>new T.Vector3(...xyz)
window.plate=async({id,at,width,azimuth,elevation,roll,fill})=>{
  const height=width*9/16
  const t=instant(at),i=bodyIndex(active.id+'.'+id),b=bodies[i]
  const flight=new Flight(t)
  const axis=planeAxis(i,t).normalize()
  const light=sunward(i,t)
  if(light.lengthSq()<.01||b.hole)light.copy(v(1,0,.55).normalize())
  const normal=light.projectOnPlane(axis).normalize().applyAxisAngle(axis,azimuth*rad)
  normal.multiplyScalar(Math.cos(elevation*rad)).addScaledVector(axis,Math.sin(elevation*rad)).normalize()
  // A more distant projection keeps the near edge of wide rings in frame.
  const range=Math.max(b.radius+b.heights.high,5*(b.rings?.outerKm??0))
  flight.position.copy(center(i,t)).addScaledVector(normal,range)
  flight.velocity.set(0,0,0)
  flight.anchor=null
  const span=b.hole?b.source.disk.outerRs*b.radius:b.rings?.outerKm??b.radius
  const tangent=Math.tan(Math.asin(span/range))
  camera.aspect=width/height
  camera.fov=2*Math.atan(tangent/fill)/rad
  camera.up.copy(axis)
  camera.lookAt(normal.clone().negate())
  camera.rotateZ(roll*rad)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  render.setSize(width,height,false)
  const u=space.scene.getObjectByName('Interastra · '+id)?.material.uniforms
  const start=performance.now()
  for(;;){
    space.update(flight,height,false,0)
    const ready=b.hole||u.field.value.image.width>=(b.type==='star'?1024:2048)&&u.fine.value.image.width>=1024&&u.mist.value.image.width>=96
    if(ready&&space.scene.children.some(o=>o.isPoints&&o.geometry.attributes.proper))break
    if(performance.now()-start>30000)throw Error('Incomplete surface for '+b.id)
    await new Promise(done=>setTimeout(done,32))
  }
  render.setRenderTarget(null)
  // Keep the other bodies in the orbital lighting and shadow calculation,
  // but omit their discs from this individual portrait.
  for(const body of bodies){
    const mesh=space.scene.getObjectByName('Interastra · '+body.source.id)
    if(mesh&&body!==b)mesh.visible=false
  }
  render.clear()
  space.prepareClouds(render,camera,undefined,width*height)
  space.render(render)
  const image=render.domElement.toDataURL('image/webp',.88)
  if(!image.startsWith('data:image/webp;')||gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Render failed for '+b.id)
  return {image:image.split(',')[1],renderer,digest:packageData.digest,rangeKm:range,fov:camera.fov,width,height}
}

import {Vector3} from 'three'

export const columns=80,rows=40,side=1104,limit=44
const step=Math.PI/rows
export const geography=Array.from({length:columns*rows},(_,key)=>{
  const latitude=(rows/2-Math.floor(key/columns)-.5)*step
  const longitude=(key%columns+.5-columns/2)*step
  const scale=Math.cos(latitude)
  const center=new Vector3(scale*Math.cos(longitude),Math.sin(latitude),-scale*Math.sin(longitude))
  const half=.5*step*Math.hypot(1,scale)
  return {key,center,half}
})

// The footprint on the ground is considerably larger approaching the limb.
// Order the cap by distance, foreshortening, illumination and camera facing.
// Keep the far, dark and out-of-frame cells on the base map.
export function selectEarthPages(mask:Uint8Array,sub:Vector3,forward:Vector3,sun:Vector3,dist:number,cone:number){
  const cap=Math.acos(1/Math.max(dist,1))
  const visible:{key:number,score:number}[]=[]
  const eye=sub.clone().multiplyScalar(dist)
  const ray=new Vector3()
  const minForward=Math.cos(cone+.18)
  const boundary=Math.cos(cap+.057)
  for(const {key,center,half} of geography){
    // The cap shader fades out all tile samples before the polar row.
    if(!mask[key]||key<columns||key>=(rows-1)*columns)continue
    const incidence=center.dot(sun)
    if(incidence<-.501)continue
    const cos=center.dot(sub)
    if(cos<boundary)continue
    ray.copy(center).sub(eye)
    const length=ray.length()
    const facing=ray.dot(forward)/length
    if(facing<minForward-1.24*half/length)continue
    // The rapidly varying term is only used as a preference, never as a
    // hard edge. Ellipsoidal corrections are smaller than the overlap.
    const weight=1+.694*(1-facing)+.17*Math.max(0,-incidence)
    const score=length*weight+.23*Math.max(0,minForward-facing)
    visible.push({key,score})
  }
  visible.sort((a,b)=>a.score-b.score)
  return visible.slice(0,limit).map(node=>node.key)
}

import {MathUtils,Vector3,type Mesh,type PerspectiveCamera} from 'three'
import {columns,rows,side,limit,selectEarthPages} from './blueGrid.ts'
import {surfaceCache} from './surfaceCache.ts'
import {bodies} from './system.ts'

export function earthTerrain(){
  const cache=surfaceCache({name:'Earth imagery',cols:columns,rows,side,capacity:limit,format:'rgba',
    decode:()=>new Worker(new URL('./blueWorker.ts',import.meta.url),{type:'module'})})
  const uniforms={earthPages:cache.pages,earthAtlas:cache.map,fineEarth:{value:0}}
  const previous=new Vector3(),direction=new Vector3(),local=new Vector3(),view=new Vector3()
  let previousDist=0,previousCone=0,requested=false,mask:Uint8Array|undefined
  let lastCheck=-Infinity,wanted:number[]=[]
  async function prepare(){
    requested=true
    try{
      const response=await fetch('/maps/blue/pages.bin')
      if(!response.ok)throw Error()
      const data=new Uint8Array(await response.arrayBuffer())
      if(data.length!==columns*rows)throw Error()
      mask=data
    }catch{console.warn('Using base Earth imagery')}
  }
  return {uniforms,dispose:cache.dispose,update(mesh:Mesh,camera:PerspectiveCamera,sep:Vector3,localSun:Vector3){
    uniforms.fineEarth.value=0
    const now=performance.now()
    const r=bodies[0].radius
    const dist=sep.length()/r
    if(dist>1.48||!mesh.visible){cache.idle(now);return}
    if(!requested)void prepare()
    if(!mask)return
    const inv=mesh.quaternion.clone().invert()
    local.copy(sep).normalize().negate().applyQuaternion(inv)
    camera.getWorldDirection(view).applyQuaternion(inv)
    const cone=Math.atan(Math.tan(MathUtils.degToRad(camera.fov*.5))*Math.hypot(1,camera.aspect))
    if(now-lastCheck>1100||previous.distanceToSquared(local)>.000081||direction.distanceToSquared(view)>.0036||
       Math.abs(cone-previousCone)>.025||Math.abs(previousDist-dist)>.008){
      wanted=selectEarthPages(mask,local,view,localSun,dist,cone)
      previous.copy(local);direction.copy(view);previousDist=dist;previousCone=cone;lastCheck=now
    }
    if(!wanted.length){cache.idle(now);return}
    if(cache.service(now,wanted))uniforms.fineEarth.value=1-MathUtils.smoothstep(dist,1.302,1.48)
  }}
}

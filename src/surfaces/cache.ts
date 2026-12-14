import * as T from 'three'
import type {CelestialBody} from '../universe/schema.ts'
import type {Atlas,Raster,Inputs} from './bake.ts'
import {chartWidth,parameters,random,type Parameters} from './parameters.ts'
import type {Job,Reply} from './worker.ts'

const texture=(data:Uint8Array,width:number,height:number,format:T.PixelFormat=T.RGBAFormat)=>{
  const map=new T.DataTexture(data,width,height,format)
  map.wrapS=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.anisotropy=4
  map.needsUpdate=true
  return map
}
function volume(pixels:Raster){
  const d=pixels.width
  const t=new T.Data3DTexture(pixels.data,d,d,d)
  t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter
  t.generateMipmaps=true;t.needsUpdate=true
  return t
}
function placeholder(p:Parameters){
  const cv=document.createElement('canvas')
  cv.width=chartWidth;cv.height=chartWidth/2
  const c=cv.getContext('2d')!
  c.fillStyle='rgb('+p.ground.map(v=>Math.round(v*255)).join(',')+')'
  if(p.type==='black-hole')c.fillStyle='#100d14'
  c.fillRect(0,0,cv.width,cv.height)
  if(p.type==='black-hole'){
    const halo=c.createLinearGradient(0,0,0,cv.height)
    for(const [x,y] of [[0,'#02020a'],[.386,'#191321'],[.49,'#e18447'],[.50,'#ffe5ab'],
      [.52,'#d95635'],[.6,'#271525'],[1,'#080510']] as const)halo.addColorStop(x,y)
    c.fillStyle=halo;c.fillRect(0,0,cv.width,cv.height)
  }
  const t=new T.CanvasTexture(cv)
  t.wrapS=T.RepeatWrapping;t.anisotropy=4
  return t
}
function thumbnail(t:T.CanvasTexture,image:Uint8Array){
  const cv=t.image as HTMLCanvasElement,c=cv.getContext('2d')!,line=cv.width*4
  const data=c.createImageData(cv.width,cv.height)
  for(let j=0;j<cv.height;j++)data.data.set(image.subarray(j*line,(j+1)*line),(cv.height-1-j)*line)
  c.putImageData(data,0,0)
  t.needsUpdate=true
}
// A package may refer to the same image from several bodies or material
// slots. Keep one texture per validated file at a given level of detail.
type SharedImages=Map<ArrayBuffer,{map:T.DataTexture,users:number}>
function layers(a:Atlas,refs:Inputs<ArrayBuffer>,shared:SharedImages){
  const loans:ArrayBuffer[]=[]
  const geodata=(file?:ArrayBuffer,f?:Raster)=>{
    if(!file||!f)return
    let node=shared.get(file)
    if(!node){
      node={map:texture(f.data,f.width,f.width>>1),users:0}
      shared.set(file,node)
    }
    node.users++
    loans.push(file)
    return node.map
  }
  const surface=texture(a.field,a.width,a.width/2)
  const weather=a.weather&&texture(a.weather,a.width,a.width/2,T.RGFormat)
  const albedo=geodata(refs.albedo,a.albedo),normal=geodata(refs.normal,a.normal)
  return {surface,weather,normal,albedo,suppliedHeight:!!a.suppliedHeight,cutoff:a.cutoff,level:a.level,dispose(){
    surface.dispose();weather?.dispose()
    for(const file of loans){
      const node=shared.get(file)!
      if(--node.users===0){node.map.dispose();shared.delete(file)}
    }
  }}
}

type Maps=ReturnType<typeof layers>
type Work={task:Job,complete:(data:Reply)=>void}
type Thread={worker:Worker,job?:Work}

// Cheap 256×128 maps stay with this system. Keep at most three close atlases
// (usually one local body and a destination) and two independent workers.
// The eviction timer controls resource lifetime independently of flight time.
export function cache(definitions:CelestialBody[],files:Map<string,ArrayBuffer>){
  const neutral=texture(new Uint8Array([128,0,89,128]),1,1)
  const rng=random(71173)
  const field=Uint8Array.from({length:16**3*4},()=>80+96*rng())
  const mist={value:volume({width:16,data:field})}
  const fine={value:texture(field.slice(0,16*16*4),16,16)}
  fine.value.wrapT=T.RepeatWrapping
  const slopes={value:texture(new Uint8Array([128,128,128,128]),1,1)}
  const channels={value:texture(new Uint8Array([128,0,128,128]),1,1)}
  const presets=definitions.map(parameters)
  const pending:Work[]=[{task:{kind:'volume'},complete(msg){
    if(msg.kind==='volume'){mist.value.dispose();mist.value=volume(msg.map)}
  }},{task:{kind:'detail',drainage:presets.some(p=>p.drainage)},complete(msg){
    if(msg.kind==='detail'){
      const {width,data}=msg.map
      fine.value.dispose();fine.value=texture(data,width,width);fine.value.wrapT=T.RepeatWrapping
      slopes.value.dispose();slopes.value=texture(msg.slopes.data,width,width);slopes.value.wrapT=T.RepeatWrapping
      if(msg.channels){
        const {width,data}=msg.channels
        channels.value.dispose();channels.value=texture(data,width,width);channels.value.wrapT=T.RepeatWrapping
      }
    }
  }}]

  const sharedFar:SharedImages=new Map(),sharedNear:SharedImages=new Map()
  const entries=definitions.map((body,i)=>{
    const params=presets[i]
    const refs:Inputs<ArrayBuffer>={}
    for(const k of ['albedo','normal','height','cloudMap'] as const){
      const path=params[k]
      if(path)refs[k]=files.get(path)
    }
    return {params,refs,tex:placeholder(params),priority:0,
      coarse:undefined as Maps|undefined,near:undefined as Maps|undefined,
      failure:false,loading:false,wanted:false,retire:0,
      uniforms:{field:{value:neutral},weather:{value:neutral},albedo:{value:neutral},normalTex:{value:neutral},
        custom:{value:new T.Vector2()},suppliedHeight:{value:0},level:{value:params.seaLevel??(params.wet ? .604:-.01)},
        cutoff:{value:.5},charted:{value:0},fine,mist,slopes,channels,drained:{value:Number(params.drainage)}}}
  })
  type Entry=typeof entries[number]
  function bind(e:Entry,l:Maps){
    const u=e.uniforms
    u.field.value=l.surface;u.weather.value=l.weather??neutral
    u.albedo.value=l.albedo??neutral;u.normalTex.value=l.normal??neutral
    u.custom.value.set(l.albedo?1:0,l.normal?1:0)
    u.suppliedHeight.value=l.suppliedHeight?1:0
    u.level.value=l.level;u.cutoff.value=l.cutoff
    u.charted.value=1
  }
  const threads:Thread[]=[]
  let stopped=false,broken=false,lastIdle=0
  function terminate(){
    for(const t of threads)t.worker.terminate()
    threads.length=0
  }
  function overview(e:Entry,atlas:Atlas){
    if(atlas.miniature)thumbnail(e.tex,atlas.miniature)
    bind(e,e.coarse=layers(atlas,e.refs,sharedFar))
  }
  async function fallback(){
    // Worker support is normal in WebGL2 browsers. If policy disables
    // workers, preserve flight with small procedural charts only. Never
    // request large image decodes or a close bake on the main thread.
    const {prepare}=await import('./bake.ts')
    const pause=()=>new Promise<void>(resolve=>setTimeout(resolve,16))
    while(!stopped){
      let target:Entry|undefined
      for(const e of entries)if(e.params.type!=='black-hole'&&!e.coarse&&!e.failure){
        if(!target||e.priority>target.priority)target=e
      }
      if(!target)return
      await pause()
      if(stopped)return
      try{
        const draw=prepare(target.params,chartWidth)
        let atlas:Atlas|undefined
        while(!atlas){
          await pause()
          if(stopped)return
          atlas=draw(16)
        }
        overview(target,atlas)
      }catch{target.failure=true}
    }
  }
  function failed(){
    if(stopped||broken)return
    terminate()
    broken=true
    console.warn('Surface workers unavailable. Using small procedural charts.')
    void fallback().catch(()=>console.warn('Surface chart fallback is unavailable.'))
  }
  function start(){
    try{
      const worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'})
      const thread:Thread={worker}
      worker.onmessage=(event:MessageEvent<Reply>)=>{
        if(stopped||broken)return
        thread.job?.complete(event.data)
        thread.job=undefined
        pump()
      }
      worker.onerror=failed
      threads.push(thread)
    }catch{failed()}
  }
  function generate(e:Entry):Work{
    const far=!e.coarse
    const width=far?chartWidth:e.params.star?1024:2048
    e.loading=true
    return {task:{kind:'surface',width,params:e.params,files:e.refs},complete(msg){
      e.loading=false
      if(msg.kind!=='surface'){
        e.failure=true
        console.warn('A survey could not be built. Using the available surface.')
        return
      }
      if(msg.warning)console.warn('A surface layer could not be decoded. Using procedural detail.')
      if(far)overview(e,msg.atlas)
      else if(e.wanted)bind(e,e.near=layers(msg.atlas,e.refs,sharedNear))
    }}
  }
  function next(){
    let candidate:Entry|undefined,highest=-1
    for(const e of entries){
      if(e.loading||e.failure||e.params.type==='black-hole')continue
      if(e.coarse&&(e.near||!e.wanted))continue
      const value=!e.coarse?(e.priority>0?500+e.priority:1):10+e.priority
      if(value>highest){candidate=e;highest=value}
    }
    if(candidate&&highest>=500)return generate(candidate)
    if(pending.length)return pending.shift()
    return candidate&&generate(candidate)
  }
  function pump(){
    if(broken||stopped)return
    for(const t of threads)if(!t.job){
      const job=next()
      if(!job)break
      t.job=job
      try{t.worker.postMessage(job.task)}catch{failed();return}
    }
  }
  function retire(e:Entry){
    if(!e.near)return
    bind(e,e.coarse!)
    e.near.dispose();e.near=undefined
  }
  const queue:Entry[]=[]
  function schedule(){
    if(stopped||broken)return
    const now=performance.now()
    let work=false
    queue.length=0
    for(const e of entries){
      if(e.failure||e.params.type==='black-hole')continue
      if(!e.coarse)work=true
      e.wanted=false
      if(e.priority>0)queue.push(e)
    }
    queue.sort((a,b)=>b.priority-a.priority)
    for(let k=0;k<Math.min(queue.length,3);k++){
      const e=queue[k]
      e.wanted=true
      e.retire=now+8000
      if(!e.near)work=true
    }
    let retained=0
    for(const e of entries){
      if(e.near&&!e.wanted){
        if(now>=e.retire||queue.length+retained>=3)retire(e)
        else retained++
      }
    }
    if(work){
      lastIdle=now
      if(!threads.length){start();if(!broken)start()}
      pump()
    }else if(threads.length&&now>lastIdle+9000&&threads.every(t=>!t.job)){
      terminate()
    }
  }
  function request(i:number,pixels:number,preload:boolean){
    const e=entries[i]
    e.priority=preload?10000:pixels>138?Math.min(4000,pixels):0
  }
  // The scene graph contains only the selected resolution. A coarse chart
  // can still own GPU bindings while the nearby atlas is in use. Release
  // every resolution before the context is recreated. Keep decoded data,
  // worker ownership, and shared texture reference counts intact.
  function unbind(){
    for(const e of entries){
      // Reflections on the canopy bind only the current neighbour. Other
      // thumbnails may still have an allocation on the previous device.
      e.tex.dispose()
      for(const layer of [e.coarse,e.near]){
        layer?.surface.dispose()
        layer?.weather?.dispose()
      }
    }
    for(const images of [sharedFar,sharedNear])for(const {map} of images.values())map.dispose()
    neutral.dispose();mist.value.dispose();fine.value.dispose();slopes.value.dispose();channels.value.dispose()
  }
  function dispose(){
    if(stopped)return
    stopped=true
    terminate()
    for(const e of entries){e.near?.dispose();e.coarse?.dispose();e.tex.dispose()}
    neutral.dispose();mist.value.dispose();fine.value.dispose();slopes.value.dispose();channels.value.dispose()
  }
  return {entries,schedule,request,unbind,dispose}
}

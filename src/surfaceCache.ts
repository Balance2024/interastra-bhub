import * as T from 'three'

// A double mapping keeps the planet mesh independent of streaming. A tiny
// index translates stable geographic keys to the current GPU layer and a
// blend weight. Missing and late pages leave the global fallback visible.
type Samples=Uint8Array|Uint16Array
type Page={key:number,samples?:Samples}
type Spec={
  name:string,cols:number,rows:number,capacity:number,side:number,
  format:'rgba'|'height',decode:()=>Worker
}
export function surfaceCache(spec:Spec){
  const {cols,rows,capacity,side,format}=spec
  const count=side*side*(format==='rgba'?4:1)
  const table=new Uint8Array(cols*rows*4)
  const index=new T.DataTexture(table,cols,rows)
  index.needsUpdate=true
  function bank(full=false){
    const depth=full?capacity:1,width=full?side:1
    const length=full?count*capacity:format==='rgba'?4:1
    const data=format==='rgba'?new Uint8Array(length):new Uint16Array(length)
    const texture=new T.DataArrayTexture(data,width,width,depth)
    if(format==='height'){
      texture.type=T.HalfFloatType
      texture.format=T.RedFormat
    }
    texture.minFilter=texture.magFilter=T.LinearFilter
    if(!full)texture.needsUpdate=true
    return {texture,data}
  }
  let atlas=bank(),worker:Worker|undefined,enabled=true
  const pages={value:index},map={value:atlas.texture}
  const layers=new Map<number,{slot:number,started:number}>()
  const pending=new Set<number>(),failed=new Set<number>(),decoded:Page[]=[]
  let lastUse=-Infinity
  function stop(replace=true){
    worker?.terminate()
    worker=undefined;pending.clear();decoded.length=0;layers.clear()
    table.fill(0);index.needsUpdate=true
    atlas.texture.dispose()
    if(replace){atlas=bank();map.value=atlas.texture}
  }
  function start(){
    if(worker||!enabled)return
    try{
      worker=spec.decode()
      worker.onerror=event=>{event.preventDefault();enabled=false;stop()}
      worker.onmessage=({data}:MessageEvent<Page>)=>decoded.push(data)
    }catch{enabled=false}
  }
  function service(now:number,wanted:number[]){
    lastUse=now
    start()
    if(!worker)return false
    // Cap workers' in-flight reads. Upload at most one layer on each frame,
    // reusing slots outside the view and leaving the index update atomic.
    const page=decoded.shift()
    if(page){
      const {key,samples}=page
      pending.delete(key)
      if(!samples||samples.length!==count){
        failed.add(key);console.warn('Using base '+spec.name)
      }else if(wanted.includes(key)){
        let slot=layers.size
        if(slot===capacity){
          for(const [id,old] of layers)if(!wanted.includes(id)){
            slot=old.slot;layers.delete(id)
            table[4*id]=table[4*id+1]=0;index.needsUpdate=true;break
          }
        }
        if(slot<capacity){
          if(atlas.data.length<count){
            atlas.texture.dispose();atlas=bank(true);map.value=atlas.texture
          }
          atlas.data.set(samples,slot*count)
          atlas.texture.addLayerUpdate(slot);atlas.texture.needsUpdate=true
          layers.set(key,{slot,started:now})
          table[4*key]=slot+1;table[4*key+1]=0;index.needsUpdate=true
        }
      }
    }
    for(const [id,{started}] of layers){
      const v=Math.round(255*T.MathUtils.smootherstep(now-started,0,480))
      if(table[4*id+1]!==v){table[4*id+1]=v;index.needsUpdate=true}
    }
    for(const key of wanted){
      if(pending.size>=3)break
      if(layers.has(key)||failed.has(key)||pending.has(key))continue
      worker.postMessage(key);pending.add(key)
    }
    return true
  }
  return {pages,map,service,idle(now:number){if(worker&&now-lastUse>18000)stop()},
    dispose(){enabled=false;stop(false);index.dispose()}}
}

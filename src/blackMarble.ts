import * as T from 'three'

// NASA Black Marble 2016. Virtual texels 86400 × 43200. Each populated
// patch has a two-sample gutter. Unlit space occupies only a page-table entry.
const width=3600,height=1800,side=1792
const stride=side*side,prefix=width*height*4
export function blackMarble(){
  const empty=new T.DataArrayTexture(new Uint8Array(1),1,1,1)
  empty.format=T.RedFormat;empty.needsUpdate=true
  const index=new T.DataTexture(new Uint8Array(4),1,1);index.needsUpdate=true
  const cityAtlas={value:empty},cityIndex={value:index},cityDetail={value:0}
  let job:Promise<void>|undefined,complete=0,next=0,layers=0,version=0
  async function obtain(run:number){
    const res=await fetch('/maps/blackmarble.gz')
    if(!res.ok||!res.body)throw Error('Night map unavailable')
    const reader=res.body.pipeThrough(new DecompressionStream('gzip')).getReader()
    const table=new Uint8Array(prefix)
    let offset=0,atlas:Uint8Array|undefined
    for(;;){
      const {done,value}=await reader.read()
      if(run!==version){await reader.cancel();return}
      if(done)break
      const count=Math.min(Math.max(0,prefix-offset),value.length)
      if(count)table.set(value.subarray(0,count),offset)
      if(!atlas&&offset+count>=prefix){
        let depth=0
        for(let i=2;i<table.length;i+=4)if(table[i]>depth)depth=table[i]
        if(depth<1||depth>96)throw Error('Night table unavailable')
        atlas=new Uint8Array(stride*depth)
      }
      if(count!==value.length)atlas!.set(value.subarray(count),offset+count-prefix)
      offset+=value.length
    }
    if(!atlas||offset!==atlas.length+table.length)throw Error('Incomplete night map')
    layers=atlas.length/stride
    const physical=new T.DataArrayTexture(atlas,side,side,layers)
    physical.format=T.RedFormat
    physical.minFilter=physical.magFilter=T.LinearFilter
    const pages=new T.DataTexture(table,width,height)
    pages.needsUpdate=true
    cityAtlas.value=physical;cityIndex.value=pages
    empty.dispose();index.dispose()
  }
  return {
    uniforms:{cityIndex,cityAtlas,cityDetail},
    start:()=>{job??=obtain(version).catch(()=>console.warn('Using low resolution night lights'))},
    stop(){
      version++;job=undefined
      complete=next=layers=cityDetail.value=0
      if(cityAtlas.value!==empty)cityAtlas.value.dispose()
      if(cityIndex.value!==index)cityIndex.value.dispose()
      cityAtlas.value=empty;cityIndex.value=index
      empty.needsUpdate=true;index.needsUpdate=true
    },
    update(){
      if(next<layers){
        // Amortise uploads. Wait for the last page before fading in detail.
        const last=Math.min(next+6,layers)
        while(next<last)cityAtlas.value.addLayerUpdate(next++)
        cityAtlas.value.needsUpdate=true
        if(next===layers)complete=performance.now()
      }
      if(complete&&cityDetail.value<1)cityDetail.value=T.MathUtils.smoothstep(performance.now()-complete,0,370)
    }
  }
}

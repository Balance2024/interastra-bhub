import {bake,chartWidth,type Inputs,type Raster,type Atlas} from './bake.ts'
import {resizeColor} from './resample.ts'
import {mapPixels} from '../packages/png.ts'
import {detail,gradients,volume} from './detail.ts'
import {drainage} from './drainage.ts'
import type {Parameters} from './parameters.ts'

export type Job={kind:'detail',drainage?:boolean}|{kind:'volume'}|{kind:'surface',params:Parameters,files:Inputs<ArrayBuffer>,width:number}
export type Reply={kind:'detail',map:Raster,slopes:Raster,channels?:Raster}|{kind:'volume',map:Raster}|{kind:'surface',atlas:Atlas,warning:boolean}|{kind:'failed'}

// Decode only this body's maps, inside a worker. The archive inspector has
// already checked the total pixel budget and every compressed stream.
async function pixels(file:ArrayBuffer,width:number,preserve:boolean,scalar:boolean){
  const image=await mapPixels(new Uint8Array(file),scalar)
  return scalar||preserve?image:resizeColor(image,width)
}
const send=(message:Reply,transfer:Transferable[])=>self.postMessage(message,{transfer})
self.onmessage=async (e:MessageEvent<Job>)=>{
  try{
    const job=e.data
    if(job.kind==='surface'){
      const {width,files,params}=job
      const inputs:Inputs<Raster>={}
      let warning=false
      for(const key of ['height','cloudMap','albedo','normal'] as const){
        const file=files[key]
        if(!file)continue
        if(key==='normal'&&file===files.albedo&&inputs.albedo){inputs.normal=inputs.albedo;continue}
        try{
          const retain=width>chartWidth&&(key==='albedo'||key==='normal')
          inputs[key]=await pixels(file,width,retain,key==='height'||key==='cloudMap')
        }catch{warning=true}
      }
      const atlas=bake(params,width,inputs)
      const transfer=[atlas.field,atlas.weather,atlas.albedo?.data,atlas.normal?.data,atlas.miniature]
        .filter((a):a is Uint8Array=>!!a).map(a=>a.buffer as ArrayBuffer)
      send({kind:'surface',atlas,warning},[...new Set(transfer)])
    }else if(job.kind==='detail'){
      const map=detail(),slopes=gradients(map)
      const channels=job.drainage?drainage(map):undefined
      const transfer=[map.data.buffer as ArrayBuffer,slopes.data.buffer as ArrayBuffer]
      if(channels)transfer.push(channels.data.buffer as ArrayBuffer)
      send({kind:'detail',map,slopes,channels},transfer)
    }else{
      const map=volume()
      send({kind:'volume',map},[map.data.buffer as ArrayBuffer])
    }
  }catch{send({kind:'failed'},[])}
}

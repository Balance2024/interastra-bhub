import {readFiles,readPackage,readPreview,type PackageData} from './archive.ts'
import {PackageError} from './limits.ts'

export type Request=Blob|Map<string,Blob>|{preview:Blob}
export type FlightData=Awaited<ReturnType<typeof readPreview>>
export type Inspection={data:PackageData}|{data:FlightData}|{errors:string[],warnings:string[]}

// One inspection per worker keeps cancellation immediate, including inside
// a native codec or schema pass. Storage remains with the catalogue.
self.onmessage=async({data}:MessageEvent<Request>)=>{
  try{
    if('preview' in data){
      const flight=await readPreview(data.preview)
      self.postMessage({data:flight},{transfer:[...flight.files.values()]})
    }else{
      const archive=await (data instanceof Map?readFiles(data):readPackage(data))
      self.postMessage({data:archive})
    }
  }catch(error){
    self.postMessage(error instanceof PackageError?{errors:error.errors,warnings:error.warnings}:
      {errors:['Could not read this world. Check the package and select it again.'],warnings:[]})
  }
}

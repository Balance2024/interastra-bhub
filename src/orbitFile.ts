import {orbitBytes} from './orbitHash.ts'

// Start the flight code and data together. The Solar System importer awaits
// this same request. Library and custom world routes never start it.
type Report=(loaded:number,total:number)=>void
let request:Promise<ArrayBuffer>|undefined
export function orbitFile(report?:Report){
  return request??=download(report)
}

async function download(report?:Report){
  const response=await fetch('/maps/orbits.bin')
  if(!response.ok)throw Error('ephemeris')
  if(!response.body||!report)return response.arrayBuffer()
  // This is the decoded size of the hashed file, even for compressed or
  // chunked HTTP responses. Fill one buffer for the existing orbital views.
  const bytes=new Uint8Array(orbitBytes)
  const reader=response.body.getReader()
  let offset=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if(offset+value.byteLength>bytes.length){
      await reader.cancel()
      throw Error('ephemeris')
    }
    bytes.set(value,offset)
    offset+=value.byteLength
    report(offset,bytes.length)
  }
  if(offset!==bytes.length)throw Error('ephemeris')
  return bytes.buffer
}

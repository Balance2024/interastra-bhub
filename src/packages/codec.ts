import {PackageError} from './limits.ts'

const table=Uint32Array.from({length:256},(_,i)=>{
  let n=i
  for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1
  return n
})
// ZIP entries and PNG chunks use the same CRC-32 polynomial.
export function crc32(bytes:Uint8Array){
  let n=0xffffffff
  for(let k=0;k<bytes.length;k++)n=table[(n^bytes[k])&255]^(n>>>8)
  return (n^0xffffffff)>>>0
}

// Feed small chunks to the native decoder. Cancel as soon as a chunk would
// exceed the caller's already bounded size, even if the file header lies.
// PNG scanlines are checked in place and never need a full decoded buffer.
export async function inflate(input:Blob|Uint8Array<ArrayBuffer>[],format:'deflate'|'deflate-raw',size:number,
  consume:(chunk:Uint8Array,offset:number)=>void){
  let part:Uint8Array<ArrayBuffer>|undefined
  let cursor=0,offset=0,written=0
  const source=new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(controller){
      // Even a tiny declared output can have a very large ZIP input. Only
      // read another window of that member when the decoder needs it.
      if(!part){
        if(input instanceof Blob){
          if(cursor===input.size){controller.close();return}
          part=new Uint8Array(await input.slice(cursor,cursor+262144).arrayBuffer())
          if(!part.length)throw new PackageError('Truncated ZIP member.')
          cursor+=part.length
        }else{
          if(cursor===input.length){controller.close();return}
          part=input[cursor++]
        }
      }
      const end=Math.min(part.length,offset+4096)
      controller.enqueue(part.subarray(offset,end))
      offset=end
      if(end===part.length){part=undefined;offset=0}
    }
  })
  let decoder:DecompressionStream
  try{decoder=new DecompressionStream(format)}
  catch{throw new PackageError('This browser needs native '+format+' support. Update the browser or use a procedural world packaged with world:pack.')}
  const reader=source.pipeThrough(decoder).getReader()
  try{
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      if(written+value.byteLength>size)throw new PackageError('Expanded data exceeds its declared size.')
      consume(value,written)
      written+=value.byteLength
    }
    if(written!==size)throw new PackageError('Expanded data is shorter than expected.')
  }catch(error){
    await reader.cancel().catch(()=>{})
    if(error instanceof PackageError)throw error
    throw new PackageError('Invalid compressed data or checksum.')
  }
}

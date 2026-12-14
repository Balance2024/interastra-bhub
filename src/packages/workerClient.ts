import type {PackageData} from './archive.ts'
import type {Inspection,Request,FlightData} from './worker.ts'
import {checkBudget,checkCount,checkPath,checkSize,limits,PackageError} from './limits.ts'

// Browsers include the chosen directory itself at the start of each path.
// Reject ambiguous selections before constructing a Map, which would
// otherwise silently retain only the last of two files with the same key.
export function directoryFiles(input:FileList|File[]){
  const files=new Map<string,Blob>()
  if(input.length>limits.entries*4)throw new PackageError('Choose a single world folder containing only its manifest and images.')
  let root:string|undefined,bytes=0
  for(const file of input){
    const parts=(file.webkitRelativePath??'').split('/')
    const folder=parts.shift()
    if(!folder||folder==='.'||folder==='..'||folder.includes('\\')||
       (root!==undefined&&folder!==root)||parts.at(-1)!==file.name){
      throw new PackageError('Choose one world folder using a browser that supports directory selection.')
    }
    root=folder
    if(file.name==='.DS_Store')continue
    const path=parts.join('/')
    checkPath(path)
    if(files.has(path))throw new PackageError('Duplicate file '+path+'.')
    checkCount(files.size+1)
    checkSize(path,file.size)
    bytes+=file.size
    checkBudget(bytes)
    files.set(path,file)
  }
  return files
}

export function inspectPackage(input:Blob|Map<string,Blob>,signal?:AbortSignal):Promise<PackageData>
export function inspectPackage(input:{preview:Blob},signal?:AbortSignal):Promise<FlightData>
export async function inspectPackage(input:Request,signal?:AbortSignal):Promise<PackageData|FlightData>{
  const abort=()=>new DOMException('World validation cancelled.','AbortError')
  if(signal?.aborted)throw abort()
  if(input instanceof Map)checkCount(input.size)
  else checkBudget('preview' in input?input.preview.size:input.size)
  return new Promise((resolve,reject)=>{
    let worker:Worker
    try{worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'})}
    catch{reject(new PackageError('World validation needs browser workers. Check browser permissions and restart the local game.'));return}
    function dispose(){
      signal?.removeEventListener('abort',cancel)
      worker.terminate()
    }
    function cancel(){dispose();reject(abort())}
    function failed(){dispose();reject(new PackageError('World validation stopped. Restart the local game and try again.'))}
    worker.onerror=e=>{e.preventDefault();failed()}
    worker.onmessageerror=failed
    worker.onmessage=({data}:MessageEvent<Inspection>)=>{
      dispose()
      if('data' in data)resolve(data.data)
      else reject(new PackageError(data.errors,data.warnings))
    }
    signal?.addEventListener('abort',cancel,{once:true})
    try{worker.postMessage(input)}catch{failed()}
  })
}

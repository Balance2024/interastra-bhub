import type {World} from '../universe/schema.ts'
import {assetPaths,validateWorld} from '../universe/validate.ts'
import {crc32} from './codec.ts'
import {checkBudget,checkCount,checkPath,checkSize,limits,PackageError} from './limits.ts'
import {checkPNG} from './png.ts'
import {encodeZip,entryBytes,openZip,storedBytes,type Entry} from './zip.ts'

export type PackageData={
  world:World
  warnings:string[]
  files:Map<string,Blob>
  digest:string
  packed:Blob
}

// JSON.parse silently replaces an earlier property when a name repeats.
// Scan only the string boundaries, depth and keys, leaving the JSON grammar
// to the platform. Decode escaped keys too, so "\u0069d" duplicates "id".
function checkStructure(text:string){
  const stack:{keys:Set<string>,fields:number}[]=[]
  let items=0
  for(let i=0;i<text.length;i++){
    const ch=text[i]
    if(ch==='"'){
      const start=i
      for(i++;i<text.length&&text[i]!=='"';i++)if(text[i]==='\\')i++
      let end=i+1
      while(end<text.length&&/\s/.test(text[end]))end++
      if(text[end]!==':'||!stack.length)continue
      const {keys}=stack.at(-1)!,key=JSON.parse(text.slice(start,i+1))
      if(keys.has(key))throw new PackageError('manifest.json contains a duplicate property "'+key+'" near character '+(start+1)+'.')
      if(key==='__proto__'||key==='constructor'||key==='prototype')throw new PackageError('Reserved property name in manifest.json.')
      if(!/^[a-zA-Z][a-zA-Z0-9]{0,63}$/.test(key))throw new PackageError('Invalid field name in manifest.json near character '+(start+1)+'. Check the field spelling.')
      keys.add(key)
    }else if(ch==='{'||ch==='['){
      if(stack.length>=24)throw new PackageError('manifest.json exceeds 24 levels of nesting.')
      stack.push({keys:new Set(),fields:1})
      items++
    }else if(ch==='}'||ch===']')stack.pop()
    else if(ch===','){
      // Even a 512 KiB document can hold a great many tiny malformed bodies.
      // Stop here before the schema can allocate a diagnostic for each field.
      if(stack.length&&++stack.at(-1)!.fields>128)throw new PackageError('Too many values in one array or object in manifest.json.')
      items++
    }
    if(items>32768)throw new PackageError('Too many values in manifest.json. Simplify the system.')
  }
}

function parseManifest(bytes:Uint8Array):unknown{
  try{
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
    checkStructure(text)
    return JSON.parse(text,(_key,value)=>{
      if(typeof value==='number'&&!Number.isFinite(value))throw new PackageError('Non-finite number in manifest.json.')
      if(typeof value==='string'&&/[\ud800-\udfff]/u.test(value))throw new PackageError('Invalid Unicode in manifest.json.')
      return value
    })
  }catch(error){
    if(error instanceof PackageError)throw error
    const at=error instanceof Error&&error.message.match(/position \d+/)?.[0]
    throw new PackageError('Expected UTF-8 JSON in manifest.json'+(at?' at '+at:'')+'. Check quotes, commas and braces.')
  }
}
async function hash(bytes:Uint8Array<ArrayBuffer>){
  if(!globalThis.crypto?.subtle)throw new PackageError('World checksums require Web Crypto. Open the game on localhost or HTTPS.')
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
}

type TakeFile=(path:string,bytes:Uint8Array<ArrayBuffer>,type:string,crc:number)=>void

// The catalogue and a flight use exactly the same validation and content ID.
// Their private snapshots have different lifetimes and storage needs.
async function validateEntries(entries:Entry[],take:TakeFile){
  const pending=new Map<string,Entry>()
  let total=22
  for(const entry of entries){
    const {path,size}=entry
    checkPath(path)
    checkSize(path,size)
    total+=storedBytes(path,size)
    checkBudget(total)
    pending.set(path,entry)
  }
  const manifest=pending.get('manifest.json')
  if(!manifest)throw new PackageError('Missing manifest.json. Choose the world folder itself or its .interastra file.')
  const digests=new Map<string,string>()
  async function read(entry:Entry,type:string,warnings:string[]=[]){
    const {path,size}=entry
    let bytes:Uint8Array<ArrayBuffer>
    try{bytes=await entryBytes(entry)}
    catch(error){
      const issue=error instanceof PackageError?error.message:'Could not read the complete file. Check it is available and unchanged.'
      throw new PackageError(path+' · '+issue,warnings)
    }
    const crc=crc32(bytes)
    if(bytes.byteLength!==size||entry.crc!==undefined&&entry.crc!==crc)throw new PackageError(path+' · ZIP checksum or length failed.',warnings)
    take(path,bytes,type,crc)
    digests.set(path,await hash(bytes))
    return bytes
  }
  const raw=parseManifest(await read(manifest,'application/json'))
  const {world,warnings,errors}=validateWorld(raw)
  if(!world||errors.length)throw new PackageError(errors.length?errors:'Invalid world definition.',warnings)
  pending.delete('manifest.json')
  const used=new Map<string,Set<string>>()
  for(const {path,role} of assetPaths(world)){
    checkPath(path)
    if(!pending.has(path))throw new PackageError('Missing '+role+' image '+path+'. Include it inside the world folder.',warnings)
    if(!used.has(path))used.set(path,new Set())
    used.get(path)!.add(role)
  }
  for(const path of pending.keys()){
    if(!used.has(path))throw new PackageError('Unused file '+path+'. Reference it in manifest.json or remove it before packaging.',warnings)
  }
  let remaining=limits.pixels
  for(const path of [...pending.keys()].sort()){
    const roles=used.get(path)!
    const bytes=await read(pending.get(path)!,'image/png',warnings)
    try{
      remaining-=await checkPNG(bytes,roles.size>1||!roles.has('preview'),roles.has('preview'),remaining)
    }catch(error){
      throw new PackageError(path+' · '+(error instanceof Error?error.message:'Unreadable image.'),warnings)
    }
  }
  const list=[...digests.keys()].sort().map(path=>[path,digests.get(path)])
  const digest=await hash(new TextEncoder().encode(JSON.stringify(list)))
  return {world,warnings,digest}
}

async function inspect(entries:Entry[]):Promise<PackageData>{
  const files=new Map<string,Blob>(),checksums=new Map<string,number>()
  const checked=await validateEntries(entries,(path,bytes,type,crc)=>{
    // Lock in one snapshot for review, install and re-export, even if the
    // author subsequently edits a file in the source folder.
    files.set(path,new Blob([bytes],{type}))
    checksums.set(path,crc)
  })
  return {...checked,files,packed:encodeZip(files,checksums)}
}

// A running flight needs only the original, still-compressed map bytes.
// Move them out of the inspector once. A surface worker may be terminated
// at any moment, even after WebKit revokes the old document's blob URLs.
export async function readPreview(file:Blob){
  const files=new Map<string,ArrayBuffer>()
  const checked=await validateEntries(await openZip(file),(path,bytes,type)=>{
    if(type==='image/png')files.set(path,bytes.buffer)
  })
  const {preview}=checked.world
  if(preview&&!assetPaths(checked.world).some(a=>a.path===preview&&a.role!=='preview'))files.delete(preview)
  return {...checked,files}
}

export async function readPackage(file:Blob){
  return inspect(await openZip(file))
}
export async function readFiles(files:Map<string,Blob>){
  checkCount(files.size)
  return inspect(Array.from(files,([path,file])=>({path,file,size:file.size})))
}
export async function packFiles(files:Map<string,Blob>){
  return (await readFiles(files)).packed
}

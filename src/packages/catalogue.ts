import type {PackageData} from './archive.ts'
import type {World} from '../universe/schema.ts'
import {checkBudget,PackageError} from './limits.ts'

export type WorldSummary=Pick<World,'id'|'name'|'version'|'format'|'description'|'license'|'creator'|'classification'>&{
  digest:string,bytes:number,bodyCount:number,installedAt:number,damaged?:false
}
export type LibraryItem=WorldSummary|{damaged:true,id:string,name:string,digest:string|null}
const contentId=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const supportedKey=(s:unknown):s is string=>typeof s==='string'&&s!=='sol'&&/^[a-z][a-z0-9-]{0,39}$/.test(s)

// A bad cached label must not hide the rest of the library. This guard
// covers only the list. Opening or repairing a package always reruns the
// worker over the actual archive, including every asset and the digest.
function readable(value:unknown):LibraryItem|undefined{
  if(!value||typeof value!=='object')return
  const row=value as WorldSummary
  const {id,digest}=row
  if(!supportedKey(id))return
  const label=(s:unknown,max:number)=>typeof s==='string'&&!!s.trim()&&s.length<=max
  if(contentId(digest)&&row.format===1&&!row.damaged&&label(row.name,64)&&label(row.creator,200)&&
     label(row.version,20)&&['scientific','speculative','fictional'].includes(row.classification))return row
  return {id,name:id,digest:contentId(digest)?digest:null,damaged:true}
}

const summaries='summaries',archives='archives'
const storageError=(problem:unknown)=>{
  if(problem instanceof PackageError)return problem
  if(problem instanceof DOMException&&problem.name==='QuotaExceededError'){
    return new PackageError('Not enough browser storage. Free space or remove an unused world and try again. Your existing worlds are unchanged.')
  }
  return new PackageError('The local world library is unavailable. Check browser storage permissions and free space, then try again.')
}

function openLibrary():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    let request:IDBOpenDBRequest,blocked=false
    try{request=indexedDB.open('interastra-worlds',1)}
    catch(error){reject(storageError(error));return}
    request.onblocked=()=>{
      blocked=true
      reject(new PackageError('Close other Interastra tabs and reopen the world library.'))
    }
    request.onerror=()=>reject(storageError(request.error))
    request.onupgradeneeded=()=>{
      request.result.createObjectStore(summaries,{keyPath:'id'})
      request.result.createObjectStore(archives)
    }
    request.onsuccess=()=>{
      const db=request.result
      if(blocked){db.close();return}
      db.onversionchange=()=>db.close()
      resolve(db)
    }
  })
}

// Resolve only on commit. A quota failure must roll back the summary and
// payload together, preserving any earlier version of the same system.
async function transaction<T>(stores:string[],mode:IDBTransactionMode,
    run:(tx:IDBTransaction,done:(value:T)=>void,fail:(error:unknown)=>void)=>void):Promise<T>{
  const db=await openLibrary()
  try{
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction(stores,mode)
      let result:T,problem:unknown
      const fail=(error:unknown)=>{problem=error;tx.abort()}
      tx.onerror=event=>{problem??=(event.target as IDBRequest).error}
      tx.onabort=()=>reject(storageError(problem??tx.error))
      tx.oncomplete=()=>resolve(result)
      try{run(tx,value=>{result=value},fail)}catch(error){fail(error)}
    })
  }catch(error){throw storageError(error)}
  finally{db.close()}
}

export function listWorlds():Promise<{items:LibraryItem[],unreadable:number}>{
  return transaction([summaries],'readonly',(tx,done)=>{
    const request=tx.objectStore(summaries).getAll()
    request.onsuccess=()=>{
      const items=request.result.map(readable).filter(item=>item!==undefined)
      done({items,unreadable:request.result.length-items.length})
    }
  })
}
export function getWorld(id:string):Promise<Blob|undefined>{
  return transaction([archives],'readonly',(tx,done)=>{
    const request=tx.objectStore(archives).get(id)
    request.onsuccess=()=>{
      const bytes:unknown=request.result
      done(bytes instanceof ArrayBuffer||bytes instanceof Blob?new Blob([bytes],{type:'application/octet-stream'}):undefined)
    }
  })
}

// Matching index entries alone cannot establish that an installation is
// intact. Every payload written by installWorld is the same canonical ZIP
// the inspector constructs. Compare that snapshot a small window at a time
// rather than inflating all the PNGs twice or buffering two entire archives.
export async function sameArchive(stored:Blob|undefined,expected:Blob,signal:AbortSignal){
  if(!stored||stored.size!==expected.size)return false
  checkBudget(expected.size)
  const windowSize=256*1024
  for(let offset=0;offset<expected.size;offset+=windowSize){
    signal.throwIfAborted()
    const end=offset+windowSize
    const [a,b]=await Promise.all([stored.slice(offset,end).arrayBuffer(),expected.slice(offset,end).arrayBuffer()])
    const left=new Uint8Array(a),right=new Uint8Array(b)
    if(left.length!==right.length)return false
    for(let i=0;i<left.length;i++)if(left[i]!==right[i])return false
  }
  return true
}

// Compare and write in the same readwrite transaction. A second settings
// tab cannot supersede a package the pilot has not reviewed. Recovery of an
// older version is possible by explicitly replacing the displayed digest.
// undefined means a new ID. null means a previously reviewed damaged
// entry without a readable digest. Neither can overwrite a normal entry.
function change(id:string,expected:string|null|undefined,next?:{summary:WorldSummary,packed:ArrayBuffer}){
  return transaction<void>([summaries,archives],'readwrite',(tx,done,fail)=>{
    const index=tx.objectStore(summaries),payloads=tx.objectStore(archives)
    const request=index.get(id)
    request.onsuccess=()=>{
      const current=readable(request.result)
      if(current?.digest!==expected||(!current&&request.result!==undefined)){
        fail(new PackageError(expected===undefined?'This world ID is already installed. Review the installed version before replacing it.':
          'The installed world has changed. Refresh the library and review it again.'))
        return
      }
      try{
        if(next){
          index.put(next.summary)
          payloads.put(next.packed,id)
        }else{
          index.delete(id)
          payloads.delete(id)
        }
        done()
      }catch(error){fail(error)}
    }
  })
}

// Persist the validated bytes, leaving image decoding, save keys and flight
// state out of the transaction. A worker-created Blob can stall a WebKit
// private store, whereas an ArrayBuffer works in both browser engines.
export async function installWorld(data:PackageData,replaceDigest?:string|null):Promise<WorldSummary>{
  const {world,packed,digest}=data
  const {id,name,version,format,description,license,creator,classification}=world
  if(!supportedKey(id)||format!==1||!packed.size||!contentId(digest)){
    throw new PackageError('Validate the world before installation. The built-in Solar System cannot be replaced.')
  }
  checkBudget(packed.size)
  const summary={id,name,version,format,description,license,creator,classification,digest,
    bytes:packed.size,bodyCount:world.bodies.length,installedAt:Date.now()}
  await change(id,replaceDigest,{summary,packed:await packed.arrayBuffer()})
  return summary
}
export async function removeWorld(id:string,digest:string|null):Promise<void>{
  if(!supportedKey(id)||digest!==null&&!contentId(digest))throw new PackageError('Choose an installed world to remove.')
  await change(id,digest)
}

import {checkBudget,checkCount,checkPath,checkSize,limits,PackageError} from './limits.ts'
import {inflate} from './codec.ts'

const local=0x04034b50,central=0x02014b50,end=0x06054b50
const localSize=30,centralSize=46,endSize=22
const bad=()=>new PackageError('Damaged ZIP directory or file header. Repack the source folder with world:pack.')
const unsupported=()=>new PackageError('Unsupported ZIP layout. Use world:pack to create a single-volume archive without extras, encryption or comments.')
export type Entry={path:string,file:Blob,size:number,crc?:number,deflated?:boolean}
type RecordInfo={
  path:string,crc:number,size:number,length:number,start:number,
  version:number,flags:number,method:number,stamp:number
}

export function storedBytes(path:string,size:number){
  return localSize+centralSize+2*path.length+size
}
function pathOf(data:DataView,offset:number,count:number){
  if(!count||count>limits.path||offset+count>data.byteLength)throw bad()
  const name=String.fromCharCode(...new Uint8Array(data.buffer,data.byteOffset+offset,count))
  checkPath(name)
  return name
}
function records(data:DataView,count:number,offset:number){
  const files:RecordInfo[]=[],seen=new Set<string>()
  let pos=0,total=endSize
  for(let i=0;i<count;i++){
    if(pos+centralSize>data.byteLength||data.getUint32(pos,true)!==central)throw bad()
    const version=data.getUint16(pos+6,true),flags=data.getUint16(pos+8,true),method=data.getUint16(pos+10,true)
    const stamp=data.getUint32(pos+12,true),crc=data.getUint32(pos+16,true)
    const length=data.getUint32(pos+20,true),size=data.getUint32(pos+24,true)
    const n=data.getUint16(pos+28,true),extra=data.getUint16(pos+30,true),comment=data.getUint16(pos+32,true)
    const disk=data.getUint16(pos+34,true),attributes=data.getUint32(pos+38,true),start=data.getUint32(pos+42,true)
    // Only regular files. Reject directories, links, devices and ZIP64.
    const mode=(attributes>>>16)&0xf000
    if((mode&&mode!==0x8000)||(attributes&0x458)||disk||extra||comment||
       version<(method===8?20:10)||version>20||(method!==0&&method!==8)||(flags&~(method===8?0x806:0x800)))throw unsupported()
    const path=pathOf(data,pos+centralSize,n)
    if(seen.has(path))throw new PackageError('Duplicate ZIP entry for '+path+'.')
    seen.add(path)
    checkSize(path,size)
    if(!length||start+localSize+n+length>offset||(method===0&&length!==size))throw bad()
    total+=storedBytes(path,size)
    checkBudget(total)
    files.push({path,crc,size,length,start,version,flags,method,stamp})
    pos+=centralSize+n
  }
  if(pos!==data.byteLength)throw bad()
  return files.sort((a,b)=>a.start-b.start)
}

// No extraction to disk. Reject overlaps, gaps and conflicting local and
// central names or sizes before expanding even the first member.
export async function openZip(file:Blob):Promise<Entry[]>{
  checkBudget(file.size)
  if(file.size<endSize)throw bad()
  const footer=new DataView(await file.slice(-endSize).arrayBuffer())
  if(footer.getUint32(0,true)!==end)throw new PackageError('Expected a .interastra ZIP package. Choose the file created by world:pack.')
  const count=footer.getUint16(10,true),size=footer.getUint32(12,true),offset=footer.getUint32(16,true)
  if(footer.getUint32(4,true)||footer.getUint16(20,true)||count!==footer.getUint16(8,true))throw unsupported()
  checkCount(count)
  if(count===0||size>count*(centralSize+limits.path)||offset+size+endSize!==file.size)throw bad()
  const directory=new DataView(await file.slice(offset,offset+size).arrayBuffer())
  const entries:Entry[]=[]
  let next=0
  for(const item of records(directory,count,offset)){
    const {path,version,flags,method,stamp,crc,size,start,length}=item
    if(next!==start)throw bad()
    const body=start+localSize+path.length
    const header=new DataView(await file.slice(start,body).arrayBuffer())
    if(header.getUint32(0,true)!==local||header.getUint16(4,true)!==version||
       header.getUint16(6,true)!==flags||header.getUint16(8,true)!==method||
       header.getUint32(10,true)!==stamp||header.getUint32(14,true)!==crc||
       header.getUint32(18,true)!==length||header.getUint32(22,true)!==size||
       header.getUint16(28,true)||pathOf(header,localSize,header.getUint16(26,true))!==path)throw bad()
    next=body+length
    entries.push({path,file:file.slice(body,next),size,crc,deflated:method===8})
  }
  if(next!==offset)throw bad()
  return entries
}

export async function entryBytes(entry:Entry){
  if(!entry.deflated)return new Uint8Array(await entry.file.arrayBuffer())
  const expanded=new Uint8Array(entry.size)
  await inflate(entry.file,'deflate-raw',entry.size,(chunk,offset)=>expanded.set(chunk,offset))
  return expanded
}

// Sorted names, ASCII paths, DOS epoch and stored members give stable
// archives independent of the filesystem, OS permissions or local clock.
export function encodeZip(files:Map<string,Blob>,checksums:Map<string,number>){
  const localParts:BlobPart[]=[],directory:BlobPart[]=[]
  let pos=0,dirSize=0
  for(const path of [...files.keys()].sort()){
    const name=new TextEncoder().encode(path),file=files.get(path)!
    const head=new DataView(new ArrayBuffer(localSize+name.length))
    head.setUint32(0,local,true)
    head.setUint16(4,20,true)
    head.setUint16(12,0x21,true)
    head.setUint32(14,checksums.get(path)!,true)
    head.setUint32(18,file.size,true)
    head.setUint32(22,file.size,true)
    head.setUint16(26,name.length,true)
    new Uint8Array(head.buffer,localSize).set(name)
    localParts.push(head.buffer,file)
    const record=new DataView(new ArrayBuffer(centralSize+name.length))
    record.setUint32(0,central,true)
    record.setUint16(4,20,true)
    new Uint8Array(record.buffer,6,26).set(new Uint8Array(head.buffer,4,26))
    record.setUint32(42,pos,true)
    new Uint8Array(record.buffer,centralSize).set(name)
    directory.push(record.buffer)
    pos+=head.byteLength+file.size
    dirSize+=record.byteLength
  }
  const footer=new DataView(new ArrayBuffer(endSize))
  footer.setUint32(0,end,true)
  footer.setUint16(8,files.size,true)
  footer.setUint16(10,files.size,true)
  footer.setUint32(12,dirSize,true)
  footer.setUint32(16,pos,true)
  checkBudget(pos+dirSize+endSize)
  return new Blob([...localParts,...directory,footer.buffer],{type:'application/octet-stream'})
}

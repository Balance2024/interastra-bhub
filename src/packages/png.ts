import {crc32,inflate} from './codec.ts'
import {limits,PackageError} from './limits.ts'

const signature=[137,80,78,71,13,10,26,10]
const components=new Map([[0,1],[2,3],[4,2],[6,4]])
function invalid(detail='Invalid PNG chunk order or length.'):never{throw new PackageError(detail)}

// Keep the input to the preview decoder and the surface worker bounded.
// No profiles, text blocks, animation frames or decoder-specific extensions.
// Harmless fixed-size chunks common in exported screenshots are allowed.
function ancillary(kind:string,chunk:DataView,type:number){
  const n=chunk.byteLength,gray=type===0||type===4
  switch(kind){
    case 'sRGB':if(n===1&&chunk.getUint8(0)<=3)return;break
    case 'gAMA':if(n===4&&chunk.getUint32(0)>0&&chunk.getUint32(0)<=0x7fffffff)return;break
    case 'cHRM':
      if(n!==32)break
      for(let i=0;i<n;i+=8)if(chunk.getUint32(i)+chunk.getUint32(i+4)>100001)invalid('Invalid PNG chromaticity.')
      return
    case 'sBIT':
      if(n===components.get(type)&&new Uint8Array(chunk.buffer,chunk.byteOffset,n).every(v=>v>=1&&v<=8))return
      break
    case 'tRNS':
    case 'bKGD':
      if(kind==='tRNS'&&type>=4)break
      if(n!==(gray?2:6))break
      for(let i=0;i<n;i+=2)if(chunk.getUint16(i)>255)invalid()
      return
    case 'pHYs':
      if(n===9&&chunk.getUint32(0)<=0x7fffffff&&chunk.getUint32(4)<=0x7fffffff&&chunk.getUint8(8)<=1)return
      break
    case 'tIME':
      if(n===7&&chunk.getUint8(2)>=1&&chunk.getUint8(2)<=12&&chunk.getUint8(3)>=1&&
        chunk.getUint8(3)<=31&&chunk.getUint8(4)<24&&chunk.getUint8(5)<60&&chunk.getUint8(6)<=60)return
      break
    default:invalid('Unsupported PNG chunk. Export a flat 8-bit image without a palette, text, EXIF or embedded profile.')
  }
  invalid('Invalid PNG metadata.')
}

function chunksOf(bytes:Uint8Array<ArrayBuffer>,map:boolean,preview:boolean,budget:number){
  if(bytes.length<57||signature.some((v,i)=>v!==bytes[i]))invalid('Expected a PNG image.')
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const idat:Uint8Array<ArrayBuffer>[]=[],seen=new Set<string>()
  let offset=8,chunks=0,w=0,h=0,type=0,finished=false,afterData=false
  while(offset<data.byteLength){
    if(++chunks>limits.chunks)invalid('Too many PNG chunks. Export a simpler image.')
    if(offset+12>data.byteLength)invalid()
    const n=data.getUint32(offset),body=offset+8,end=body+n
    if(end+4>data.byteLength)invalid('Truncated PNG.')
    const kind=String.fromCharCode(...bytes.subarray(offset+4,body))
    if(crc32(bytes.subarray(offset+4,end))!==data.getUint32(end))invalid('PNG checksum failed.')
    if((chunks===1)!==(kind==='IHDR')||(kind!=='IDAT'&&seen.has(kind)))invalid()
    seen.add(kind)
    if(kind==='IHDR'){
      if(n!==13)invalid()
      w=data.getUint32(body);h=data.getUint32(body+4)
      if(!w||!h||w>4096||h>2048||(preview&&w>2048))invalid('PNG dimensions exceed the limit or are zero. Maps allow 4096 × 2048 and previews 2048 × 2048.')
      if(map&&w!==2*h)invalid('Planetary maps need a 2:1 equirectangular PNG.')
      if(w*h>budget)invalid('Combined images exceed 33,554,432 pixels. Reduce the resolution or number of textures.')
      type=data.getUint8(body+9)
      if(data.getUint8(body+8)!==8||!components.has(type)||data.getUint8(body+10)||data.getUint8(body+11)||data.getUint8(body+12)){
        invalid('Use non-interlaced 8-bit grayscale or RGB PNG, with or without alpha.')
      }
    }else if(kind==='IDAT'){
      if(afterData)invalid()
      if(n)idat.push(bytes.subarray(body,end))
    }else if(kind==='IEND'){
      if(!idat.length||n||end+4!==data.byteLength)invalid()
      finished=true
    }else{
      if(seen.has('IDAT')){
        if(kind!=='tIME')invalid()
        afterData=true
      }
      ancillary(kind,new DataView(data.buffer,data.byteOffset+body,n),type)
    }
    offset=end+4
  }
  if(!finished)invalid('Missing PNG end marker.')
  const channels=components.get(type)!
  return {w,h,channels,idat,stride:1+w*channels}
}

export async function checkPNG(bytes:Uint8Array<ArrayBuffer>,map:boolean,preview:boolean,budget:number){
  const {w,h,stride,idat}=chunksOf(bytes,map,preview,budget)
  await inflate(idat,'deflate',stride*h,(chunk,pos)=>{
    for(let k=(stride-pos%stride)%stride;k<chunk.length;k+=stride){
      if(chunk[k]>4)invalid('Invalid PNG scanline filter.')
    }
  })
  return w*h
}

// Terrain bytes are numbers, including those underneath transparent pixels.
// Read the validated 8-bit subset directly. Avoid colour conversion, alpha
// premultiplication and fetches of transient blob URLs during worker exit.
// Only two scanlines are needed in addition to the requested output.
export async function mapPixels(bytes:Uint8Array<ArrayBuffer>,scalar:boolean){
  const {w,h,channels,idat,stride}=chunksOf(bytes,true,false,limits.pixels)
  const data=new Uint8Array(w*h*(scalar?1:4))
  let row=new Uint8Array(stride),above=new Uint8Array(stride)
  let used=0,y=h
  function unpack(){
    const filter=row[0]
    if(filter>4)invalid('Invalid PNG scanline filter.')
    if(filter!==0)for(let k=1;k<stride;k++){
      const a=k>channels?row[k-channels]:0,b=above[k]
      if(filter===1)row[k]+=a
      else if(filter===2)row[k]+=b
      else if(filter===3)row[k]+=(a+b)>>1
      else{
        // Paeth predicts a+b-c and selects the closest neighbour, with
        // ties resolved in the order left, above, upper left.
        const c=k>channels?above[k-channels]:0
        const da=Math.abs(b-c),db=Math.abs(a-c),dc=Math.abs(a+b-2*c)
        row[k]+=da<=db&&da<=dc?a:db<=dc?b:c
      }
    }
    // The renderer uses increasing latitude, so store the north row last.
    let dst=--y*w*(scalar?1:4)
    for(let k=1;k<stride;k+=channels){
      data[dst++]=row[k]
      if(!scalar){
        data[dst++]=row[channels<3?k:k+1]
        data[dst++]=row[channels<3?k:k+2]
        data[dst++]=255
      }
    }
    const old=above
    above=row;row=old;used=0
  }
  await inflate(idat,'deflate',stride*h,chunk=>{
    for(let i=0;i<chunk.length;){
      const n=Math.min(chunk.length-i,stride-used)
      row.set(chunk.subarray(i,i+n),used)
      used+=n;i+=n
      if(used===stride)unpack()
    }
  })
  return {width:w,data,redOnly:scalar?true as const:undefined}
}

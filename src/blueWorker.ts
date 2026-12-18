import './balance-hub-worker-paths.ts'
// Blue Marble tiles are stored north to south, including a 12-pixel
// overlap. Decode entirely on this worker and transfer the RGBA buffer.
const side=1104
const canvas=new OffscreenCanvas(side,side)
const painter=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
self.onmessage=async({data:key})=>{
  if(!Number.isInteger(key)||key<0||key>=3200)return
  try{
    if(!painter)throw Error('OffscreenCanvas is unavailable')
    const res=await fetch('/maps/blue/'+key+'.jpg')
    if(!res.ok)throw Error('Surface tile unavailable')
    const bitmap=await createImageBitmap(await res.blob())
    if(bitmap.width!==side||bitmap.height!==side)throw Error('Incomplete surface')
    painter.drawImage(bitmap,0,0)
    bitmap.close()
    const pixels=painter.getImageData(0,0,side,side).data
    const samples=new Uint8Array(pixels.buffer)
    self.postMessage({key,samples},{transfer:[samples.buffer]})
  }catch{self.postMessage({key})}
}

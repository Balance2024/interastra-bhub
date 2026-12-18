import './balance-hub-worker-paths.ts'
import {decode,cols,rows} from './reliefGrid.ts'

// Runs on an independent local thread. Only GPU-ready data crosses back.
let dir='relief'
self.onmessage=async({data:key})=>{
  if(key==='relief'||key==='mercury-relief'||key==='mars-relief'){dir=key;return}
  if(!Number.isInteger(key)||key<0||key>=cols*rows)return
  try{
    const res=await fetch('/maps/'+dir+'/'+key+'.gz')
    if(!res.ok||!res.body)throw Error('Missing elevation page')
    const stream=res.body.pipeThrough(new DecompressionStream('gzip'))
    const samples=decode(new Uint8Array(await new Response(stream).arrayBuffer()))
    self.postMessage({key,samples},{transfer:[samples.buffer]})
  }catch{self.postMessage({key})}
}

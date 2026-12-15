import {preview} from 'vite'
import {execFile} from 'node:child_process'
import {access,readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {root,outDir,compile} from './build.mjs'

const port=4681,host='127.0.0.1'
const url='http://'+host+':'+port+'/moon-rally/'
const entry=resolve(outDir,'moon-rally/index.html')
if(!await access(entry).then(()=>true,()=>false)||process.argv.includes('--build'))await compile()
let service
try{
  const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(1500)})
  if(response.status!==200||await response.text()!==await readFile(entry,'utf8'))throw new Error('Another application is using '+url)
}catch(e){
  if(e.cause?.code!=='ECONNREFUSED')throw e
  service=await preview({root,appType:'mpa',configFile:false,publicDir:false,
    build:{outDir},preview:{host,port,strictPort:true,open:false}})
}
console.log('Moon Rally     '+url)
if(service)console.log('Keep this window open while driving. Press Control-C to stop.')
if(process.platform==='darwin'&&!process.argv.includes('--server-only'))execFile('/usr/bin/open',[url],err=>{if(err)console.log('Open '+url+' in a browser.')})

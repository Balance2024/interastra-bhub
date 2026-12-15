// Serve a built copy on this Mac. The control page only exposes the phone
// copy after a deliberate click. Neither listener here binds to a LAN.
import {access,readFile} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {preview} from 'vite'

process.chdir(fileURLToPath(new URL('../../',import.meta.url)))
const test=process.argv.includes('--test-local')
const port=test?4641:4631
const home='http://127.0.0.1:'+port+'/saturn-run/'
const phone='http://127.0.0.1:'+(port+3)+'/'
const serverOnly=process.argv.includes('--server-only')||test
try{await access('dist/saturn-run/index.html')}
catch{
  console.log('Building the local game…')
  await promisify(execFile)('npm',['run','build'])
}
const built=await readFile('dist/saturn-run/index.html','utf8')
async function running(url,title){
  let res
  try{res=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(1500)})}
  catch(err){
    if(err.cause?.code==='ECONNREFUSED')return false
    throw err
  }
  const document=await res.text()
  if(res.status!==200||!document.includes('<title>Saturn Run · '+title+'</title>'))
    throw Error('Another app is using '+url)
  if(url===home&&document!==built)console.warn('An older Saturn Run is open. Close that preview to use the latest build.')
  return true
}
let desktop
if(!await running(home,'Interastra')){
  desktop=await preview({preview:{host:'127.0.0.1',port,strictPort:true,open:false}})
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{
    desktop.httpServer.close()
    desktop.httpServer.closeAllConnections()
  })
}
let controls=false
try{
  controls=await running(phone,'Phone preview')
  if(!controls)await import('./phone.mjs')
}catch(err){console.warn('Phone controls unavailable.',err.message)}
console.log('Play on this Mac   '+home)
if(controls)console.log('Phone preview controls on this Mac   '+phone)
if(desktop||!controls)console.log('Keep this window open while flying. Press Control-C here to stop.')
if(!serverOnly&&process.platform==='darwin'){
  const url=process.argv.includes('--phone')?phone:home
  execFile('/usr/bin/open',[url],error=>{if(error)console.warn('Open '+url+' in a browser.')})
}

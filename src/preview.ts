import {inspectPackage} from './packages/workerClient.ts'
import {getWorld} from './packages/catalogue.ts'
import {preparePreview} from './universe/session.ts'

// A preview is always a new document. A query string can name an installed
// revision or the single CLI snapshot. It cannot specify a destination,
// coordinates, ship state, speed, clock value or resource URL.
export async function launchPreview(query:URLSearchParams,signal:AbortSignal){
  const direct=query.has('development')
  const digest=query.get(direct?'development':'content')??''
  const id=query.get('preview')
  if(!/^[a-f0-9]{64}$/.test(digest)||direct&&id!==null||
    !direct&&(!id||id==='sol'||!/^[a-z][a-z0-9-]{0,39}$/.test(id)))throw Error('Invalid preview link. Select a world from the local library.')
  let file:Blob|undefined
  if(direct){
    const response=await fetch('/development/'+digest+'.interastra',{signal,redirect:'error',cache:'no-store'})
    if(!response.ok)throw Error('This preview server no longer has that package. Run world:preview with the original file.')
    file=await response.blob()
  }else file=await getWorld(id!)
  if(!file)throw Error('The world “'+id+'” is missing. Reinstall the matching package in Worlds to resume this flight.')
  const data=await inspectPackage({preview:file},signal)
  if(data.digest!==digest||id!==null&&id!==data.world.id)
    throw Error('This preview needs the original package revision. Reinstall it, or open the new revision separately from Worlds.')
  const {world,files}=data
  preparePreview({world,files,digest,channel:direct?'cli':'library'})
  document.title='Development · '+world.name+' — Interastra'
  document.body.classList.add('development')
  const tag=document.getElementById('session')!
  tag.textContent='Preview  /  '+world.name
  tag.title='Isolated development flight · '+world.classification+' · v'+world.version
  tag.hidden=false
}

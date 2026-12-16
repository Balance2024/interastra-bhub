import {bindFrame} from '../system.ts'
import {prepareWorld} from '../world.ts'
import {resolveDestination,savedDestination} from './destinations.ts'
import {status} from '../status.ts'

// Keep the v2 Solar System key as the single owner for the travelling
// vessel. Browser storage commits the entire new snapshot in one setItem.
// A separate departure checkpoint is used only for missing-revision recovery.
export const checkpoint='interastra.wormhole.sol.1'
export async function resumeFrame(key:string,owner:()=>boolean){
  let raw:string|null
  try{raw=localStorage.getItem(key)}catch{return}
  if(!raw)return
  let address
  try{address=savedDestination(raw)}catch{return} // normal invalid-save UI
  if(!address)return
  try{
    const [target]=await Promise.all([
      resolveDestination(address,AbortSignal.timeout(20000)),prepareWorld(false)
    ])
    if(owner())bindFrame(target)
  }catch(e){
    if(!owner())return
    const reason=e instanceof Error?e.message:'World unavailable.'
    status(reason+' Your flight is safe. Restore this revision and retry.',true)
    document.getElementById('recover-worlds')!.hidden=false
    const previous=localStorage.getItem(checkpoint)
    if(previous){
      const button=document.createElement('button')
      button.textContent='Recover last Solar System departure'
      button.onclick=()=>{
        if(!owner()||localStorage.getItem(key)!==raw){location.reload();return}
        try{
          localStorage.setItem('interastra.recovery.'+Date.now()+'.'+key,raw)
          localStorage.setItem(key,previous)
          location.reload()
        }catch{status('Not enough space for a recovery copy. Your original flight is unchanged.',true)}
      }
      document.getElementById('startup')!.append(button)
    }
    throw Error('Saved destination unavailable')
  }
}

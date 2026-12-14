// A second launch should continue the same journey. The most recently
// opened flight deck writes the save. An older tab cannot roll it back
// when it wakes or closes. Storage denial leaves an independent session.
export function watch(onTransfer:()=>void,ownerKey='space-explorer.pilot'){
  let transferred=false,shared=false
  const identity=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16)).join('-')
  try{
    localStorage.setItem(ownerKey,identity)
    shared=localStorage.getItem(ownerKey)===identity
  }catch{}
  function check(){
    if(transferred)return false
    if(!shared)return true
    try{
      const owner=localStorage.getItem(ownerKey)
      if(owner===identity)return true
      if(owner===null){
        // A user or the browser cleared storage. Do not recreate the old
        // journey on page hide.
        shared=false
      }
      transferred=true;onTransfer()
      return false
    }catch{return true}
  }
  addEventListener('storage',e=>{
    if(e.key===ownerKey||e.key===null)check()
  })
  addEventListener('pageshow',e=>{if(e.persisted)check()})
  return {check,get transferred(){return transferred}}
}

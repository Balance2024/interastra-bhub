import {journeyKey} from './universe/session.ts'

export type GameOrbit='sol.moon'|'sol.saturn'
export function gameOrbit(id:string|undefined):GameOrbit|undefined{
  if(id==='sol.moon'||id==='sol.saturn')return id
}

// Only an established orbit in the built-in Solar System counts. A map
// selection, an approach and an installed world have no launch authority.
export function inOrbit(raw:string|null,expected:GameOrbit){
  try{
    const f=JSON.parse(raw??'null')?.flight
    const index=f?.anchor?.body
    return f?.version===2&&f.systemId==='sol'&&f.packageDigest===undefined&&f.trip===null&&
      Number.isInteger(index)&&index>=0&&Array.isArray(f.bodyIds)&&f.bodyIds[index]===expected
  }catch{return false}
}

// The game is a guest tab. Never take ownership of the flight or write it.
// Recheck on restoration too, since background tabs can miss storage events.
export function orbitAccess(allowed:(raw:string|null)=>boolean){
  const key=journeyKey('sol')
  function check(){
    let raw=null
    try{raw=localStorage.getItem(key)}catch{}
    return allowed(raw)
  }
  const granted=check()
  function refresh(){
    if(check()!==granted)location.reload()
  }
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null)refresh()})
  window.addEventListener('pageshow',refresh)
  window.addEventListener('focus',refresh)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
  return granted
}

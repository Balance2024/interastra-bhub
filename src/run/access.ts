// Local standalone race previews stay available for development. On the
// public site, the race follows a saved exploration flight in Saturn orbit.
export function canEnterRun(host:string,raw:string|null){
  if(host!=='interastra.online')return true
  try{
    const flight=JSON.parse(raw??'null')?.flight
    const body=flight?.anchor?.body
    return flight?.version===2&&flight.systemId==='sol'&&flight.trip===null&&
      Number.isInteger(body)&&flight.bodyIds?.[body]==='sol.saturn'
  }catch{return false}
}

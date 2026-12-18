// Balance Hub build (18 Dec 2026): all analytics removed.
// The original file sent gameplay events to /_metrics/event and loaded the Cloudflare Web Analytics beacon
// (https://static.cloudflareinsights.com/beacon.min.js). This replacement keeps the same exports and method
// names so the rest of the code is unchanged, but it does nothing and makes no network requests.
export function website(_items:{id:string,file:string}[],_page:'home'|'creator'='home'){}

export const metrics={
  open(_library:boolean){},
  failure(_reason:string){},
  fallback(){},
  phase(_stage:string){},
  map(){},
  target(_name?:string){},
  cancel(_reason:string){},
  experience(_which:string){},
  earthrise(_stage:string){},
  wormhole(_stage:string){},
  donate(_action:string){},
  game(_kind:string,_name:string){},
  ready(_resumed:boolean){},
  seated(){},
  course(_name?:string){},
  arrived(_name:string){},
  pause(){},
  frame(){}
}

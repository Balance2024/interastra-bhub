// Only the official web build reports. No player, session, world-file or save IDs.
const preference='interastra.analytics.off'
const query=new URLSearchParams(location.search)
const system=query.has('preview')||query.has('development')?'preview':'solar'
const preview=system==='preview'
const off=()=>{
  try{
    return location.origin!=='https://interastra.online'||navigator.doNotTrack==='1'||
      !!(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl||
      localStorage.getItem(preference)==='1'
  }catch{return true}
}
let enabled=!off()
addEventListener('storage',()=>{if(off())enabled=false})
type Metric=['page','home'|'creator'|'play'|'library'|'preview',string]|['play','hero'|'nav'|'link']|
  ['world'|'creator'|'failure',string]|['arrival',string,'first'|'repeat']|['course'|'start','solar'|'preview']|
  ['cockpit','new'|'resume']|['usage','solar'|'preview',number,number]|['ready','solar'|'preview',number]
function emit(...event:Metric){
  if(!enabled||off())return
  try{
    const body=JSON.stringify(event)
    if(event[0]==='usage'&&navigator.sendBeacon?.('/_metrics/event',new Blob([body],{type:'application/json'})))return
    void fetch('/_metrics/event',{method:'POST',headers:{'Content-Type':'application/json'},
      credentials:'omit',keepalive:true,redirect:'error',referrerPolicy:'no-referrer',body}).catch(()=>{})
  }catch{/* A network or browser restriction must never interrupt a flight. */}
}
function source(){
  try{
    const host=new URL(document.referrer).hostname
    if(host===location.hostname)return 'Internal'
    const sites:Record<string,string>={'reddit.com':'Reddit','redd.it':'Reddit','youtube.com':'YouTube','youtu.be':'YouTube',
      'instagram.com':'Instagram','facebook.com':'Facebook','tiktok.com':'TikTok','t.co':'X','x.com':'X',
      'twitter.com':'X','github.com':'GitHub','bing.com':'Search','duckduckgo.com':'Search'}
    for(const [domain,label] of Object.entries(sites))if(host===domain||host.endsWith('.'+domain))return label
    return /(^|\.)google\.[a-z.]+$/.test(host)?'Search':'Other'
  }catch{return 'Direct or unknown'}
}
function begin(page:'home'|'creator'|'play'|'library'|'preview'){
  if(!enabled)return
  emit('page',page,source())
  // Never load a third-party script on package previews or private deep links.
  if(preview||location.search)return
  try{
    const beacon=document.createElement('script')
    beacon.type='module'
    beacon.async=true
    beacon.src='https://static.cloudflareinsights.com/beacon.min.js'
    beacon.dataset.cfBeacon=JSON.stringify({token:'6ab44aa200c540088c8bf3224cb0eca2',spa:false})
    document.head.append(beacon)
  }catch{/* Optional browser measurements. */}
}
export function website(items:{id:string,file:string}[],page:'home'|'creator'='home'){
  if(!enabled)return
  begin(page)
  // Only share our origin on internal navigation so a Play click doesn't
  // look like a second direct visit. Never forward paths or query strings.
  for(const a of document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')){
    if(a.origin===location.origin&&!a.hasAttribute('download'))a.referrerPolicy='origin'
  }
  let played=false
  function follow(event:MouseEvent){
    if(event.type==='auxclick'&&event.button!==1)return
    const a=event.target instanceof Element?event.target.closest('a'):null
    if(!a||a.origin!==location.origin)return
    if(page==='home'&&a.pathname==='/play/'&&!a.search&&!played){
      played=true
      emit('play',a.closest('nav')?'nav':a.closest('.hero')?'hero':'link')
    }
    if(a.pathname.startsWith('/worlds/')&&a.pathname.endsWith('.interastra')){
      emit('world',items.find(item=>a.pathname==='/worlds/'+item.file)?.id??'other')
    }
    const kit=a.pathname.match(/^\/downloads\/interastra-creator(?:-(tools|examples|source|evaluations))?-v[^/]+\.zip$/)
    if(kit)emit('creator',kit[1]||'kit')
  }
  document.addEventListener('click',follow,true)
  document.addEventListener('auxclick',follow,true)
}

// Count visible, rendered game time only after boarding or resuming. Flush
// elapsed increments on hide and every minute. No timers in the render loop.
let since:number|undefined,frames=0,playing=false,restored=false,arrived=false
function flush(){
  if(since===undefined)return
  const ms=Math.round(performance.now()-since)
  if(ms>0&&ms<=300000&&frames)emit('usage',system,ms,frames)
  since=undefined
  frames=0
}
export const metrics={
  open(library:boolean){
    if(!enabled)return
    begin(library?'library':preview?'preview':'play')
    document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()})
    addEventListener('pagehide',flush)
  },
  failure(reason:'graphics'|'orbits'|'startup'|'preview'|'library'|'render'|'context'){emit('failure',reason)},
  ready(resumed:boolean){
    restored=resumed
    emit('ready',system,Math.min(600000,Math.round(performance.now())))
  },
  seated(){emit('cockpit',restored?'resume':'new')},
  course(){emit('course',system)},
  arrived(name:string){
    emit('arrival',preview?'Other system':name,arrived?'repeat':'first')
    arrived=true
  },
  pause:flush,
  frame(){
    if(!enabled||document.hidden)return
    if(!playing){playing=true;emit('start',system)}
    const now=performance.now()
    since??=now
    frames++
    if(now-since>=60000)flush()
  }
}

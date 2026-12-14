// Keep all speech synthesis on the device. Some browsers populate the
// catalogue only after an initial request and a voiceschanged event.
export function localVoices(){
  try{
    return window.speechSynthesis?.getVoices().filter(v=>v.localService&&/^en(-|_|$)/i.test(v.lang))??[]
  }catch{return []}
}
export function voiceID(v:SpeechSynthesisVoice){
  return v.lang+' / '+(v.name||'English')
}
export function chooseVoice(request:string){
  const installed=localVoices()
  return installed.find(v=>voiceID(v)===request)??installed.find(v=>v.default)??installed[0]
}
function spokenSpan(d:number,h:number,m:number,s:number){
  const parts=[[d,'day'],[h,'hour'],[m,'minute'],[s,'second']] as const
  const words=parts.filter(([n])=>n>0).map(([n,k])=>n+' '+k+(n===1?'':'s'))
  if(words.length===0)return 'zero seconds'
  const tail=words.pop()
  return words.length?words.join(', ')+' and '+tail:tail!
}
// Format a snapshot of the selected reply. Resolve compact instrument units
// into speech and distinguish UTC times from intervals on long transfers.
export function narrate(text:string){
  return text.replace(/(\d{2}):(\d{2}):(\d{2}) UTC/g,(_,h,m,s)=>
    h+' '+m+' and '+Number(s)+(Number(s)===1?' second':' seconds')+' coordinated universal time')
    .replace(/(?:(\d+)d )?(\d{2}):(\d{2}):(\d{2})/g,(_,d,h,m,s)=>spokenSpan(+(d||0),+h,+m,+s))
    .replace(/(\d+(?:\.\d+)?)e([+-]?\d+)\s+m\/s²/g,(_,n,e)=>n+' times ten to the power of '+(+e<0?'minus ':'')+Math.abs(+e)+' m/s²')
    .replace(/(\d+(?:\.\d+)?) × 10\^(-?\d+)/g,(_,n,e)=>n+' times ten to the power of '+(+e<0?'minus ':'')+Math.abs(+e))
    .replace(/(\d) kg\/m³/g,'$1 kilograms per cubic metre')
    .replace(/(\d) W\/m²/g,'$1 watts per square metre')
    .replace(/(\d) kg\b/g,'$1 kilograms')
    .replace(/(\d) W\b/g,'$1 watts')
    .replace(/(\d) K\b/g,'$1 kelvin')
    .replace(/km\/s\b/g,'kilometres per second')
    .replace(/m\/s²/g,'metres per second squared')
    .replace(/\bm\/s\b/g,'metres per second')
    .replace(/\bkm\b/g,'kilometres')
    .replace(/% c\b/g,' percent of light speed')
    .replace(/\bAU\b/g,'astronomical units')
    .replace(/\s*·\s*/g,', ')
}

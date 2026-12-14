import type {BodyRecord} from './registry.ts'

// Treat names as literal spans, including non-Latin scripts. Do not feed
// package strings to a regular expression, speech grammar or HTML parser.
const folded=(text:string)=>text.normalize('NFKD').toLowerCase().replace(/[\p{M}’']/gu,'')
export const searchKey=(text:string)=>folded(text).replace(/[^\p{L}\p{N}]+/gu,' ').trim()

// Hide recognized names from intent parsing. A question about "Mute",
// "Half Light" or "Pilot Guide" is not a command or a speed setting.
// Keep punctuation and numbers outside those names, including "0.2 c".
export function readPhrases(text:string,terms:string[]){
  const source=folded(text)
  const words=Array.from(source.matchAll(/[\p{L}\p{N}]+/gu))
  const line=' '+words.map(w=>w[0]).join(' ')+' '
  const mentions:{i:number,start:number,end:number,possessive:number}[]=[]
  for(const [i,key] of terms.entries()){
    if(!key)continue
    for(const [possessive,token] of [' '+key+' ',' '+key+'s '].entries()){
      // An early match may be part of a longer name. Retain later matches
      // as well, e.g. "from Alpha Major to Major".
      for(let start=line.indexOf(token);start!==-1;start=line.indexOf(token,start+1))
        mentions.push({i,start,end:start+token.length-1,possessive})
    }
  }
  mentions.sort((a,b)=>a.start-b.start||b.end-a.end||a.possessive-b.possessive)
  let end=-1,cursor=0,intent='',k=0,wordAt=0
  const ids:number[]=[]
  const spans:{id:number,at:number}[]=[]
  for(const m of mentions){
    if(m.start<end)continue
    if(!ids.includes(m.i))ids.push(m.i)
    while(wordAt<m.start)wordAt+=words[k++][0].length+1
    intent+=source.slice(cursor,words[k].index)
    spans.push({id:m.i,at:intent.length})
    intent+='@'
    while(wordAt<m.end)wordAt+=words[k++][0].length+1
    cursor=words[k-1].index+words[k-1][0].length
    end=m.end
  }
  return {ids,spans,intent:intent+source.slice(cursor)}
}
export const phrases=(text:string,terms:string[])=>readPhrases(text,terms).ids
export const planet=(b:BodyRecord)=>['rocky','gas-giant','ice-giant','dwarf'].includes(b.type)
export const typeName=(b:BodyRecord)=>({
  rocky:'rocky planet',star:'star',moon:'moon',asteroid:'asteroid',comet:'comet',
  dwarf:'dwarf planet','gas-giant':'gas giant','ice-giant':'ice giant','black-hole':'black hole'
}[b.type])
export function list(items:string[],max=7){
  if(items.length>max)return items.slice(0,max).join(', ')+' and '+(items.length-max)+' more'
  return items.length<2?items.join(''):items.slice(0,-1).join(', ')+' and '+items.at(-1)
}
export const label=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1)
export const quantity=(n:number)=>n.toLocaleString('en-GB',{maximumSignificantDigits:4})

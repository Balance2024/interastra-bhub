import type {World} from './schema.ts'

// One document, one active system. Only the isolated preview bootstrap and
// test harness provide content, before importing the flight modules.
export interface DevelopmentSession {
  world:World
  files:Map<string,ArrayBuffer>
  digest:string
  channel:'library'|'cli'|'test'
}
let preview:DevelopmentSession|undefined
let launched=false
export function preparePreview(value:DevelopmentSession){
  if(launched||preview)throw Error('A flight session has already started.')
  if(value.world.id==='sol')throw Error('The built-in world cannot be replaced.')
  preview=value
}
export function beginSession(){
  launched=true
  return preview
}
export const previewPrefix='interastra.preview.1.'
export function journeyKey(id:string,digest?:string){
  if(id==='sol')return 'space-explorer.flight.2'
  if(!digest)throw Error('A preview journey requires a content digest.')
  return previewPrefix+id+'.'+digest
}

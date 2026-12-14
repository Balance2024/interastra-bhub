import {orbitHash} from './orbitHash.ts'
import {orbitFile} from './orbitFile.ts'

async function localSeries():Promise<ArrayBuffer>{
  if(typeof window==='undefined'&&'process' in globalThis){
    // Physics tests read the very same bytes as the local web client.
    const node='node:fs/promises'
    const {readFile}=await import(/* @vite-ignore */node)
    const folder='../public/maps/orbits.bin'
    return new Uint8Array(await readFile(new URL(/* @vite-ignore */folder,import.meta.url))).buffer
  }
  return orbitFile()
}

export async function ephemerisData(){
  const bytes=await localSeries()
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
  if(hash!==orbitHash)throw Error('ephemeris')
  return {bytes,from:-Infinity,until:Infinity}
}

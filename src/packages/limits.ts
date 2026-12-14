// Public input limits. Check all declared sizes before asking any decoder
// for bytes. A stored copy has to fit these same limits on re-import.
const MiB=1024*1024
export const limits={
  bytes:64*MiB, manifest:512*1024, image:36*MiB, pixels:32*MiB,
  entries:65, path:128, chunks:4096
} as const

export class PackageError extends Error{
  errors:string[]
  warnings:string[]
  constructor(issue:string|string[],warnings:string[]=[]){
    const errors=Array.isArray(issue)?issue:[issue]
    super(errors.join('\n'))
    this.name='PackageError'
    this.errors=errors
    this.warnings=warnings
  }
}

const slug='[a-z0-9][a-z0-9_-]{0,47}'
const asset=new RegExp('^assets/(?:'+slug+'/){0,2}'+slug+'\\.png$')
const folder=new RegExp('^assets(?:/'+slug+'){0,2}$')
const reserved=/(?:^|\/)(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\/|\.|$)/
export function checkPath(path:string,directory=false){
  if(!directory&&path==='manifest.json')return
  if(typeof path!=='string'||path.length>limits.path||
    !(directory?folder:asset).test(path)||reserved.test(path)){
    throw new PackageError('Unexpected path. Use manifest.json at the root and lowercase PNG names inside assets/.')
  }
}

export function checkSize(path:string,size:number){
  if(!Number.isSafeInteger(size)||size<=0)throw new PackageError(path+' is empty or has an invalid length.')
  if(path==='manifest.json'){
    if(size>limits.manifest)throw new PackageError('manifest.json exceeds 512 KiB.')
  }else if(size>limits.image)throw new PackageError(path+' exceeds 36 MiB.')
}

export function checkCount(n:number){
  if(n>limits.entries)throw new PackageError('Too many files. Include one manifest and up to 64 PNG images.')
}

export function checkBudget(total:number){
  if(total>limits.bytes)throw new PackageError('World exceeds 64 MiB. Reduce the image count or resolution.')
}

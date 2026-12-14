// Run outside the public build. Only the verification key belongs in a Worker.
import {generateKeyPairSync, createPrivateKey, createPublicKey} from 'node:crypto'
import {readFileSync,writeFileSync,existsSync,chmodSync} from 'node:fs'
import {resolve} from 'node:path'
if(!process.argv[2])throw Error('Pass a private directory outside this checkout')
const folder=resolve(process.argv[2]), path=folder+'/dashboard.pem'
if(!existsSync(path)){
  const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  writeFileSync(path,privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx',mode:0o600})
}
const key=createPrivateKey(readFileSync(path))
if(process.argv.includes('--render')){
  const template=readFileSync(new URL('dashboard.html',import.meta.url),'utf8')
  const html=template.replace('/*PRIVATE_KEY*/null',JSON.stringify(key.export({format:'jwk'})))
  const output=folder+'/Interastra Analytics.html'
  writeFileSync(output,html,{mode:0o600})
  chmodSync(output,0o600)
}
console.log(JSON.stringify(createPublicKey(key).export({format:'jwk'})))
